/**
 * Keeps the race's messages from landing on each other. The siren pill,
 * the race info, the minimap and the points box stay put (`fixed`); the
 * banner, the points ticker, the call-out line, the drift count and WRONG
 * WAY (`movable`) each keep their own place on the screen unless something
 * above them is in the way, and then drop just below it. Taken from the top
 * of the screen down, so a banner that pushes the ticker down pushes the
 * call-out under the ticker too.
 *
 * Pure (no DOM): boxes are { x0, x1, y0, h, fixed, over, floor }, in screen
 * pixels, with y0 where the item sits on its own; returns, for each, how far
 * down to move it. gap / gapX: the room to leave below / beside; bottom: the
 * lowest it may end (a push never shoves anything off screen), and a box's own
 * `floor` (the top of the buttons under it: never pushed onto them). `over`: a
 * fixed box that pushes anything it overlaps down past it, even something that
 * starts above it (the big number in the middle: nothing can go on it, and it
 * can't move).
 *
 * When something can't go far enough down (its floor, the screen's bottom)
 * and so lands on another, the stack is tried again with the stuck ones placed
 * first: a wide call-out that may not go onto the buttons takes the place it
 * wants, and a banner that may go lower goes under it. The packing with fewer
 * overlaps wins.
 */
export function stackColumn(boxes, opts = {}) {
  const order = boxes.map((b, i) => i).filter((i) => boxes[i] && !boxes[i].fixed).sort((a, b) => boxes[a].y0 - boxes[b].y0);
  const first = place(boxes, order, opts);
  if (!first.stuck.length) return first.shift;
  const again = place(boxes, [...first.stuck, ...order.filter((i) => !first.stuck.includes(i))], opts);
  return again.overlaps < first.overlaps ? again.shift : first.shift;
}

/** One packing, taking the movable boxes in `order`. */
function place(boxes, order, { gap = 6, gapX = 6, bottom = Infinity } = {}) {
  const placed = [];
  const shift = boxes.map(() => 0);
  const stuck = [];
  for (const b of boxes) if (b?.fixed) placed.push({ x0: b.x0, x1: b.x1, y0: b.y0, y1: b.y0 + b.h, over: !!b.over });
  const clash = (o, b, y) => !(o.x1 + gapX <= b.x0 || o.x0 >= b.x1 + gapX) && !(o.y1 + gap <= y || o.y0 >= y + b.h);
  for (const i of order) {
    const b = boxes[i];
    let y = b.y0;
    // (down past whatever it overlaps, then whatever that lands it on, and so on)
    for (let pass = 0; pass < 8; pass++) {
      let moved = false;
      for (const o of placed) {
        if (o.x1 + gapX <= b.x0 || o.x0 >= b.x1 + gapX) continue; // (side by side, with room: a pop-in grows a little)
        if (o.y1 + gap <= y || o.y0 >= y + b.h) continue; // (above it with room, or below it)
        // (only things that start above it push it down: one below is the one that moves)
        if (!o.over && o.y0 > y + b.h * 0.5 && o.y0 > b.y0) continue;
        y = o.y1 + gap;
        moved = true;
      }
      if (!moved) break;
    }
    const want = y;
    y = Math.max(b.y0, Math.min(y, Math.min(bottom, b.floor ?? Infinity) - b.h));
    if (y < want && placed.some((o) => clash(o, b, y))) stuck.push(i);
    shift[i] = Math.round(y - b.y0);
    placed.push({ x0: b.x0, x1: b.x1, y0: y, y1: y + b.h });
  }
  // (how much ends up on something else: what the second try is judged by)
  let overlaps = 0;
  for (let a = 0; a < placed.length; a++) {
    for (let c = a + 1; c < placed.length; c++) {
      const p = placed[a];
      const q = placed[c];
      const ox = Math.min(p.x1, q.x1) - Math.max(p.x0, q.x0);
      const oy = Math.min(p.y1, q.y1) - Math.max(p.y0, q.y0);
      if (ox > 0 && oy > 0) overlaps += ox * oy;
    }
  }
  return { shift, stuck, overlaps };
}
