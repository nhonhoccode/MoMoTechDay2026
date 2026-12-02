'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * Reveals its children when they scroll into view.
 * Uses IntersectionObserver + a CSS class — no animation library needed.
 *
 * FAIL-SAFE BY DESIGN: `.reveal` starts at `opacity: 0`, so anything that stops
 * the observer from firing does not just skip an animation — it erases the
 * section from the page. (That is exactly what happened: every Reveal on the
 * home page sat at `class="reveal"` and the whole CTA block rendered as a tall
 * blank gap above the footer.) Two guards now make that impossible:
 *
 *   1. an immediate rect check on mount, for anything already on screen;
 *   2. a timeout that reveals unconditionally, so content can never be
 *      stranded invisible by a missed callback.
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

    // Guard 1 — already on screen at mount (direct load, restored scroll, a
    // viewport taller than the page). Don't wait for a scroll that never comes.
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
      // threshold 0 : fire as soon as ANY part of the element is on screen.
      // A fractional threshold can stall on elements taller than the viewport.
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
