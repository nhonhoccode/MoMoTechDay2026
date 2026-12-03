'use client';

import { useCallback } from 'react';
import { applyTheme, readTheme } from '@/lib/theme';

export default function ThemeToggle() {
  const toggle = useCallback(() => {
    applyTheme(readTheme() === 'light' ? 'dark' : 'light');
  }, []);

  return (
    <button
      onClick={toggle}
      aria-label="Chuyển giao diện sáng / tối"
      title="Chuyển giao diện sáng / tối"
      className="grid h-10 w-10 place-items-center rounded-full text-slate-500 transition-colors hover:bg-ink-850 hover:text-white"
    >
      <span className="relative block h-[17px] w-[17px]">
        <svg
          aria-hidden
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          className="theme-icon theme-icon-sun absolute inset-0 h-[17px] w-[17px]"
        >
          <circle cx="12" cy="12" r="4.2" />
          <path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4l1.4-1.4M18 6l1.4-1.4" />
        </svg>
        <svg
          aria-hidden
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="theme-icon theme-icon-moon absolute inset-0 h-[17px] w-[17px]"
        >
          <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
        </svg>
      </span>
    </button>
  );
}
