'use client';

/**
 * Hold-to-record microphone, the gesture people already know from Zalo and
 * Messenger: press and keep holding, release to insert, drag off the button to
 * throw the take away.
 *
 * Speech is recognised by the browser's Web Speech API, so no audio leaves the
 * device, and the button hides itself where there is no support (Firefox)
 * instead of appearing and doing nothing.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

type Phase = 'idle' | 'arming' | 'listening' | 'cancel';

/** A tap is not a hold. Below this the take is dropped and the gesture is taught. */
const HOLD_MIN_MS = 350;
/** Dragging this far outside the button arms the cancel. */
const CANCEL_SLOP = 44;
const MAX_SECONDS = 60;

const ERRORS: Record<string, string> = {
  'not-allowed': 'Trình duyệt chưa cho phép dùng micro.',
  'service-not-allowed': 'Trình duyệt chưa cho phép dùng micro.',
  'audio-capture': 'Không tìm thấy micro nào.',
  'no-speech': 'Không nghe thấy gì. Anh/chị thử giữ lâu hơn một chút.',
};

export default function VoiceInput({
  onText,
  onError,
  label = 'Nhấn giữ để ghi âm',
  size = 'md',
}: {
  onText: (text: string) => void;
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
  const hintTimer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    setAvailable(
      !!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition),
    );
    return () => {
      clearTimeout(hintTimer.current);
      recognition.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (phase !== 'listening' && phase !== 'cancel') return;
    const id = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [phase]);

  const reset = useCallback(() => {
    recognition.current = null;
    finalText.current = '';
    commit.current = false;
    releasedEarly.current = false;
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
      // The mic permission prompt can outlive the hold; honour the release.
      if (releasedEarly.current) {
        commit.current ? r.stop() : r.abort();
        return;
      }
      setPhase('listening');
    };
    r.onresult = (e: any) => {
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
      const message = ERRORS[e?.error] || 'Không ghi âm được. Anh/chị có thể gõ bằng bàn phím.';
      commit.current = false;
      if (e?.error === 'no-speech') teach(message);
      else onError?.(message);
    };
    r.onend = () => {
      const text = finalText.current.trim();
      if (commit.current && text) onText(text);
      reset();
    };

    try {
      r.start();
    } catch {
      reset();
    }
  }, [onError, onText, reset, teach]);

  const finish = useCallback(
    (keep: boolean) => {
      const r = recognition.current;
      if (!r) return;
      const held = Date.now() - startedAt.current;
      const tapped = keep && held < HOLD_MIN_MS;
      if (tapped) teach('Giữ nút để ghi âm, thả ra là xong.');
      commit.current = keep && !tapped;

      if (phase === 'arming') {
        releasedEarly.current = true;
        return;
      }
      commit.current ? r.stop() : r.abort();
    },
    [phase, teach],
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
    else if (!e.repeat) begin();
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
        onBlur={() => finish(false)}
        onContextMenu={(e) => e.preventDefault()}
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
