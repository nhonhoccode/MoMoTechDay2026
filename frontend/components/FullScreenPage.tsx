'use client';

import { useEffect } from 'react';

/**
 * Opts the current page into the single-viewport shell: header stays, footer is
 * hidden, and the content area is exactly the remaining height. Used by screens
 * that should feel like an app step rather than a scrolling document.
 */
export default function FullScreenPage() {
  useEffect(() => {
    document.body.dataset.screen = 'full';
    return () => {
      delete document.body.dataset.screen;
    };
  }, []);
  return null;
}
