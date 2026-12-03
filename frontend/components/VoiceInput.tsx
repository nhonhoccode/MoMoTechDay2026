'use client';

/**
 * Hold-to-record microphone: press and hold, release to insert, drag off to cancel.
 * Recognition is the browser's Web Speech API, so no audio leaves the device, and
 * the button hides itself where there is no support (Firefox).
 */

import { useCallback, useEffect, useRef, useState } from 'react';

type Phase = 'idle' | 'arming' | 'listening' | 'cancel';

/** A tap is not a hold. Below this the take is dropped and the gesture is taught. */
const HOLD_MIN_MS = 350;
/** Dragging this far outside the button arms the cancel. */
const CANCEL_SLOP = 44;
const MAX_SECONDS = 60;
/** A run shorter than this that heard nothing counts as a failed restart. */
const QUICK_END_MS = 1500;
/** Failed restarts in a row before the take is given up. */
const MAX_QUICK_ENDS = 2;
const RESTART_DELAY_MS = 250;

const ERRORS: Record<string, string> = {
  'not-allowed': 'Trình duyệt chưa cho phép dùng micro.',
  'service-not-allowed': 'Trình duyệt chưa cho phép dùng micro.',
  'audio-capture': 'Không tìm thấy micro nào.',
  network:
    'Trình duyệt này không kết nối được dịch vụ nhận giọng nói (Brave chặn tính năng này). Anh/chị dùng Chrome, Edge, Safari hoặc gõ bằng bàn phím.',
  'no-speech': 'Không nghe thấy gì. Anh/chị thử giữ lâu hơn một chút.',
};

/**
 * Merges a take into a field: the first take replaces whatever is there (a
 * picked suggestion, say); a take right after another, with the field left as
 * the last take wrote it, carries the same sentence on.
 */
