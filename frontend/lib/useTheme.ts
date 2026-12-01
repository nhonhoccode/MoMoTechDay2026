'use client';

import { useEffect, useState } from 'react';
import { Theme, readTheme } from './theme';

/** Lets client components (e.g. charts) react to a theme switch. */
export function useTheme(): Theme {
  const [theme, setTheme] = useState<Theme>('light');

  useEffect(() => {
    setTheme(readTheme());
    const onChange = (e: any) => setTheme(e.detail as Theme);
    window.addEventListener('trustlens:theme', onChange);
    return () => window.removeEventListener('trustlens:theme', onChange);
  }, []);

  return theme;
}
