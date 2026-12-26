/**
 * Draw each track's route map for its guide page (public/tracks/<slug>.html):
 * the real streets round the lap from the baked OpenStreetMap data, the race
 * route on top, flyovers in orange, underpasses dashed, shortcuts in yellow,
 * the start line, the traffic lights the race stops at and the place names.
 * Same colours as the in-game minimap (ui/hud.js), just bigger.
 *
 * Re-run after changing a track's layout or its map data:
 *
 *   node scripts/track-maps.mjs
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { Track } from '../src/track/Track.js';
import { TRACKS } from '../src/track/layouts/index.js';
import { geoFrame } from '../src/track/route.js';
import { signalSpots } from '../src/world/realSignals.js';

/** Page name of each track's guide (public/tracks/<slug>.html). */
const SLUGS = {
  cyber: 'cyber-city',
  nh48: 'nh-48',
  mahipalpur: 'mahipalpur',
  sansad: 'jantar-mantar',
  cp: 'new-delhi-station', // the old CP lap (Chelmsford Rd, the station flyover, Minto Bridge)
  kartavya: 'kartavya-path',
  redfort: 'red-fort',
  cpc: 'connaught-place', // the real-size CP circles
  marine: 'marine-drive',
  indiranagar: 'indiranagar',
  asiaafrika: 'asia-afrika',
  yaowarat: 'yaowarat',
  atal: 'atal-tunnel', // one way along the road (a shuttle's lap): start to the end in Lahaul, through the tunnel
};

const W = 760; // drawn width in px; the height follows the lap's shape
const PAD = 0.1; // map round the lap, as a share of its size
const MAX_TALL = 1.15; // height / width the map may have, at most…
const MIN_TALL = 0.55; // … and at least

const GREEN = { park: '#cfe7c2', golf: '#d9eccb', water: '#b6daf2', forest: '#c3dcbd' };
const CASE = ['#e3a93c', '#d8d2c6', '#ddd7cb', '#e2ddd3', '#e6e1d8'];
const FILL = ['#fbd472', '#ffffff', '#ffffff', '#ffffff', '#fbfaf7'];
const WID = [5.2, 4.2, 3.4, 2.5, 1.4];
const LINE = { yellow: '#e7b416', rapid: '#2f6fd6', airport: '#f08a24', magenta: '#c2338f', metro: '#7a7f8c', rail: '#8a8f99', violet: '#8e44ad', blue: '#1d5fc4', purple: '#7b2d8e' };

const decode = (enc, from, f) => {
  const pts = [];
  let x = 0;
  let z = 0;
  for (let k = from; k + 1 < enc.length; k += 2) {
    x += enc[k];
    z += enc[k + 1];
    pts.push(f.toGame(x, z));
  }
  return pts;
};