export default function VoiceInput({
  value,
  onValue,
  onError,
  label = 'Nhấn giữ để ghi âm',
  size = 'md',
}: {
  /** The field's current text. */
  value: string;
  /** Receives the field's new full text after a take. */
  onValue: (next: string) => void;
  onError?: (message: string) => void;
  label?: string;
  size?: 'sm' | 'md';
}) {
  const [available, setAvailable] = useState(false);
  const [phase, setPhase] = useState<Phase>('idle');
  const [interim, setInterim] = useState('');
  const [settled, setSettled] = useState('');
  const [seconds, setSeconds] = useState(0);
  const [hint, setHint] = useState('');

  const button = useRef<HTMLButtonElement>(null);
  const recognition = useRef<any>(null);
  const finalText = useRef('');
  const commit = useRef(false);
  const startedAt = useRef(0);
  const releasedEarly = useRef(false);
  /** True while the pointer or key is still down: the take is not over yet. */
  const holding = useRef(false);
  /** Set by a hard error (no permission, no mic): do not restart. */
  const fatal = useRef(false);
  const viaKey = useRef(false);
  const runStartedAt = useRef(0);
  const heardThisRun = useRef(false);
  const quickEnds = useRef(0);
  const restartTimer = useRef<ReturnType<typeof setTimeout>>();
  /** Ends the take when no recognition run is live to fire onend. */
  const conclude = useRef<() => void>(() => {});
  const phaseRef = useRef<Phase>('idle');
  phaseRef.current = phase;
  const hintTimer = useRef<ReturnType<typeof setTimeout>>();
  const valueRef = useRef(value);
  valueRef.current = value;
  /** What the last take left in the field, to tell a follow-on take apart. */
  const lastOut = useRef<string | null>(null);

  useEffect(() => {
    setAvailable(
      !!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition),
    );
    return () => {
      clearTimeout(hintTimer.current);
      clearTimeout(restartTimer.current);
      holding.current = false;
      recognition.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (phase !== 'listening' && phase !== 'cancel') return;
    const id = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [phase]);

  const reset = useCallback(() => {
    clearTimeout(restartTimer.current);
    restartTimer.current = undefined;
    quickEnds.current = 0;
    recognition.current = null;
    finalText.current = '';
    commit.current = false;
    releasedEarly.current = false;
    holding.current = false;
    fatal.current = false;
    setPhase('idle');
    setInterim('');
    setSettled('');
    setSeconds(0);
  }, []);

  const teach = useCallback((message: string) => {
    setHint(message);
    clearTimeout(hintTimer.current);
    hintTimer.current = setTimeout(() => setHint(''), 2200);
  }, []);

  const begin = useCallback(() => {
    if (recognition.current) return;
    const Speech =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    const r = new Speech();
    recognition.current = r;
    finalText.current = '';
    commit.current = false;
    releasedEarly.current = false;
    holding.current = true;
    fatal.current = false;
    startedAt.current = Date.now();
    setInterim('');
    setSettled('');
    setSeconds(0);
    setPhase('arming');
    setHint('');

    r.lang = 'vi-VN';
    r.continuous = true;
    r.interimResults = true;

    r.onstart = () => {
      runStartedAt.current = Date.now();
      heardThisRun.current = false;
      // The mic permission prompt can outlive the hold; honour the release.
      if (releasedEarly.current) {
        commit.current ? r.stop() : r.abort();
        return;
      }
      setPhase('listening');
    };
    r.onresult = (e: any) => {
      heardThisRun.current = true;
      quickEnds.current = 0;
      let live = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const text = e.results[i][0].transcript;
        if (e.results[i].isFinal) finalText.current += text;
        else live += text;
      }
      setSettled(finalText.current);
      setInterim(live);
    };
    r.onerror = (e: any) => {
      const code = e?.error;
      // abort() is how a cancel is done; it is not a failure to report.
      if (code === 'aborted') return;
      // Still held: a silence is not the end of the take.
      if (holding.current && code === 'no-speech') return;
      const message = ERRORS[code] || 'Không ghi âm được. Anh/chị có thể gõ bằng bàn phím.';
      fatal.current = true;
      holding.current = false;
      commit.current = false;
      if (code === 'no-speech') teach(message);
      else onError?.(message);
    };
    const end = () => {
      const text = finalText.current.trim();
      if (commit.current && text) {
        const prev = valueRef.current.trim();
        const next = prev && prev === lastOut.current ? `${prev} ${text}` : text;
        lastOut.current = next;
        onValue(next);
      }
      reset();
    };
    conclude.current = end;

    r.onend = () => {
      // Chrome (Android above all) ends recognition on a pause even with
      // continuous = true. While the button is still held, keep listening,
      // but give up when runs keep dying at once: restarting then only
      // flickers the mic.
      if (holding.current && !fatal.current && recognition.current === r) {
        const quick =
          !heardThisRun.current && Date.now() - runStartedAt.current < QUICK_END_MS;
        quickEnds.current = quick ? quickEnds.current + 1 : 0;
        if (quickEnds.current < MAX_QUICK_ENDS) {
          restartTimer.current = setTimeout(() => {
            restartTimer.current = undefined;
            if (!holding.current || recognition.current !== r) return end();
            try {
              r.start();
            } catch {
              end();
            }
          }, RESTART_DELAY_MS);
          return;
        }
        onError?.('Micro liên tục bị ngắt. Anh/chị thử lại hoặc gõ bằng bàn phím.');
      }
      end();
    };

    try {
      r.start();
    } catch {
      reset();
    }
  }, [onError, onValue, reset, teach]);

  const finish = useCallback(
    (keep: boolean) => {
      const r = recognition.current;
      if (!r) return;
      holding.current = false;
      viaKey.current = false;
      const held = Date.now() - startedAt.current;
      const tapped = keep && held < HOLD_MIN_MS;
      if (tapped) teach('Giữ nút để ghi âm, thả ra là xong.');
      commit.current = keep && !tapped;

      if (phaseRef.current === 'arming') {
        releasedEarly.current = true;
        return;
      }
      if (restartTimer.current) {
        // Between runs: nothing is live to fire onend, so end the take here.
        clearTimeout(restartTimer.current);
        restartTimer.current = undefined;
        conclude.current();
        return;
      }
      commit.current ? r.stop() : r.abort();
    },
    [teach],
  );

  function press(e: React.PointerEvent<HTMLButtonElement>) {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    button.current?.setPointerCapture(e.pointerId);
    begin();
  }

  function drag(e: React.PointerEvent<HTMLButtonElement>) {
    if (phase !== 'listening' && phase !== 'cancel') return;
    const box = button.current?.getBoundingClientRect();
    if (!box) return;
    const dx = Math.max(box.left - e.clientX, e.clientX - box.right, 0);
    const dy = Math.max(box.top - e.clientY, e.clientY - box.bottom, 0);
    const away = Math.hypot(dx, dy) > CANCEL_SLOP;
    setPhase(away ? 'cancel' : 'listening');
  }

  function release(e: React.PointerEvent<HTMLButtonElement>) {
    e.preventDefault();
    finish(phase !== 'cancel');
  }

  function key(e: React.KeyboardEvent<HTMLButtonElement>) {
    if (e.key !== ' ' && e.key !== 'Enter') return;
    e.preventDefault();
    if (e.type === 'keyup') finish(true);
    else if (!e.repeat) {
      viaKey.current = true;
      begin();
    }
  }

  useEffect(() => {
    if (phase === 'listening' && seconds >= MAX_SECONDS) finish(true);
  }, [phase, seconds, finish]);

  if (!available) return null;

  const active = phase === 'listening' || phase === 'cancel' || phase === 'arming';
  const cancelling = phase === 'cancel';
  const box = size === 'sm' ? 'h-9 w-9' : 'h-11 w-11';
  const clock = `0:${String(seconds).padStart(2, '0')}`;

  return (
    <span className="relative inline-flex">
      {active && (
        <span
          role="status"
          className="pointer-events-none absolute bottom-full right-0 z-30 mb-2 w-[min(17rem,70vw)] animate-scale-in rounded-2xl border border-[rgb(var(--momo-deep)/0.35)] bg-ink-900/95 p-3 text-left shadow-xl backdrop-blur"
        >
          <span className="flex items-center gap-2">
            <span className="flex h-4 items-end gap-[3px]">
              {[0, 1, 2, 3].map((i) => (
                <span
                  key={i}
                  style={{ animationDelay: `${i * 0.12}s` }}
                  className={`w-[3px] origin-bottom rounded-full ${
                    cancelling ? 'bg-critical-400' : 'bg-momo'
                  } ${phase === 'listening' ? 'h-4 animate-wave' : 'h-1.5'}`}
                />
              ))}
            </span>
            <span
              className={`text-[13px] font-semibold ${
                cancelling ? 'text-critical-400' : 'text-white'
              }`}
            >
              {cancelling
                ? 'Thả ra để huỷ'
                : phase === 'arming'
                  ? 'Đang mở micro…'
                  : 'Đang nghe'}
            </span>
            <span className="ml-auto text-[11px] tabular-nums text-slate-500">{clock}</span>
          </span>

          {!cancelling && (
            <span className="mt-1.5 block max-h-9 overflow-hidden text-[12px] leading-snug text-slate-400">
              {(settled + interim).trim() || 'Anh/chị cứ nói…'}
            </span>
          )}

          <span className="mt-1.5 block text-[11px] text-slate-600">
            {cancelling ? 'Kéo ngược vào nút để ghi tiếp' : 'Thả ra để chèn · Kéo ra ngoài để huỷ'}
          </span>
        </span>
      )}

      {hint && !active && (
        <span
          role="status"
          className="pointer-events-none absolute bottom-full right-0 z-30 mb-2 w-max max-w-[14rem] animate-scale-in rounded-xl bg-ink-900/95 px-2.5 py-1.5 text-[11px] leading-snug text-slate-300 shadow-lg"
        >
          {hint}
        </span>
      )}

      <button
        ref={button}
        type="button"
        title={label}
        aria-label={label}
        aria-pressed={phase === 'listening' || phase === 'cancel'}
        onPointerDown={press}
        onPointerMove={drag}
        onPointerUp={release}
        onPointerCancel={() => finish(false)}
        onKeyDown={key}
        onKeyUp={key}
        // Pointer capture already tracks a held pointer; the OS speech service
        // can take focus mid-hold, so only a keyboard take ends on blur.
        onBlur={() => viaKey.current && finish(false)}
        onContextMenu={(e) => e.preventDefault()}
        style={{ WebkitTouchCallout: 'none' }}
        className={`relative grid ${box} shrink-0 touch-none select-none place-items-center rounded-xl transition-[background-color,color,transform] duration-150 ${
          cancelling
            ? 'scale-110 bg-critical-500 text-white'
            : active
              ? 'scale-110 bg-momo text-white'
              : 'bg-momo-soft text-momo-text active:scale-95'
        }`}
      >
        {phase === 'listening' && (
          <span className="pointer-events-none absolute inset-0 animate-mic-ring rounded-xl bg-momo" />
        )}
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          className="relative h-[18px] w-[18px]"
        >
          <rect x="9" y="3" width="6" height="11" rx="3" />
          <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
        </svg>
      </button>
    </span>
  );
}
