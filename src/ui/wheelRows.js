/**
 * A mouse wheel over a row that scrolls sideways (the home's countries, cities
 * and track cards) scrolls it sideways (the user, 10 Dec 2026: "if through mouse
 * i scroll on tracks or cities or countries they should scroll to right side").
 * A wheel only turns up and down, so that's taken as along the row. A
 * trackpad's own sideways swipe already scrolls it, and is left alone; at the
 * row's end the wheel does nothing more. A row that snaps to its cards stops
 * snapping while the wheel turns (or a notch could snap it straight back) and
 * snaps to the nearest card once it stops.
 */
const SNAP_BACK = 160; // ms after the last notch before the row snaps to a card again

/** step(row, e): how far a wheel event moves it, in px (pure: lines and pages turned into pixels). */
export function wheelStep(e, row) {
  const unit = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? row.clientWidth : 1;
  return e.deltaY * unit;
}

export function wheelSideways(row) {
  if (!row || row.dataset.wheel) return;
  row.dataset.wheel = '1';
  let timer = 0;
  row.addEventListener(
    'wheel',
    (e) => {
      if (e.ctrlKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return; // (a pinch, or a sideways swipe)
      const max = row.scrollWidth - row.clientWidth;
      if (max < 2) return;
      const dy = wheelStep(e, row);
      if ((dy < 0 && row.scrollLeft <= 0) || (dy > 0 && row.scrollLeft >= max - 1)) return;
      e.preventDefault();
      row.style.scrollSnapType = 'none';
      row.scrollLeft += dy;
      clearTimeout(timer);
      timer = setTimeout(() => (row.style.scrollSnapType = ''), SNAP_BACK);
    },
    { passive: false }
  );
}
