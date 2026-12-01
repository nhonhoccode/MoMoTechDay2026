import type { Config } from 'tailwindcss';

/**
 * Warm, minimal palette: cream paper + banana yellow accent + near-black ink.
 * Colours resolve to CSS variables ("R G B" channels) so the light/dark switch
 * re-themes everything without touching utility classes in the pages.
 *
 * Token names are kept from the previous system on purpose:
 *   ink-*   → surfaces (950 = page, 900 = card)
 *   slate-* → text ramp (100 strongest → 700 faintest)
 *   white   → highest-contrast text; literal white lives in `--on-accent`
 *   azure-* → the banana accent (300/400 readable gold, 500/600 bright fills)
 *   aqua-*  → secondary warm green
 */
const v = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        white: v('c-contrast'),
        ink: {
          950: v('ink-950'),
          900: v('ink-900'),
          850: v('ink-850'),
          800: v('ink-800'),
          750: v('ink-750'),
          700: v('ink-700'),
          600: v('ink-600'),
        },
        slate: {
          100: v('s-100'),
          200: v('s-200'),
          300: v('s-300'),
          400: v('s-400'),
          500: v('s-500'),
          600: v('s-600'),
          700: v('s-700'),
          800: v('s-800'),
          900: v('s-900'),
        },
        azure: {
          300: v('banana-text'),
          400: v('banana-text'),
          500: v('banana'),
          600: v('banana-deep'),
          700: v('banana-deep'),
        },
        banana: {
          soft: v('banana-soft'),
          DEFAULT: v('banana'),
          deep: v('banana-deep'),
          text: v('banana-text'),
        },
        aqua: {
          300: v('green-text'),
          400: v('green-text'),
          500: v('green'),
          600: v('green'),
        },
        safe: { 400: v('green-text'), 500: v('green'), 600: v('green') },
        caution: { 400: v('banana-text'), 500: v('banana-deep'), 600: v('banana-deep') },
        alert: { 400: v('alert-text'), 500: v('alert'), 600: v('alert') },
        critical: { 400: v('critical-text'), 500: v('critical'), 600: v('critical') },
      },
      fontFamily: {
        sans: ['"Be Vietnam Pro"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['"Playfair Display"', 'Georgia', 'serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      fontSize: {
        '2xs': ['0.6875rem', { lineHeight: '1rem', letterSpacing: '0.02em' }],
      },
      borderRadius: { xl: '0.75rem', '2xl': '1rem', '3xl': '1.5rem', '4xl': '2rem' },
      boxShadow: {
        soft: 'var(--shadow-soft)',
        lift: 'var(--shadow-lift)',
        float: 'var(--shadow-float)',
        glow: 'var(--shadow-soft)',
        'glow-aqua': 'var(--shadow-soft)',
        'glow-critical': 'var(--shadow-soft)',
      },
      keyframes: {
        'fade-up': {
          from: { opacity: '0', transform: 'translateY(14px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        'fade-in': { from: { opacity: '0' }, to: { opacity: '1' } },
        'scale-in': {
          from: { opacity: '0', transform: 'scale(.97)' },
          to: { opacity: '1', transform: 'scale(1)' },
        },
        'slide-right': {
          from: { opacity: '0', transform: 'translateX(-10px)' },
          to: { opacity: '1', transform: 'translateX(0)' },
        },
        'bar-grow': { from: { transform: 'scaleX(0)' }, to: { transform: 'scaleX(1)' } },
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' },
        },
        blink: { '0%,100%': { opacity: '1' }, '50%': { opacity: '.3' } },
        'drift': {
          '0%,100%': { transform: 'translate3d(0,0,0)' },
          '50%': { transform: 'translate3d(2%,-3%,0)' },
        },
      },
      animation: {
        'fade-up': 'fade-up .6s cubic-bezier(.22,1,.36,1) both',
        'fade-in': 'fade-in .5s ease both',
        'scale-in': 'scale-in .45s cubic-bezier(.22,1,.36,1) both',
        'slide-right': 'slide-right .45s cubic-bezier(.22,1,.36,1) both',
        'bar-grow': 'bar-grow .9s cubic-bezier(.22,1,.36,1) both',
        shimmer: 'shimmer 2.2s linear infinite',
        blink: 'blink 1.6s ease-in-out infinite',
        drift: 'drift 22s ease-in-out infinite',
        // retired effects kept as no-ops so stray class names never break a build
        aurora: 'drift 22s ease-in-out infinite',
        'scan-sweep': 'blink 1.6s ease-in-out infinite',
        'pulse-ring': 'blink 1.6s ease-in-out infinite',
        'grid-pan': 'none',
        'spin-slow': 'none',
        'theme-pop': 'scale-in .45s cubic-bezier(.22,1,.36,1) both',
        float: 'drift 22s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
export default config;
