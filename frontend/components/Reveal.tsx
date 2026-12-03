'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * Reveals children on scroll. `.reveal` starts at `opacity: 0`, so a missed
 * observer callback erases the section instead of skipping an animation — hence
 * the two guards below. Do not remove them.
 */
export default function Reveal({
  children,
  delay = 0,
  as: Tag = 'div',
  className = '',
  once = true,
}: {
  children: React.ReactNode;
  delay?: number;
  as?: any;
  className?: string;
  once?: boolean;
}) {
  const ref = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }

    // Guard 1 — already on screen at mount; no scroll is coming.
    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight && rect.bottom > 0) setVisible(true);

    // Guard 2 — whatever happens, never leave the section invisible.
    const failSafe = window.setTimeout(() => setVisible(true), 1500);

    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          if (once) io.unobserve(el);
        } else if (!once) {
          setVisible(false);
        }
      },
      // threshold 0: a fraction stalls on elements taller than the viewport.
      { threshold: 0, rootMargin: '0px 0px -40px 0px' },
    );
    io.observe(el);

    return () => {
      window.clearTimeout(failSafe);
      io.disconnect();
    };
  }, [once]);

  return (
    <Tag
      ref={ref}
      className={`reveal ${visible ? 'is-visible' : ''} ${className}`}
      style={{ animationDelay: `${delay}ms` }}
    >
      {children}
    </Tag>
  );
}
