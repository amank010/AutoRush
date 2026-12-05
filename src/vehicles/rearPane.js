/**
 * The level (0..1) at which each of a rear window's 6 pieces breaks out, as the
 * pane's shader works it out (CRACK_GLSL in autoModel.js: the same hash, the same
 * seed), so Combat spills glass as each piece goes. On its own, without the model,
 * so the tests can have it.
 */
export function crackFalls(seed) {
  const h = (n) => {
    const x = Math.sin(n) * 43758.5453;
    return x - Math.floor(x);
  };
  return Array.from({ length: 6 }, (_, i) => 0.45 + 0.5 * h(i * 5.3 + seed));
}
