/** The festivals the game dresses up for, by the date in India (where nearly all its players are). */
const FESTIVALS = [
  { id: 'diwali', from: '2026-11-05', to: '2026-11-11' }, // (to Bhai Dooj, 10 or 11 Nov by panchang)
];
const IST = 5.5 * 3600e3;

/**
 * The festival on today (its id), or null: it comes and goes by itself, nothing to
 * take down afterwards. ?festival=diwali or ?festival=off overrides the date (testing).
 */
export function festivalNow(params, now = Date.now()) {
  const asked = params?.get?.('festival');
  if (asked) return FESTIVALS.some((f) => f.id === asked) ? asked : null;
  const day = new Date(now + IST).toISOString().slice(0, 10);
  return FESTIVALS.find((f) => day >= f.from && day <= f.to)?.id ?? null;
}
