/**
 * Every panel whole on the screen: no scrolling, whatever the window's size.
 *
 * The stylesheet sizes the panels for the usual screens; between them (a
 * 1728×876 browser window, a 1440×790 one, a phone with the address bar up)
 * a panel could still be a little taller than the room it has, and its
 * buttons were a scroll away. Such a panel is drawn smaller: laid out at its
 * own size in a bigger box, then scaled down into the room there is, keeping
 * the width it had (so its words wrap less, not more).
 *
 * A panel with too much in it for that (the results on a phone: FLOOR and
 * ROOMY below) says how to be shorter first: watchPanel(panel, { levels,
 * onLevel }). Level 0 is everything; the first level that fits at a
 * comfortable size is used.
 *
 * Scaled with the `scale` property, not `zoom`: browsers disagree on where a
 * zoomed element says it is (getBoundingClientRect), and the pop-in
 * animations use `transform`, which `scale` adds to.
 */
export const FLOOR = 0.66; // smaller than this it can't be read: the panel scrolls after all (.fit-over: its buttons stay in view)
export const ROOMY = 0.8; // how much smaller is fine on a desktop, whose words are big, before a level is given up
export const ROOMY_PHONE = 0.92; // and on a phone, whose words are small already
const STEPS = 7; // halvings between FLOOR and 1: within 0.3%

const PHONE = '(max-aspect-ratio: 4/5), (max-height: 520px)';
const PANELS = '.screen > .panel, .sheet > .panel, .city-dialog > .panel, .lobby-panel';

/**
 * The biggest scale from floor to 1 that fits, or null if not even floor does.
 * fits(scale) must hold for every scale below one it holds for.
 */
export function biggestFit(fits, floor = FLOOR, steps = STEPS) {
  if (fits(1)) return 1;
  if (!fits(floor)) return null;
  let lo = floor;
  let hi = 1;
  for (let i = 0; i < steps; i++) {
    const mid = (lo + hi) / 2;
    if (fits(mid)) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** The level to use: the first whose scale is roomy, else the one with the biggest. scaleOf(level): biggestFit's answer. */
export function pickLevel(levels, scaleOf, roomy) {
  let best = { level: 0, scale: null };
  for (let level = 0; level <= levels; level++) {
    const scale = scaleOf(level);
    if (scale != null && (best.scale == null || scale > best.scale + 0.005)) best = { level, scale };
    if (scale != null && scale >= roomy) return { level, scale };
  }
  return best.scale == null ? { level: levels, scale: null } : best;
}

const watched = new Map(); // panel -> { levels, onLevel, key }

/** The room a panel has: its container, less the padding and whatever else is in the flow beside it (the results' ad). */
function room(panel) {
  const box = panel.parentElement;
  const cs = getComputedStyle(box);
  let height = box.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
  if (cs.flexDirection === 'column') {
    for (const el of box.children) {
      if (el === panel || !el.offsetHeight) continue;
      const s = getComputedStyle(el);
      if (s.position === 'fixed' || s.position === 'absolute') continue;
      height -= el.offsetHeight + parseFloat(s.marginTop) + parseFloat(s.marginBottom);
    }
  }
  return Math.max(0, height);
}

function clear(panel) {
  panel.classList.remove('fitted', 'fit-over');
  for (const p of ['width', 'max-width', 'max-height', 'margin', 'scale', 'flex', 'align-self']) panel.style.removeProperty(p);
}

/**
 * A phone's keyboard open over the panel: some browsers (and the Android
 * app) shrink the window for it. The panel isn't squeezed into what's left:
 * it keeps its size and scrolls to the field being typed in.
 */
let restHeight = 0;
function typing() {
  const on = document.activeElement?.matches?.('input, textarea') && window.innerHeight < restHeight * 0.8;
  if (!on) restHeight = window.innerHeight;
  return on;
}

/** Size one panel now (a hidden one is left for when it shows). */
export function fitPanel(panel) {
  const w = watched.get(panel);
  if (!w || !panel.getClientRects().length) return;
  clear(panel);
  w.onLevel?.(0);
  if (typing()) return;
  const height = room(panel);
  if (!height) return;
  // (a panel as tall as its screen, the online one: its box grows with what's in it)
  const { alignItems, flexDirection } = getComputedStyle(panel.parentElement);
  const stretched = flexDirection === 'row' && /stretch|normal/.test(alignItems);
  const lay = (scale, tallest = `${height / scale}px`) => {
    panel.style.setProperty('flex', 'none');
    if (stretched) panel.style.setProperty('align-self', 'flex-start');
    panel.style.setProperty('max-width', 'none', 'important');
    panel.style.setProperty('width', `${w.width / scale}px`, 'important');
    panel.style.setProperty('max-height', tallest, 'important');
  };
  const { level, scale } = pickLevel(
    w.levels,
    (l) => {
      clear(panel);
      w.onLevel?.(l);
      w.width = panel.offsetWidth;
      // (its own full height, padding and all: what merely doesn't scroll may still run into the padding)
      return biggestFit((s) => {
        lay(s, 'none');
        return panel.offsetHeight <= height / s + 0.5;
      });
    },
    w.roomy ?? (matchMedia(PHONE).matches ? ROOMY_PHONE : ROOMY)
  );
  clear(panel);
  w.onLevel?.(level);
  if (scale === 1) return;
  w.width = panel.offsetWidth;
  const s = scale ?? FLOOR;
  lay(s);
  // the box it takes up is the size it's drawn at (it's scaled from the middle of its top edge)
  const side = -(panel.offsetWidth * (1 - s)) / 2;
  panel.style.setProperty('margin', `0 ${side}px ${-panel.offsetHeight * (1 - s)}px`, 'important');
  panel.style.setProperty('scale', String(s));
  panel.classList.add('fitted');
  panel.classList.toggle('fit-over', scale == null);
}

let queued = false;
const dirty = new Set();
function later(panel) {
  dirty.add(panel);
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    const list = [...dirty];
    dirty.clear();
    list.forEach(fitPanel);
  });
}

