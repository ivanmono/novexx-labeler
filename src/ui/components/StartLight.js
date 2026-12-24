/**
 * The light around the start button (DT-89): a comet that circles the button while the machine runs,
 * and a second light on the button's inner edge in step with it. Everything is drawn once; CSS only
 * rotates and fades whole layers (`styles/start-light.css`), so the GPU composites it without
 * repainting (docx §3: basic animations only).
 *
 * Geometry in a 240 px box around the 144 px button: outer ring r 84, inner edge r 71.
 */
const C = 120;
const R = 84;
const R_IN = 71;

const point = (r, deg) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return `${(C + r * Math.cos(a)).toFixed(3)} ${(C + r * Math.sin(a)).toFixed(3)}`;
};
/** Colour along the light, k = 0 (tail) … 1 (tip). */
const hue = (k) =>
  k < 0.62
    ? `color-mix(in srgb,var(--light) ${Math.round((k / 0.62) * 100)}%,var(--light-tail))`
    : `color-mix(in srgb,var(--light-tip) ${Math.round(((k - 0.62) / 0.38) * 100)}%,var(--light))`;
const segment = (r, from, to, width, opacity, k) =>
  `<path d="M${point(r, from)}A${r} ${r} 0 0 1 ${point(r, to)}" stroke-width="${width}" stroke-opacity="${opacity}" style="stroke:${hue(k)}"/>`;
const range = (from, to, step) =>
  Array.from({ length: Math.ceil((to - from) / step) }, (_, i) => from + i * step);
const tip = (r, width) =>
  `<circle cx="${C}" cy="${C - r}" r="${width / 2}" stroke="none" style="fill:var(--light-tip)"/>`;

/** One stroke that swells toward the front and closes in a round end of the same width. */
const comet = (sweep, width) =>
  range(-sweep, 0, 1)
    .map((a) => {
      const k = (a + sweep) / sweep;
      const w = (1.2 + (width - 1.2) * k ** 2.2).toFixed(2);
      return segment(R, a, Math.min(0, a + 1.08), w, (k ** 1.1).toFixed(3), k);
    })
    .join('') + tip(R, width);

/** Thin light on the button's inner edge. */
const rim = (sweep, width) =>
  range(-sweep, 0, 2)
    .map((a) => {
      const k = (a + sweep) / sweep;
      return segment(R_IN, a, a + 2.12, width, (k ** 1.4).toFixed(3), k);
    })
    .join('') + tip(R_IN, width);

/** Soft light: wide, faint strokes on top of each other that fade along the tail and round off past the tip. */
const halo = (width, sweep, opacity) => {
  const over = width / 3.2;
  return range(-sweep, over, 3)
    .map((a) => {
      const k = Math.min(1, (a + sweep) / sweep);
      const end = a <= -over ? 1 : Math.cos(((a + over) / (2 * over)) * (Math.PI / 2)) ** 2;
      return segment(R, a, a + 3.1, width, (opacity * k ** 1.5 * end).toFixed(4), k * 0.86);
    })
    .join('');
};
const glow = [46, 40, 34, 29, 24, 20, 16, 12, 9, 6]
  .map((width, i) => halo(width, 130 + i * 11, 0.035 + i * 0.012))
  .join('');

const layer = (cls, body) =>
  `<svg class="${cls}" viewBox="0 0 240 240" fill="none" aria-hidden="true" data-static>${body}</svg>`;

const RING = layer('start-ring', `<circle cx="${C}" cy="${C}" r="${R}"/>`);
const ORBIT = layer(
  'start-orbit',
  `<g class="start-orbit__glow">${glow}</g>${comet(300, 5.2)}${rim(190, 2)}`,
);
const ORBIT_EMPTY = layer('start-orbit', '');

/** Light that falls from the comet onto the button's face; goes inside the face, under the icon. */
export const START_SPILL = '<span class="start-spill" aria-hidden="true" data-static></span>';

/**
 * Put the light around the start button.
 * @param {string} button markup of the button
 * @param {'run'|'pause'|'ready'|'locked'|'warning'|'alarm'|'off'} light
 * @param {string} [attrs] attributes for the root (the Figma component marker)
 * @param {{ shapes?: boolean }} [opts] shapes false: only the empty `data-static` layers, for patching a
 *   button that is already on the page; its 1,000 shapes never change (P4-06)
 */
export function renderStartLight(button, light, attrs = '', { shapes = true } = {}) {
  return `<div class="start-stage shrink-0" data-light="${light}" ${attrs}><span class="start-bloom" aria-hidden="true" data-static></span>${button}${RING}${shapes ? ORBIT : ORBIT_EMPTY}</div>`;
}
