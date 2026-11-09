/**
 * Keeps the race's messages from landing on each other. The siren pill,
 * the race info, the minimap and the points box stay put (`fixed`); the
 * banner, the points ticker, the call-out line, the drift count and WRONG
 * WAY (`movable`) each keep their own place on the screen unless something
 * above them is in the way, and then drop just below it. Taken from the top
 * of the screen down, so a banner that pushes the ticker down pushes the
 * call-out under the ticker too.
 *
 * Pure (no DOM): boxes are { x0, x1, y0, h, fixed }, in screen pixels, with
 * y0 where the item sits on its own; returns, for each, how far down to move
 * it. gap / gapX: the room to leave below / beside; bottom: the lowest it may
 * end (a push never shoves anything off screen).
 */
export function stackColumn(boxes, { gap = 6, gapX = 6, bottom = Infinity } = {}) {
  const placed = [];
  const shift = boxes.map(() => 0);
  for (const b of boxes) if (b?.fixed) placed.push({ x0: b.x0, x1: b.x1, y0: b.y0, y1: b.y0 + b.h });
  const order = boxes.map((b, i) => i).filter((i) => boxes[i] && !boxes[i].fixed).sort((a, b) => boxes[a].y0 - boxes[b].y0);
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
        if (o.y0 > y + b.h * 0.5 && o.y0 > b.y0) continue;
        y = o.y1 + gap;
        moved = true;
      }
      if (!moved) break;
    }
    y = Math.max(b.y0, Math.min(y, bottom - b.h));
    shift[i] = Math.round(y - b.y0);
    placed.push({ x0: b.x0, x1: b.x1, y0: y, y1: y + b.h });
  }
  return shift;
}