function draw(layout) {
  const track = new Track(layout);
  const real = geoFrame(layout.geo);
  const raw = JSON.parse(readFileSync(new URL(`../src/track/geo/${layout.id}.json`, import.meta.url)));
  // (Yaowarat's file counts in tenths of a metre, and says so: src/track/geoData.js)
  const unit = raw.unit || 1;
  const frame = { ...real, toGame: (x, z) => real.toGame(x / unit, z / unit) };

  // (a sprint: the race from its start to its finish, nothing of the hidden way back;
  // a shuttle: the way up, its way back being the same road)
  const oneWay = track.sprint || track.shuttle;
  const end = oneWay ? Math.min(track.N - 1, Math.floor(track.raceLength / track.ds)) : track.N;
  const mountain = layout.road === 'mountain';
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < track.N; i++) {
    if (oneWay && i > end) continue;
    minX = Math.min(minX, track.x[i]);
    maxX = Math.max(maxX, track.x[i]);
    minZ = Math.min(minZ, track.z[i]);
    maxZ = Math.max(maxZ, track.z[i]);
  }
  const pad = PAD * Math.max(maxX - minX, maxZ - minZ);
  minX -= pad;
  maxX += pad;
  minZ -= pad;
  maxZ += pad;
  // a long thin lap gets more map either side, so the page shows a map, not a strip
  const wide = (maxZ - minZ) / MAX_TALL - (maxX - minX);
  if (wide > 0) {
    minX -= wide / 2;
    maxX += wide / 2;
  }
  const tall = (maxX - minX) * MIN_TALL - (maxZ - minZ);
  if (tall > 0) {
    minZ -= tall / 2;
    maxZ += tall / 2;
  }
  const k = W / (maxX - minX);
  const H = Math.round((maxZ - minZ) * k);
  const X = (x) => ((x - minX) * k).toFixed(1);
  const Y = (z) => ((z - minZ) * k).toFixed(1);
  const inView = (pts) => pts.some(([x, z]) => x > minX && x < maxX && z > minZ && z < maxZ);
  const d = (pts, close) => 'M' + pts.map(([x, z]) => `${X(x)} ${Y(z)}`).join('L') + (close ? 'Z' : '');
  const route = (from, to) => {
    const pts = [];
    for (let i = from; i <= to; i++) {
      const j = ((i % track.N) + track.N) % track.N;
      pts.push([track.x[j], track.z[j]]);
    }
    return d(pts);
  };
  const out = [];

  for (const g of raw.green) {
    const pts = decode(g, 1, frame);
    if (inView(pts)) out.push(`<path d="${d(pts, true)}" fill="${GREEN[['park', 'water', 'golf', 'forest'][g[0]]]}"/>`);
  }
  // a mountain map's rivers
  for (const r of raw.rivers || []) {
    const pts = decode(r, 1, frame);
    if (inView(pts)) out.push(`<path d="${d(pts)}" stroke="#8cc4e6" stroke-width="${r[0] ? 2 : 5}"/>`);
  }
  const roads = raw.roads.map((r) => ({ cls: r[0], pts: decode(r, 3, frame) })).filter((r) => inView(r.pts)).sort((a, b) => b.cls - a.cls);
  for (const pass of [0, 1]) {
    for (const r of roads) out.push(`<path d="${d(r.pts)}" stroke="${pass ? FILL[r.cls] : CASE[r.cls]}" stroke-width="${WID[r.cls] + (pass ? 0 : 2)}"/>`);
  }
  for (const r of raw.rail) {
    const pts = decode(r, 2, frame);
    if (!inView(pts)) continue;
    const line = raw.lines[r[0]];
    const dash = line === 'rail' ? ' stroke-dasharray="6 4"' : r[1] & 2 ? ' stroke-dasharray="3 3"' : '';
    out.push(`<path d="${d(pts)}" stroke="${LINE[line] || '#888'}" stroke-width="${line === 'rail' ? 2 : 3}"${dash}/>`);
  }
  for (const [, line, x, z] of raw.stations) {
    const [gx, gz] = frame.toGame(x, z);
    if (inView([[gx, gz]])) out.push(`<circle cx="${X(gx)}" cy="${Y(gz)}" r="4" fill="#fff" stroke="${LINE[line] || '#888'}" stroke-width="2.4"/>`);
  }

  // the race route, then what stands out on it
  out.push(`<path d="${route(0, end)}" stroke="#1b1233" stroke-width="14"/>`);
  out.push(`<path d="${route(0, end)}" stroke="#3d7dff" stroke-width="8"/>`);
  const runs = [];
  // (flyovers: a city road off the ground; a mountain road's height is the mountain's)
  for (let i = 0; i < track.N && !mountain; i++) {
    if (track.y[i] <= 0.3) continue;
    const last = runs[runs.length - 1];
    if (last && last[1] === i - 1) last[1] = i;
    else runs.push([i, i]);
  }
  for (const [a, b] of runs) {
    out.push(`<path d="${route(a - 2, b + 2)}" stroke="#1b1233" stroke-width="17"/>`);
    out.push(`<path d="${route(a - 2, b + 2)}" stroke="#ff8a3d" stroke-width="10"/>`);
  }
  for (let i = 0; i < end; i++) {
    if (!track.roofed?.[i] || track.roofed[i - 1]) continue;
    let e = i;
    while (track.roofed[e + 1]) e++;
    out.push(`<path d="${route(i - 3, e + 3)}" stroke="#e8f0ff" stroke-width="7" stroke-dasharray="4 4"/>`);
  }
  for (const sc of track.shortcuts || []) {
    const pts = [];
    for (let i = 0; i < sc.N; i += 2) pts.push([sc.x[i], sc.z[i]]);
    out.push(`<path d="${d(pts)}" stroke="#1b1233" stroke-width="9"/>`);
    out.push(`<path d="${d(pts)}" stroke="#ffc53d" stroke-width="5" stroke-dasharray="7 5"/>`);
  }
  const signals = signalSpots(track, raw.signals.map(([x, z]) => frame.toGame(x, z)), layout.geo.scale);
  for (const { s } of signals) {
    const f = track.frameAt(s);
    out.push(`<circle cx="${X(f.x)}" cy="${Y(f.z)}" r="6" fill="#e5383b" stroke="#1b1233" stroke-width="2.4"/>`);
  }
  // the start line, and an arrow the way the lap runs
  const f0 = track.frameAt(0);
  const deg = (Math.atan2(f0.tz, f0.tx) * 180) / Math.PI;
  out.push(`<g transform="translate(${X(f0.x)} ${Y(f0.z)}) rotate(${deg.toFixed(1)})"><rect x="-4" y="-14" width="8" height="28" fill="#ff4f8b" stroke="#1b1233" stroke-width="2.4"/></g>`);
  // (a sprint's finish line, a shuttle's end in Lahaul: chequered)
  if (oneWay) {
    const ff = track.frameAt(track.raceLength);
    const fdeg = (Math.atan2(ff.tz, ff.tx) * 180) / Math.PI;
    out.push(`<g transform="translate(${X(ff.x)} ${Y(ff.z)}) rotate(${fdeg.toFixed(1)})"><rect x="-5" y="-15" width="10" height="30" fill="#fff" stroke="#1b1233" stroke-width="2.4"/><rect x="-5" y="-15" width="5" height="7.5" fill="#1b1233"/><rect x="0" y="-7.5" width="5" height="7.5" fill="#1b1233"/><rect x="-5" y="0" width="5" height="7.5" fill="#1b1233"/><rect x="0" y="7.5" width="5" height="7.5" fill="#1b1233"/></g>`);
  }
  const fa = track.frameAt(Math.min(90, track.length * 0.04));
  const adeg = (Math.atan2(fa.tz, fa.tx) * 180) / Math.PI;
  out.push(`<g transform="translate(${X(fa.x)} ${Y(fa.z)}) rotate(${adeg.toFixed(1)})"><path d="M-9 -10 L9 0 L-9 10 Z" fill="#fff4e8" stroke="#1b1233" stroke-width="2.4" stroke-linejoin="round"/></g>`);

  const placed = [];
  for (const [name, x, z] of layout.mapLabels || []) {
    const [gx, gz] = real.toGame(x, z);
    const half = name.length * 5.6 + 8; // keep the whole name on the map
    const tx = Math.min(W - half, Math.max(half, +X(gx)));
    const ty = Math.min(H - 26, Math.max(22, +Y(gz)));
    // (two names this close would print over each other: the first one stays)
    if (placed.some((p) => Math.abs(p.x - tx) < p.half + half - 8 && Math.abs(p.y - ty) < 20)) continue;
    placed.push({ x: tx, y: ty, half });
    out.push(`<text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}">${name.replace(/&/g, '&amp;')}</text>`);
  }
  out.push(`<text class="n" x="${W - 22}" y="34">N</text><path d="M${W - 22} 40 l-7 16 l7 -5 l7 5 Z" fill="#1b1233" stroke="none"/>`);
  out.push(`<text class="osm" x="${W - 10}" y="${H - 10}">© OpenStreetMap contributors</text>`);

  const title = `${layout.name} route map`;
  return {
    signals: signals.length,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${title.replace(/&/g, '&amp;')}">
<title>${title.replace(/&/g, '&amp;')}</title>
<style>path{fill:none;stroke-linecap:round;stroke-linejoin:round}text{font:700 15px system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;letter-spacing:.06em;fill:#1b1233;stroke:#f2efe9;stroke-width:4px;paint-order:stroke;text-anchor:middle}text.n{font-size:16px}text.osm{font-weight:500;font-size:11px;letter-spacing:0;text-anchor:end;fill:#4a4560}</style>
<rect width="${W}" height="${H}" fill="#f2efe9"/>
${out.join('\n')}
</svg>
`,
  };
}

mkdirSync(new URL('../public/tracks/', import.meta.url), { recursive: true });
// (node scripts/track-maps.mjs atal: only those)
const only = process.argv.slice(2);
for (const layout of TRACKS.filter((t) => !only.length || only.includes(t.id))) {
  const { svg, signals } = draw(layout);
  writeFileSync(new URL(`../public/tracks/${SLUGS[layout.id]}-map.svg`, import.meta.url), svg);
  console.log(`${SLUGS[layout.id]}-map.svg  ${(svg.length / 1024).toFixed(0)} kB, ${signals} signals`);
}
