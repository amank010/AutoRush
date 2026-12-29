/** m (real): a mapped signal this far from the race road's middle still belongs to its junction. */
const REACH = 50;
/** m along the lap: signals this close are one junction (its approaches, its crossings). */
const MERGE = 45;
const SNAP = 30; // m: a street's mouth this near is the junction the signal is for
const STOP_BACK = 4.6; // m: the stop line, back from the pole
const GRID = 46; // m: nothing stops the pack on the grid, this far behind the line…
const CLEAR = 45; // … nor just past it
const SLIDE = 15; // m a signal may move to get off the grid

/**
 * Where the race road meets the real traffic lights. signals: [[x, z]...] from
 * the map, in game metres; scale: the track's (game metres per real one). The
 * map has a node for each approach of a big junction, so what lands close
 * together round the lap is one signal; a signal on a flyover's underside or
 * in an underpass isn't the race's. Returns, in lap order, [{ s, side, nodes }]:
 * s: where its pole stands, just before the junction (its stop line is
 * STOP_BACK further back); side: the side the street opens on, 0 if none does
 * (a signal for a pedestrian crossing); nodes: how many map nodes it stands for.
 */
export function signalSpots(track, signals, scale) {
  const pj = { index: 0, s: 0, d: 0, y: 0 };
  const hits = [];
  for (const [x, z] of signals) {
    track.project(x, z, -1, pj);
    if (Math.abs(pj.d) / scale > REACH) continue;
    if (track.elevated?.[pj.index] || track.sunk?.[pj.index]) continue;
    hits.push(pj.s);
  }
  hits.sort((a, b) => a - b);
  const groups = [];
  for (const s of hits) {
    const g = groups[groups.length - 1];
    if (g && s - g.to < MERGE) {
      g.to = s;
      g.nodes++;
    } else groups.push({ from: s, to: s, nodes: 1 });
  }
  // (one either side of the start line)
  if (groups.length > 1 && groups[0].from + track.length - groups[groups.length - 1].to < MERGE) {
    const last = groups.pop();
    groups[0].from = last.from - track.length;
    groups[0].nodes += last.nodes;
  }
  const out = [];
  for (const g of groups) {
    const mid = track.wrapS((g.from + g.to) / 2);
    let mouth = null;
    for (const j of track.junctions || []) {
      if (j.open || (j.named && !j.signal)) continue;
      const off = Math.abs(track.deltaS(j.s, mid));
      if (off < SNAP && (!mouth || j.w > mouth.w || (j.w === mouth.w && off < Math.abs(track.deltaS(mouth.s, mid))))) mouth = j;
    }
    let s = mouth ? mouth.s - mouth.span - 1.4 : g.from + STOP_BACK;
    // off the grid, if a short way back does it (the map's scale is rough here anyway)
    const line = track.wrapS(s - STOP_BACK);
    if (line > track.length - GRID || line < CLEAR) {
      const back = line < CLEAR ? line + GRID : line - (track.length - GRID);
      if (back > SLIDE) continue;
      s -= back;
    }
    s = track.wrapS(s);
    if (out.some((o) => Math.abs(track.deltaS(o.s, s)) < MERGE)) continue;
    out.push({ s, side: mouth ? mouth.signal || mouth.side : 0, nodes: g.nodes });
  }
  return out.sort((a, b) => a.s - b.s);
}
