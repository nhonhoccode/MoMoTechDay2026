/**
 * The TrustLens mark — one shape, three tones.
 * Geometry matches the favicon exactly (round-capped strokes on a 48×48 box).
 *
 * Re-toned onto the MoMo palette: the body follows `--momo` (MoMo Pink), the
 * accents are plum-black and Pink -1. The geometry itself is untouched — swap
 * the paths if the mascot should change, the colours already follow the theme.
 */
type Tone = 'full' | 'solid' | 'soft';

export default function Banana({
  size = 28,
  tone = 'full',
  className = '',
  style,
}: {
  size?: number;
  tone?: Tone;
  className?: string;
  style?: React.CSSProperties;
}) {
  const body =
    tone === 'full'
      ? 'rgb(var(--banana))'
      : tone === 'solid'
      ? 'currentColor'
      : 'rgb(var(--banana))';
  const dark = tone === 'full' ? '#5E0039' : 'currentColor'; // deep MoMo plum

  return (
    <svg
      viewBox="0 0 48 48"
      width={size}
      height={size}
      className={className}
      style={style}
      aria-hidden
      focusable="false"
    >
      <path
        d="M9 13C7.5 27 14 36 25 38.5c7 1.8 13.5.1 16-4.4"
        fill="none"
        stroke={body}
        strokeWidth="12"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {tone === 'full' && (
        <path
          d="M13.5 17c-.7 9 4 14.5 11.5 16.4"
          fill="none"
          stroke="#FEC8DC"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
      )}
      <path
        d="M9 13c-.7-2.4-1.1-4-1.6-5.6"
        fill="none"
        stroke={dark}
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path
        d="M41 34.5c.5-.8.9-1.6 1.2-2.4"
        fill="none"
        stroke={dark}
        strokeWidth="4.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * The square brand mark: MoMo Pink badge + knocked-out glyph.
 * The glyph inherits `--on-accent`, so it is white on the light theme's deep
 * pink (7.5:1) and plum-black on the dark theme's bright pink (5.3:1).
 */
export function BananaMark({
  size = 28,
  className = '',
  inverted = false,
}: {
  size?: number;
  className?: string;
  /** White badge + pink glyph, for use on the pink hero band. */
  inverted?: boolean;
}) {
  return (
    <span
      className={`grid shrink-0 place-items-center rounded-[28%] ${
        inverted ? 'bg-paper text-[#A50064]' : 'text-paper'
      } ${className}`}
      style={{ width: size, height: size, ...(inverted ? {} : { background: 'var(--hero)' }) }}
    >
      <svg viewBox="0 0 48 48" width={size * 0.72} height={size * 0.72} aria-hidden focusable="false">
        <g transform="translate(24 25) scale(.7) translate(-24 -24)">
          <path
            d="M9 13C7.5 27 14 36 25 38.5c7 1.8 13.5.1 16-4.4"
            fill="none"
            stroke="currentColor"
            strokeWidth="12"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path d="M9 13c-.7-2.4-1.1-4-1.6-5.6" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" />
          <path d="M41 34.5c.5-.8.9-1.6 1.2-2.4" fill="none" stroke="currentColor" strokeWidth="4.2" strokeLinecap="round" />
        </g>
      </svg>
    </span>
  );
}
