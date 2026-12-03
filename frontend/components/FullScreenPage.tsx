'use client';

import { useEffect } from 'react';

/** Fits the page to exactly one viewport. `focus` also hides the phone tab bar. */
export default function FullScreenPage({ focus = false }: { focus?: boolean }) {
  useEffect(() => {
    document.body.dataset.screen = focus ? 'focus' : 'full';
    return () => {
      delete document.body.dataset.screen;
    };
  }, [focus]);
  return null;
}
