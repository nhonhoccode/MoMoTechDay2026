/**
 * Real duotone filters for `.photo`.
 *
 * A duotone REMAPS the tonal range: luminance 0 becomes the shadow colour and
 * luminance 1 becomes the highlight colour, with everything in between
 * interpolated. Blacks stay black, whites stay bright — the picture keeps its
 * contrast and only its hue changes.
 *
 * This replaces an earlier attempt that stacked two `mix-blend-mode: multiply`
 * overlays. Multiply can only ever darken, so two of them crushed every tone
 * toward the middle and the photos came out muddy.
 *
 * Step 1 — feColorMatrix flattens the image to luminance (Rec. 709 weights).
 * Step 2 — feComponentTransfer maps that ramp onto the two brand colours.
 * `color-interpolation-filters="sRGB"` is required; the SVG default is
 * linearRGB, which washes the midtones out.
 */

// light: shadow #A50064 (MoMo Pink) → highlight #FFF0F5
const LIGHT = { r: [0.647, 1.0], g: [0.0, 0.941], b: [0.392, 0.961] };
// dark: shadow #1E0714 (just above the page) → highlight #B85079
// The highlight is deliberately a MID pink, not a bright one: these photos have
// a blown-out background, so a bright highlight turns the whole frame into a
// glowing slab that floats off the dark page.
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
