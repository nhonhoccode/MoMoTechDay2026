'use client';

/**
 * Microphone button that appends a Vietnamese transcript to a field.
 *
 * Uses the browser's Web Speech API, so nothing is uploaded by this component
 * and the button hides itself where the browser has no support (Firefox) rather
 * than appearing and doing nothing.
 */

import { useEffect, useRef, useState } from 'react';

export default function VoiceInput({
  onText,
  onError,
  label = 'Đọc bằng giọng nói',
  size = 'md',
}: {
  onText: (text: string) => void;
  onError?: (message: string) => void;
  label?: string;
  size?: 'sm' | 'md';
}) {
  const [available, setAvailable] = useState(false);
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    setAvailable(
      !!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition),
    );
    return () => recognitionRef.current?.abort();
  }, []);

  if (!available) return null;

  function toggle() {
    if (listening) {
      recognitionRef.current?.stop();
      return;
    }
    const Speech = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    const recognition = new Speech();
    recognitionRef.current = recognition;
    recognition.lang = 'vi-VN';
    recognition.continuous = false;
    recognition.onresult = (e: any) => onText(e.results[0][0].transcript);
    recognition.onerror = () => {
      onError?.('Không nhận được giọng nói. Anh/chị có thể gõ bằng bàn phím.');
      setListening(false);
    };
    recognition.onend = () => setListening(false);
    setListening(true);
    recognition.start();
  }

  const box = size === 'sm' ? 'h-8 w-8' : 'h-9 w-9';

  return (
    <button
      type="button"
      title={listening ? 'Dừng ghi âm' : label}
      aria-label={listening ? 'Dừng ghi âm' : label}
      onClick={toggle}
      className={`grid ${box} shrink-0 place-items-center rounded-lg border transition-colors ${
        listening
          ? 'animate-blink border-[rgb(var(--banana-deep))] bg-banana-soft'
          : 'border-[rgb(var(--line)/0.16)] hover:border-[rgb(var(--line)/0.35)]'
      }`}
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
           strokeLinecap="round" className="h-4 w-4 text-slate-400">
        <rect x="9" y="3" width="6" height="11" rx="3" />
        <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
      </svg>
    </button>
  );
}
