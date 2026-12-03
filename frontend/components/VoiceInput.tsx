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

  const box = size === 'sm' ? 'h-9 w-9' : 'h-11 w-11';

  return (
    <button
      type="button"
      title={listening ? 'Dừng ghi âm' : label}
      aria-label={listening ? 'Dừng ghi âm' : label}
      aria-pressed={listening}
      onClick={toggle}
      className={`grid ${box} shrink-0 place-items-center rounded-xl transition-[background-color,color,transform] duration-150 active:scale-95 ${
        listening
          ? 'animate-blink bg-momo text-white'
          : 'bg-momo-soft text-momo-text'
      }`}
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
           strokeLinecap="round" className="h-[18px] w-[18px]">
        <rect x="9" y="3" width="6" height="11" rx="3" />
        <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
      </svg>
    </button>
  );
}
