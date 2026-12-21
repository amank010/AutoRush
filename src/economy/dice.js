/**
 * The free box's dice (progress/Profile.js openBox). While the API keeps the
 * wallet, the box is rolled from the wallet's own seed, moving on with every
 * roll: the API rolls it so, and the game, knowing the seed, rolls the same and
 * can show what the box holds at once. Without a wallet: Math.random, as ever.
 */

/** One roll from `meta.boxSeed` (a 32-bit number), moving the seed on. 0 ≤ n < 1. */
export function roll(meta) {
  meta.boxSeed = ((meta.boxSeed >>> 0) + 0x6d2b79f5) >>> 0;
  let t = meta.boxSeed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

let seed = null; // (the wallet's, as the API last said; null: no wallet)

/** The wallet's seed, from the API (null: none, back to Math.random). */
export function setBoxSeed(value) {
  seed = Number.isSafeInteger(value) && value >= 0 ? value : null;
}

/** The seed as it stands (rolls move it on). */
export const boxSeed = () => seed;

/** The dice for one opening of the box. */
export function boxDice() {
  if (seed == null) return Math.random;
  return () => {
    const meta = { boxSeed: seed };
    const n = roll(meta);
    seed = meta.boxSeed;
    return n;
  };
}
