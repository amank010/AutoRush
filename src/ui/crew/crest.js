import { CREST_COLORS, CREST_SHAPES } from '../../progress/crewRules.js';

const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** The shapes, drawn in a 64×64 box (crewRules.js CREST_SHAPES, in order). */
const PATHS = {
  shield: 'M32 3 58 11v20c0 15-10 25-26 30C16 56 6 46 6 31V11z',
  round: 'M32 4a28 28 0 1 1 0 56 28 28 0 0 1 0-56z',
  diamond: 'M32 2 62 32 32 62 2 32z',
  hex: 'M17 5h30l15 27-15 27H17L2 32z',
  plate: 'M9 11h46a6 6 0 0 1 6 6v30a6 6 0 0 1-6 6H9a6 6 0 0 1-6-6V17a6 6 0 0 1 6-6z',
  star: 'M32 2l8.6 13 15.4-3-3 15.4L62 36l-13 8.6 3 15.4-15.4-3L32 63l-4.6-6L12 60l3-15.4L2 36l9-8.6L8 12l15.4 3z',
};

/** How light a colour is, 0 to 1. */
function light(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return 0.2126 * r ** 2.2 + 0.7152 * g ** 2.2 + 0.0722 * b ** 2.2;
}

let n = 0;
/** A crew's crest: its shape in its first colour, a band in the second with its tag on it. crew: { shape, c1, c2, tag }. */
export function crest({ shape = 0, c1 = 0, c2 = 2, tag = '' } = {}, cls = '') {
  const path = PATHS[CREST_SHAPES[shape]] ?? PATHS.shield;
  const a = CREST_COLORS[c1] ?? CREST_COLORS[0];
  const b = CREST_COLORS[c2] ?? CREST_COLORS[2];
  const id = `cr${++n}`;
  const text = esc(String(tag).slice(0, 4));
  const size = [0, 30, 28, 23, 18][text.length] ?? 18;
  return `<svg class="crest ${cls}" viewBox="0 0 64 64" aria-hidden="true"><clipPath id="${id}"><path d="${path}"/></clipPath>
<path d="${path}" fill="${a}"/><g clip-path="url(#${id})"><path d="M0 0h64L0 40z" fill="#fff" opacity=".16"/><path d="M0 21.5h64v22H0z" fill="${b}"/><path d="M0 21.5h64M0 43.5h64" stroke="#1a1130" stroke-width="2.4"/></g>
<path d="${path}" fill="none" stroke="#1a1130" stroke-width="3.4" stroke-linejoin="round"/>
<text x="32" y="32.8" text-anchor="middle" dominant-baseline="central" font-size="${size}" fill="${light(b) > 0.3 ? '#1a1130' : '#fff4e8'}">${text}</text></svg>`;
}
