/**
 * Duotone filters for `.photo`: feColorMatrix flattens to luminance, then
 * feComponentTransfer maps that ramp onto two brand colours.
 * `color-interpolation-filters="sRGB"` is required — the SVG default is
 * linearRGB, which washes the midtones out.
 */

// light: #A50064 → #FFF0F5
const LIGHT = { r: [0.647, 1.0], g: [0.0, 0.941], b: [0.392, 0.961] };
// dark: #1E0714 → #B85079. A mid pink, not bright: these photos have a
// blown-out background and a bright highlight would glow off the dark page.
const DARK = { r: [0.118, 0.722], g: [0.027, 0.314], b: [0.078, 0.475] };

const LUMA = [
  '0.2126 0.7152 0.0722 0 0',
  '0.2126 0.7152 0.0722 0 0',
  '0.2126 0.7152 0.0722 0 0',
  '0 0 0 1 0',
].join(' ');

function Duotone({ id, ramp }: { id: string; ramp: typeof LIGHT }) {
  return (
    <filter id={id} colorInterpolationFilters="sRGB">
      <feColorMatrix type="matrix" values={LUMA} />
      <feComponentTransfer>
        <feFuncR type="table" tableValues={ramp.r.join(' ')} />
        <feFuncG type="table" tableValues={ramp.g.join(' ')} />
        <feFuncB type="table" tableValues={ramp.b.join(' ')} />
      </feComponentTransfer>
    </filter>
  );
}

export default function DuotoneDefs() {
  return (
    <svg
      aria-hidden
      focusable="false"
      width="0"
      height="0"
      style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden' }}
    >
      <defs>
        <Duotone id="duotone-light" ramp={LIGHT} />
        <Duotone id="duotone-dark" ramp={DARK} />
      </defs>
    </svg>
  );
}
