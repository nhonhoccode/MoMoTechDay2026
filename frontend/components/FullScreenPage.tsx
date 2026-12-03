'use client';

import { useEffect } from 'react';

/**
 * Opts the current page into the single-viewport shell: header stays, footer is
 * hidden, and the content area is exactly the remaining height. Used by screens
 * that should feel like an app step rather than a scrolling document.
 *
 * `focus` additionally hides the phone tab bar, the way MoMo does inside its
 * own payment flow: once you are three steps into sending money, the tab bar is
 * 68px spent on navigation you are not going to use, and the step needs them.
 */
export default function FullScreenPage({ focus = false }: { focus?: boolean }) {
  useEffect(() => {
    document.body.dataset.screen = focus ? 'focus' : 'full';
    return () => {
      delete document.body.dataset.screen;
    };
  }, [focus]);
  return null;
}