// what's inside grew or shrank (a list filled in, another tab, the fonts arriving)
const sizes = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver((entries) => {
  for (const { target } of entries) {
    const panel = target.closest('[data-fit]');
    if (!panel) continue;
    const size = `${target.offsetWidth}x${target.offsetHeight}`;
    if (seen.get(target) === size) continue;
    seen.set(target, size);
    later(panel);
  }
});
const seen = new WeakMap();

// a screen showing: before it's painted (a microtask), so it never jumps
const shows = typeof MutationObserver === 'undefined' ? null : new MutationObserver((list) => {
  for (const { target } of list) for (const panel of watched.keys()) if (target.contains(panel)) fitPanel(panel);
});

/**
 * Keep a panel whole from now on. levels: how many shorter versions it has;
 * onLevel(n): be the nth (0: everything); roomy: the smallest scale a level is
 * kept at before the next is tried (1: only at full size — the Online screen's
 * banner, which goes before any button shrinks for it).
 */
export function watchPanel(panel, { levels = 0, onLevel = null, roomy = null } = {}) {
  const known = watched.get(panel);
  watched.set(panel, { levels, onLevel, roomy, width: 0 });
  if (known) return fitPanel(panel);
  panel.dataset.fit = '';
  for (const el of panel.children) {
    sizes?.observe(el);
    for (const inner of el.children) sizes?.observe(inner);
  }
  for (let up = panel.parentElement; up && up !== document.body; up = up.parentElement) {
    shows?.observe(up, { attributes: true, attributeFilter: ['class', 'open'] });
  }
  fitPanel(panel);
}

/** Every panel on the page (again after one is added: it's the same for those already watched). */
export function watchPanels(root = document) {
  for (const panel of root.querySelectorAll(PANELS)) if (!watched.has(panel)) watchPanel(panel);
}

/** The window changed size: at once, not a frame later. */
export function fitAll() {
  for (const panel of watched.keys()) fitPanel(panel);
}
if (typeof window !== 'undefined') window.addEventListener('resize', fitAll);
