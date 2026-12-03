/**
 * The results on a screen too short for all of them (ui/fit.js), level by
 * level: the podium and you instead of all eight, then the smaller rewards
 * gathered into one line ("Other bonuses ×6"), then the day's challenges as
 * three pips. The total and the buttons are always whole.
 */
const fmt = (n) => Math.round(n).toLocaleString('en-IN'); // (as points.js fmtPts, which needs a page)
const FOLD = [0, 0, 9, 7, 5, 5]; // the most reward lines shown, by level (0: all)
export const RESULT_LEVELS = FOLD.length - 1;

/**
 * Which reward lines go into "Other bonuses" so that at most `max` rows show.
 * lines: [{ points, keep }], keep: never hidden (the finish, the first race,
 * the cup, a streak, the challenges, a fine). The smallest go first.
 * Returns { hidden: [index…], points }.
 */
export function foldPlan(lines, max) {
  if (!max || lines.length <= max) return { hidden: [], points: 0 };
  const free = lines.map((l, i) => ({ ...l, i })).filter((l) => !l.keep);
  free.sort((a, b) => a.points - b.points || b.i - a.i);
  const drop = free.slice(0, lines.length - max + 1); // (one more than the rest: the line itself takes a row)
  if (drop.length < 2) return { hidden: [], points: 0 };
  return { hidden: drop.map((l) => l.i).sort((a, b) => a - b), points: drop.reduce((sum, l) => sum + l.points, 0) };
}

/** The results panel at a level (0: everything), for watchPanel. */
export function resultsLevel(panel, level) {
  panel.classList.toggle('fit-podium', level >= 1);
  panel.classList.toggle('fit-pips', level >= 5);
  const list = panel.querySelector('.rw-list');
  const items = [...list.querySelectorAll('li:not(.more)')];
  const { hidden, points } = foldPlan(items.map((li) => ({ points: +li.dataset.points || 0, keep: !!li.dataset.keep })), FOLD[level]);
  // (folded by class, not `hidden`: rows taken out and put back would fade in all over again)
  items.forEach((li, i) => li.classList.toggle('folded', hidden.includes(i)));
  let more = list.querySelector('li.more');
  if (!more) {
    if (!hidden.length) return;
    more = document.createElement('li');
    more.className = 'more';
    more.innerHTML = '<span>Other bonuses<small></small></span><b></b>';
    list.append(more);
  }
  if (hidden.length) more.style.setProperty('--i', items.length - hidden.length); // (in turn after the rows shown)
  more.classList.toggle('folded', !hidden.length);
  more.querySelector('small').textContent = `×${hidden.length}`;
  more.querySelector('b').textContent = `+${fmt(points)}`;
}
