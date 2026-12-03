import type { Config } from 'tailwindcss';

/**
 * MoMo app palette: grey canvas + white cards + MoMo Pink accent.
 * Colours resolve to CSS variables ("R G B" channels) so the light/dark switch
 * re-themes everything without touching utility classes in the pages.
 *
 *   ink-*    → surfaces (950 = page, 900 = card, 850 = Pink -2 tint)
 *   slate-*  → text ramp (100 strongest → 900 faintest)
 *   white    → highest-contrast text; literal white lives in `--on-accent`
 *   momo-*   → the MoMo Pink accent (text = #A50064, deep = #F95396 fills)
 *   banana-* / azure-* / aqua-* → legacy aliases of the same tokens, kept so the
 *              existing pages keep compiling while they migrate to `momo-*`.
 *
 * Risk ramp — ALWAYS paired with a text label in the UI, never colour alone:
 *   safe/teal → turquoise · caution/warn → yellow · alert → orange
 *   critical/danger → red  (deliberately far from brand pink: a danger signal
 *   must never read as "this is just the brand colour")
 */
const v = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

const config: Config = {
  // `hover:` utilities only apply where a real pointer can hover. On phones a tap
  // would otherwise leave the hover state stuck on until the next tap elsewhere.
  future: { hoverOnlyWhenSupported: true },
  // `lib/` MUST be scanned: lib/format.ts builds the risk-level class names
  // (text-alert-400, bg-caution-500/15, …). Without it Tailwind never sees them
  // and every risk label renders with no colour at all.
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}', './lib/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        white: v('c-contrast'),
        // `white` above is the strongest TEXT colour (near-black on light). For a
        // literal white — text on the pink band, the phone mockup — use `paper`.
        paper: '#ffffff',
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
        // --- brand ---
        momo: {
          soft: v('momo-soft'),
          DEFAULT: v('momo'),
          bright: v('momo-bright'),
          deep: v('momo-deep'),
          text: v('momo-text'),
          300: v('momo-text'),
          400: v('momo-text'),
          500: v('momo'),
          600: v('momo-deep'),
        },

        // --- risk ramp ---
        safe: { 400: v('green-text'), 500: v('green'), 600: v('green') },
        caution: { 400: v('warn-text'), 500: v('warn'), 600: v('warn') },
        alert: { 400: v('alert-text'), 500: v('alert'), 600: v('alert') },
        critical: { 400: v('critical-text'), 500: v('critical'), 600: v('critical') },

        // Aliases used by lib/format.ts — previously UNDEFINED, so risk levels
        // rendered with no colour at all. Mapped onto the ramp above.
        teal: { 400: v('green-text'), 500: v('green'), 600: v('green') },
        warn: { 400: v('warn-text'), 500: v('warn'), 600: v('warn') },
        danger: { 400: v('critical-text'), 500: v('critical'), 600: v('critical') },

        // --- legacy aliases (pages still reference these) ---
        azure: {
          300: v('momo-text'),
          400: v('momo-text'),
          500: v('momo'),
          600: v('momo-deep'),
          700: v('momo-deep'),
        },
        banana: {
          soft: v('momo-soft'),
          DEFAULT: v('momo'),
          deep: v('momo-deep'),
          text: v('momo-text'),
        },
        aqua: {
          300: v('green-text'),
          400: v('green-text'),
          500: v('green'),
          600: v('green'),
        },
      },
      fontFamily: {
        sans: ['"Be Vietnam Pro"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        // MoMo's voice is a friendly geometric sans, not an editorial serif.
        // Be Vietnam Pro at 800 carries the headlines and is Vietnamese-native.
        display: ['"Be Vietnam Pro"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      fontSize: {
        '2xs': ['0.6875rem', { lineHeight: '1rem', letterSpacing: '0.02em' }],
      },
      borderRadius: { xl: '0.75rem', '2xl': '1rem', '3xl': '1.5rem', '4xl': '2rem' },
      boxShadow: {
        soft: 'var(--shadow-soft)',
        card: 'var(--shadow-card)',
        pink: 'var(--shadow-pink)',
        lift: 'var(--shadow-lift)',
        float: 'var(--shadow-float)',
        glow: 'var(--shadow-soft)',
        'glow-aqua': 'var(--shadow-soft)',
        'glow-critical': 'var(--shadow-soft)',
      },
      keyframes: {
        'fade-up': {
          from: { opacity: '0', transform: 'translateY(10px)' },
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
        // One wizard step replacing another: a short sideways settle, not a page load.
        step: {
          from: { opacity: '0', transform: 'translateX(26px) scale(.985)' },
          to: { opacity: '1', transform: 'translateX(0) scale(1)' },
        },
        'step-back': {
          from: { opacity: '0', transform: 'translateX(-26px) scale(.985)' },
          to: { opacity: '1', transform: 'translateX(0) scale(1)' },
        },
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' },
        },
        blink: { '0%,100%': { opacity: '1' }, '50%': { opacity: '.3' } },
        wave: { '0%,100%': { transform: 'scaleY(.3)' }, '50%': { transform: 'scaleY(1)' } },
        'mic-ring': {
          from: { transform: 'scale(1)', opacity: '.5' },
          to: { transform: 'scale(1.75)', opacity: '0' },
        },
        'drift': {
          '0%,100%': { transform: 'translate3d(0,0,0)' },
          '50%': { transform: 'translate3d(2%,-3%,0)' },
        },
      },
      animation: {
        'fade-up': 'fade-up .45s cubic-bezier(.23,1,.32,1) both',
        'fade-in': 'fade-in .3s ease both',
        'scale-in': 'scale-in .24s cubic-bezier(.23,1,.32,1) both',
        'slide-right': 'slide-right .3s cubic-bezier(.23,1,.32,1) both',
        step: 'step .34s cubic-bezier(.23,1,.32,1) both',
        'step-back': 'step-back .34s cubic-bezier(.23,1,.32,1) both',
        'bar-grow': 'bar-grow .9s cubic-bezier(.22,1,.36,1) both',
        shimmer: 'shimmer 2.2s linear infinite',
        blink: 'blink 1.6s ease-in-out infinite',
        wave: 'wave .85s ease-in-out infinite',
        'mic-ring': 'mic-ring 1.4s ease-out infinite',
        drift: 'drift 22s ease-in-out infinite',
        // retired effects kept as no-ops so stray class names never break a build
        aurora: 'drift 22s ease-in-out infinite',
        'scan-sweep': 'blink 1.6s ease-in-out infinite',
        'pulse-ring': 'blink 1.6s ease-in-out infinite',
        'grid-pan': 'none',
        'spin-slow': 'none',
        'theme-pop': 'scale-in .24s cubic-bezier(.23,1,.32,1) both',
        float: 'drift 22s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
export default config;
