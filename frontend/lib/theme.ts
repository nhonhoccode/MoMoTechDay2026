export type Theme = 'dark' | 'light';
export const THEME_KEY = 'trustlens_theme';

/**
 * Runs BEFORE first paint (injected into <head>) so the page never flashes the
 * wrong theme. Kept as a string because it must be inlined, not bundled.
 */
export const NO_FLASH_SCRIPT = `
(function(){
  try {
    var saved = localStorage.getItem('${THEME_KEY}');
    var prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    var theme = saved === 'light' || saved === 'dark' ? saved : (prefersDark ? 'dark' : 'light');
    document.documentElement.classList.add(theme);
    document.documentElement.style.colorScheme = theme;
  } catch (e) {
    document.documentElement.classList.add('light');
  }
})();
`;

export function readTheme(): Theme {
  if (typeof document === 'undefined') return 'light';
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}

export function applyTheme(theme: Theme, animate = true) {
  const root = document.documentElement;
  if (animate) {
    root.classList.add('theme-animating');
    window.setTimeout(() => root.classList.remove('theme-animating'), 400);
  }
  root.classList.remove('light', 'dark');
  root.classList.add(theme);
  root.style.colorScheme = theme;
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    /* storage disabled — theme still applies for this session */
  }
  window.dispatchEvent(new CustomEvent('trustlens:theme', { detail: theme }));
}
