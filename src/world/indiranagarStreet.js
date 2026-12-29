import * as THREE from 'three';
import { CROSS } from '../track/roadMesh.js';
import { addSignQuad } from './signs.js';
import { markStructure } from './mumbai.js';

/**
 * Indiranagar's streets as the 2026 Street View captures show them (8,300
 * of them, read spot by spot along the lap, scratchpad review_A-D): what
 * stands on each stretch of median, what is painted on the asphalt, the
 * bollards, the walls and gates, the temples and shrines, kiosks, murals,
 * the boards over the junctions. Every place is a distance round the lap
 * from the start line (s, m: the review's own) and a side: 'L' the lap's
 * own footpath, 'R' the far one across the median.
 *
 * Called from world/bengaluru.js with its build context (ctx.crossAt: the
 * real cross-section at a sample, Track.warpD).
 */

const C = (h) => new THREE.Color(h);
const FOOT = CROSS.CURB_H;
const KERB = CROSS.CURB;

// ------------------------------------------------------------------ places

/**
 * The track in the review's own distances: the captures were read with s
 * counted from the old start line on 100 Feet Road (the layout's mark
 * 'review'); the lap now starts on CMH Road before the station. Every s in
 * the tables here is the review's: this view of the track turns them into
 * the lap's (indexAt, frameAt, cpS, openings; everything by sample is the
 * track's own). toReview(s): a lap's s into the review's.
 */
export function reviewTrack(track) {
  const base = track.cpS[track.layout.marks.review] ?? 0;
  const L = track.length;
  const wrap = (s) => ((s % L) + L) % L;
  const view = Object.create(track);
  view.base = base;
  view.indexAt = (s) => track.indexAt(s + base);
  view.frameAt = (s, out) => track.frameAt(s + base, out);
  view.cpS = track.cpS.map((s) => wrap(s - base));
  view.openings = (track.openings || []).map((o) => ({ ...o, s: wrap(o.s - base) }));
  view.toReview = (s) => wrap(s - base);
  return view;
}

/** The frame and the real cross-section at s. */
function here(ctx, s) {
  const { track } = ctx;
  const i = track.indexAt(s);
  return { i, fr: track.frameAt(s, {}), cr: ctx.crossAt(track, i) };
}

/** The back of the footpath on a side ('L' or 'R'), as an offset across the road. */
function backOf(track, i, cr, side) {
  if (side === 'L') return cr.walkL;
  return track.divided[i] ? cr.far : cr.walkR;
}

/** The kerb's back on a side (where the footpath starts). */
function kerbOf(track, i, cr, side) {
  if (side === 'L') return -(cr.hw + KERB);
  return track.divided[i] ? cr.opp1 + KERB : cr.hw + KERB;
}

/** A side street opens off this side here (the asphalt runs on into it). */
function mouthAt(track, i, side) {
  return !!(track.mouth?.[i] & (side === 'L' ? 1 : 2));
}

/**
 * A spot by the road: `off` m out from the back of the footpath (into the
 * plot behind it; negative: onto the footpath), `along` m on from s.
 * Returns { x, z, fr, i, cr, n: [x, z] towards the road, ry facing the road,
 * ra: a box's ry with its local x along the road }.
 */
function spot(ctx, s, side, off = 0, along = 0) {
  const { track } = ctx;
  const { i, fr, cr } = here(ctx, s + along);
  const out = side === 'L' ? -1 : 1;
  const d = backOf(track, i, cr, side) + out * off;
  const n = [-fr.rx * out, -fr.rz * out];
  return { x: fr.x + fr.rx * d, z: fr.z + fr.rz * d, fr, i, cr, d, out, n, ry: Math.atan2(n[0], n[1]), ra: Math.atan2(-fr.tz, fr.tx) };
}

/** A box in a spot's own frame: ax along the road, an towards it (m), y its middle. */
function lbox(ctx, sp, ax, y, an, w, h, d, col, key = 'plain', opts) {
  const x = sp.x + sp.fr.tx * ax + sp.n[0] * an;
  const z = sp.z + sp.fr.tz * ax + sp.n[1] * an;
  ctx.cb.get(x, z, key).box(x, y, z, w, h, d, sp.ra, col, opts);
  return [x, z];
}

/** Keep the plants and the city off a footprint (and the trees' crowns out of it). */
function claim(ctx, x, z, w, d, ry, v = 3) {
  ctx.world.occ.markRect(x, z, w, d, ry, v);
  markStructure(ctx.world, x, z, w, d, ry);
}

// ---------------------------------------------------------------- medians

// what stands on each stretch of median (s0, s1, what): the captures
const MEDIAN_PAINT = [
  // 100 Feet Road's low kerb: black and white blocks here, bare grey with orange studs elsewhere
  [60, 125, 'bw'],
  [3210, 3560, 'bw'],
];
// rough concrete blocks in 100 Feet Road's median gaps (no way through them)
const JERSEY_GAPS = [396, 579, 742];
// Double Road's barrier past the park: its paint, stretch by stretch
const BARRIER = [
  [2440, 2600, 'bw'],
  [2600, 2995, 'grey'],
  [2995, 3140, 'bw'],
  [3140, 3190, 'bare'],
];

function medians(ctx) {
  const { track } = ctx;
  const m = track.layout.marks;
  const dEnd = track.cpS[m.dMedEnd];
  const dStart = track.cpS[m.dMedStart];
  hftKerb(ctx);
  cmhPlanter(ctx);
  // Double Road's raised earth strip, from the CMH junction to the nose
  earthStrip(ctx, track.cpS[m.cmhDouble] + 20, dEnd - 12);
  barrier(ctx, dStart - 6, track.cpS[m.domlur] - 14);
}

/** Along a closed median, every `step` m from s0 to s1: fn(s, i, fr, cr), skipping its openings. */
function alongMedian(ctx, s0, s1, step, fn) {
  const { track } = ctx;
  const len = track.deltaS(s0, s1) > 0 ? track.deltaS(s0, s1) : s1 - s0;
  for (let a = 0; a < len; a += step) {
    const s = track.wrapS(s0 + a);
    const i = track.indexAt(s);
    if (!track.divided[i] || track.medianCut?.[i]) continue;
    fn(s, i, track.frameAt(s, {}), ctx.crossAt(track, i));
  }
}

/** 100 Feet Road's median: the low kerb, painted in blocks where it is, studs where it isn't, concrete blocks in its gaps. */
function hftKerb(ctx) {
  const { track, cb } = ctx;
  const kh = 0.25;
  const BLACK = C('#1d1d20');
  const WHITE = C('#ecebe6');
  const STUD = C('#ff8a1f').multiplyScalar(1.4);
  for (const [s0, s1] of MEDIAN_PAINT) {
    alongMedian(ctx, s0, s1, 1, (s, i, fr, cr) => {
      if (track.zones[track.zoneIndex[i]].kind !== 'hft') return;
      const d = (cr.med0 - KERB + cr.opp0) / 2;
      const x = fr.x + fr.rx * d;
      const z = fr.z + fr.rz * d;
      const w = cr.opp0 - (cr.med0 - KERB) + 0.06;
      const less = Math.floor(s) % 2 ? 0.008 : 0; // (the black ones a hair smaller: on a bend each overlaps the next)
      cb.get(x, z, 'plain').box(x, (kh + 0.025 - less) / 2, z, w - less * 2, kh + 0.025 - less, 1.0, fr.heading, less ? BLACK : WHITE, { faces: '+x-x+y' });
    });
  }
  // (the studs: every 4 m where it's bare)
  alongMedian(ctx, 0, track.length, 4, (s, i, fr, cr) => {
    if (track.zones[track.zoneIndex[i]].kind !== 'hft') return;
    if (MEDIAN_PAINT.some(([a, b]) => s >= a && s <= b)) return;
    const d = (cr.med0 - KERB + cr.opp0) / 2;
    const x = fr.x + fr.rx * d;
    const z = fr.z + fr.rz * d;
    cb.get(x, z, 'emissive').box(x, kh + 0.02, z, 0.12, 0.04, 0.16, fr.heading, STUD);
  });
  // rough Jersey blocks where a gap was closed up (three end to end, grey and chipped)
  const ROUGH = C('#9b978f');
  for (const s of JERSEY_GAPS) {
    const { i, fr, cr } = here(ctx, s);
    if (!track.divided[i]) continue;
    const d = (cr.med0 - KERB + cr.opp0) / 2;
    for (const a of [-1.55, 0, 1.55]) {
      const x = fr.x + fr.rx * d + fr.tx * a;
      const z = fr.z + fr.rz * d + fr.tz * a;
      const b = cb.get(x, z, 'plain');
      b.box(x, kh + 0.15, z, 0.6, 0.3, 1.5, fr.heading + a * 0.02, ROUGH);
      b.box(x, kh + 0.55, z, 0.3, 0.5, 1.48, fr.heading + a * 0.02, ROUGH.clone().multiplyScalar(1.04));
    }
  }
}

/**
 * CMH Road's median under the metro: a planted strip behind low kerbs painted
 * in black and white blocks (black and yellow by the station's entrance), a
 * maroon two-rail pipe railing along both edges in front of dense shrubs; past
 * the station a dark green welded mesh instead. The columns stand in it.
 */
function cmhPlanter(ctx) {
  const { track, cb, world, atlas } = ctx;
  const m = track.layout.marks;
  const s0 = track.cpS[m.cmhIn] + 12;
  const s1 = track.cpS[m.cmhDouble] - 12;
  const meshFrom = (ctx.stationS ? track.toReview(ctx.stationS[1]) : 1165) + 4;
  const BLACK = C('#1d1d20');
  const WHITE = C('#ecebe6');
  const YELLOW = C('#f0c419');
  const MAROON = C('#6b2333');
  const SOIL = C('#5a4634');
  const mesh = atlas.items.has('blr_mesh') ? atlas.get('blr_mesh') : null;
  const piers = world.piers || [];
  const nearPier = (x, z, r) => piers.some(([px, pz, pr]) => Math.hypot(px - x, pz - z) < r + pr);
  const kh = 0.3;
  // (none where the start's gantry stands in the median: the lap's s 1.5)
  const gantry = track.toReview(1.5);
  // (room for the start gantry's post in the median; none when it hangs from the station)
  const atGantry = (s) => !track.layout.startGantry?.hang && Math.abs(track.deltaS(s, gantry)) < 3.5;
  alongMedian(ctx, s0, s1, 0.9, (s, i, fr, cr) => {
    if (track.zones[track.zoneIndex[i]].kind !== 'cmh' || cr.med1 - cr.med0 < 1) return;
    const blk = Math.floor(s / 0.9) % 2;
    const yellowHere = s > 1080 && s < 1130;
    // the kerbs' paint (each kerb's own box, over its face and top)
    for (const [a, b] of [[cr.med0 - KERB, cr.med0], [cr.med1, cr.med1 + KERB]]) {
      const d = (a + b) / 2;
      const x = fr.x + fr.rx * d;
      const z = fr.z + fr.rz * d;
      const less = blk ? 0.008 : 0;
      cb.get(x, z, 'plain').box(x, (kh + 0.025 - less) / 2, z, b - a + 0.06 - less * 2, kh + 0.025 - less, 0.9, fr.heading, blk ? BLACK : yellowHere ? YELLOW : WHITE, { faces: '+x-x+y' });
    }
    // the soil between
    {
      const d = (cr.med0 + cr.med1) / 2;
      const x = fr.x + fr.rx * d;
      const z = fr.z + fr.rz * d;
      cb.get(x, z, 'plain').box(x, kh + 0.025, z, cr.med1 - cr.med0, 0.01, 0.92, fr.heading, SOIL, { faces: '+y' });
    }
  });
  // the railings (posts every 2.5 m) or the mesh, along both edges, broken round the columns
  alongMedian(ctx, s0, s1, 2.5, (s, i, fr, cr) => {
    if (track.zones[track.zoneIndex[i]].kind !== 'cmh' || cr.med1 - cr.med0 < 1 || atGantry(s)) return;
    for (const d of [cr.med0 + 0.25, cr.med1 - 0.25]) {
      const x = fr.x + fr.rx * d;
      const z = fr.z + fr.rz * d;
      if (nearPier(x, z, 1.6)) continue;
      const b = cb.get(x, z, 'plain');
      if (s < meshFrom) {
        b.box(x, kh + 0.48, z, 0.06, 0.96, 0.06, fr.heading, MAROON);
        b.box(x, kh + 0.92, z, 0.05, 0.05, 2.52, fr.heading, MAROON);
        b.box(x, kh + 0.5, z, 0.05, 0.05, 2.52, fr.heading, MAROON);
      } else if (mesh) {
        b.box(x, kh + 0.5, z, 0.06, 1.0, 0.06, fr.heading, C('#2f5d3a'));
        for (const f of [0, Math.PI]) addSignQuad(cb.get(x, z, 'signCut'), mesh, x, kh + 0.5, z, 2.5, 1.0, fr.heading + Math.PI / 2 + f);
      }
    }
  });
  // dense shrubs (crotons, dracaena) the whole way, clear of the columns
  alongMedian(ctx, s0, s1, 2.2, (s, i, fr, cr) => {
    if (track.zones[track.zoneIndex[i]].kind !== 'cmh' || cr.med1 - cr.med0 < 1 || atGantry(s)) return;
    const x = fr.x + fr.rx * cr.medC;
    const z = fr.z + fr.rz * cr.medC;
    if (!nearPier(x, z, 1.4)) world.treeRequests.push({ type: 'bush', x, z, s: 0.8, y: kh });
  });
}

/**
 * Double Road from CMH Road to the end of its median: a raised strip of dust
 * and leaf litter 2 to 3 m wide between pale kerbs with orange cat's eyes
 * (its rain trees: avenueTrees); a stack of precast concrete rings on it
 * (s 1407-1470); at its nose a whitewashed trunk and a striped post.
 */
function earthStrip(ctx, s0, s1) {
  const { track, cb } = ctx;
  const DUST = C('#8f7d66');
  const STUD = C('#ff8a1f').multiplyScalar(1.4);
  const kh = 0.18;
  alongMedian(ctx, s0, s1, 1.5, (s, i, fr, cr) => {
    if (cr.med1 - cr.med0 < 0.8) return;
    const d = (cr.med0 + cr.med1) / 2;
    const x = fr.x + fr.rx * d;
    const z = fr.z + fr.rz * d;
    cb.get(x, z, 'plain').box(x, kh + 0.025, z, cr.med1 - cr.med0, 0.01, 1.52, fr.heading, DUST.clone().multiplyScalar(0.92 + 0.16 * ((Math.floor(s) * 7) % 5) / 5), { faces: '+y' });
    if (Math.floor(s / 1.5) % 2) return;
    for (const dd of [cr.med0 - KERB / 2, cr.med1 + KERB / 2]) {
      const sx = fr.x + fr.rx * dd;
      const sz = fr.z + fr.rz * dd;
      cb.get(sx, sz, 'emissive').box(sx, kh + 0.02, sz, 0.1, 0.04, 0.14, fr.heading, STUD);
    }
  });
  // the concrete rings, stood on end in a row
  const RING = new THREE.CylinderGeometry(0.8, 0.8, 1.5, 18, 1, true);
  for (const s of [1410, 1428, 1446, 1466]) {
    const { i, fr, cr } = here(ctx, s);
    if (!track.divided[i] || cr.med1 - cr.med0 < 1.6) continue;
    const x = fr.x + fr.rx * cr.medC;
    const z = fr.z + fr.rz * cr.medC;
    cb.get(x, z, 'plain').addGeometry(RING, new THREE.Matrix4().makeTranslation(x, kh + 0.75, z), C('#a29e95'));
  }
  RING.dispose();
  // the nose: a black and yellow striped post at its tip
  {
    const { i, fr, cr } = here(ctx, s1 - 1);
    if (track.divided[i]) {
      const x = fr.x + fr.rx * cr.medC;
      const z = fr.z + fr.rz * cr.medC;
      for (let k = 0; k < 6; k++) cb.get(x, z, 'plain').box(x, kh + 0.1 + k * 0.2, z, 0.22, 0.2, 0.22, fr.heading, k % 2 ? C('#f0c419') : C('#1d1d20'));
    }
  }
}

/**
 * Double Road past the park to Domlur: a precast barrier on a low kerb down
 * the middle, 0.75 m tall, sloped at its foot, 1.5 m segments, painted in
 * bands as BARRIER says, black and yellow chevrons where it ends at a gap.
 */
function barrier(ctx, s0, s1) {
  const { track, cb } = ctx;
  const kh = 0.15;
  // its cross-section, out from its middle line: [half width, height]
  const PROF = [[0.24, 0], [0.22, 0.08], [0.13, 0.32], [0.11, 0.75]];
  const BAND = 0.55;
  const colours = {
    bw: (k) => (k % 2 ? C('#1d1d20') : C('#ecebe6')),
    grey: (k) => (k % 2 ? C('#7d7a73') : C('#a9a59c')),
    bare: (k) => (k % 3 ? C('#a7a39a') : C('#97938a')),
  };
  const paintAt = (s) => BARRIER.find(([a, b]) => s >= a && s < b)?.[2] || 'grey';
  const fr0 = {};
  const fr1 = {};
  let prevCut = true;
  for (let s = s0; s < s1; s += BAND) {
    const i = track.indexAt(s);
    const j = track.indexAt(s + BAND);
    const cut = !track.divided[i] || !!track.medianCut?.[i] || !track.divided[j] || !!track.medianCut?.[j];
    if (cut) {
      prevCut = true;
      continue;
    }
    track.frameAt(s, fr0);
    track.frameAt(s + BAND, fr1);
    const crA = ctx.crossAt(track, i);
    const crB = ctx.crossAt(track, j);
    const k = Math.floor(s / BAND);
    // the band's colour; chevrons on the first two by a gap and the last two
    const nextCut = !!track.medianCut?.[track.indexAt(s + 2 * BAND)] || !track.divided[track.indexAt(s + 2 * BAND)];
    const end = prevCut || nextCut;
    prevCut = false;
    const col = end ? (k % 2 ? C('#1d1d20') : C('#f0c419')) : colours[paintAt(s)](k);
    const b = cb.get(fr0.x, fr0.z, 'plain');
    const A = (o, y) => [fr0.x + fr0.rx * (crA.medC + o), kh + y, fr0.z + fr0.rz * (crA.medC + o)];
    const B = (o, y) => [fr1.x + fr1.rx * (crB.medC + o), kh + y, fr1.z + fr1.rz * (crB.medC + o)];
    for (let q = 1; q < PROF.length; q++) {
      const [w0, y0] = PROF[q - 1];
      const [w1, y1] = PROF[q];
      // (the right face, then the left: each wound to face out)
      b.quad(A(w0, y0), B(w0, y0), B(w1, y1), A(w1, y1), undefined, col);
      b.quad(B(-w0, y0), A(-w0, y0), A(-w1, y1), B(-w1, y1), undefined, col);
    }
    const [wt, yt] = PROF[PROF.length - 1];
    b.quad(A(-wt, yt), A(wt, yt), B(wt, yt), B(-wt, yt), undefined, col.clone().multiplyScalar(0.92));
    // its ends: a face across at a gap (facing back along the road at its start, on at its end)
    const startsHere = end && !nextCut && !!(track.medianCut?.[track.indexAt(s - 0.3)] || !track.divided[track.indexAt(s - 0.3)]);
    if (startsHere) for (let q = 1; q < PROF.length; q++) b.quad(A(-PROF[q - 1][0], PROF[q - 1][1]), A(PROF[q - 1][0], PROF[q - 1][1]), A(PROF[q][0], PROF[q][1]), A(-PROF[q][0], PROF[q][1]), undefined, col);
    const endsNext = !!track.medianCut?.[track.indexAt(s + BAND + 0.3)] || !track.divided[track.indexAt(s + BAND + 0.3)];
    if (endsNext) for (let q = 1; q < PROF.length; q++) b.quad(B(PROF[q - 1][0], PROF[q - 1][1]), B(-PROF[q - 1][0], PROF[q - 1][1]), B(-PROF[q][0], PROF[q][1]), B(PROF[q][0], PROF[q][1]), undefined, col);
    // (an orange reflector on its top every other segment where it's freshly painted)
    if (paintAt(s) === 'bw' && k % 6 === 0) {
      const [x, , z] = A(0, yt);
      cb.get(x, z, 'emissive').box(x, kh + yt + 0.03, z, 0.08, 0.06, 0.12, fr0.heading, C('#ff8a1f').multiplyScalar(1.4));
    }
  }
}

// ------------------------------------------------------------- road paint

/**
 * What is painted on the asphalt (very little: the captures): down the
 * middle of undivided Double Road a dashed white line, a flush grey strip, a
 * black and white painted one; a white edge line along its left kerb and
 * along the barrier; zebras at the CMH junction and at 7th Main; a white X
 * at its gaps; a box X in the CMH and Double Road junction.
 */
function roadPaint(ctx) {
  const { track, cb } = ctx;
  const m = track.layout.marks;
  const WHITE = C('#e9e7df');
  const y = 0.025;
  // (on the undivided street the lap runs down its middle: d 0 is the road's centre line)
  const dEnd = track.cpS[m.dMedEnd];
  const dStart = track.cpS[m.dMedStart];
  const centre = (s0, s1, w, step, col, every = 0, dash = 0) => {
    for (let s = s0; s < s1; s += step) {
      if (every && (s - s0) % every >= dash) continue;
      const fr = track.frameAt(s + step / 2, {});
      cb.get(fr.x, fr.z, 'plain').box(fr.x, y, fr.z, w, 0.006, step + 0.01, fr.heading, typeof col === 'function' ? col(s) : col, { faces: '+y' });
    }
  };
  centre(dEnd + 6, Math.min(1870, dStart - 10), 0.12, 1.5, WHITE, 7.5, 3);
  centre(1870, 2054, 0.36, 2, C('#8d8a83'));
  centre(2054, 2140, 0.45, 0.6, (s) => (Math.floor(s / 0.6) % 2 ? C('#1d1d20') : C('#ecebe6')));
  centre(2140, dStart - 10, 0.12, 1.5, WHITE, 7.5, 3);
  // the edge lines
  for (let s = 1340; s < 2060; s += 2) {
    const i = track.indexAt(s);
    const fr = track.frameAt(s + 1, {});
    const d = -track.hwAt(i) + 0.9;
    const x = fr.x + fr.rx * d;
    const z = fr.z + fr.rz * d;
    cb.get(x, z, 'plain').box(x, y, z, 0.12, 0.006, 2.01, fr.heading, WHITE, { faces: '+y' });
  }
  for (let s = dStart; s < 3070; s += 2) {
    const i = track.indexAt(s);
    if (!track.divided[i] || track.medianCut?.[i]) continue;
    const fr = track.frameAt(s + 1, {});
    const d = track.hwAt(i) - 0.18;
    const x = fr.x + fr.rx * d;
    const z = fr.z + fr.rz * d;
    cb.get(x, z, 'plain').box(x, y, z, 0.12, 0.006, 2.01, fr.heading, WHITE, { faces: '+y' });
  }
  // the zebras: across the race carriageway, stripes along it
  for (const s of [track.cpS[m.cmhIn] - 22, 2004]) {
    const i = track.indexAt(s);
    const fr = track.frameAt(s, {});
    const hw = track.hwAt(i);
    for (let d = -hw + 0.4; d < hw - 0.3; d += 1.0) {
      const x = fr.x + fr.rx * d;
      const z = fr.z + fr.rz * d;
      cb.get(x, z, 'plain').box(x, y, z, 0.5, 0.006, 3.0, fr.heading, WHITE, { faces: '+y' });
    }
  }
  // a white X at the median's gaps and across the undivided street's side turnings
  const cross = (s, d, size) => {
    const fr = track.frameAt(s, {});
    const x = fr.x + fr.rx * d;
    const z = fr.z + fr.rz * d;
    for (const a of [Math.PI / 4, -Math.PI / 4]) cb.get(x, z, 'plain').box(x, y + 0.001, z, 0.18, 0.006, size, fr.heading + a, WHITE, { faces: '+y' });
  };
  for (const s of [1905, 2074, 2130]) cross(s, 0, 4.2);
  for (const o of track.openings || []) cross(o.s + (o.n * track.ds) / 2, track.hwAt(track.indexAt(o.s)) - 1.4, 3.2);
  // the box X in the CMH and Double Road junction
  {
    const s = track.cpS[m.cmhDouble];
    const fr = track.frameAt(s, {});
    for (const a of [Math.PI / 4, -Math.PI / 4]) cb.get(fr.x, fr.z, 'plain').box(fr.x, y + 0.002, fr.z, 0.2, 0.006, 16, fr.heading + a, WHITE, { faces: '+y' });
  }
}

// --------------------------------------------------------------- bollards

// where the footpath has a row of bollards at its kerb: [s0, s1, side, kind]
const BOLLARDS = [
  [0, 812, 'L', 'black'],
  [3212, 4002, 'L', 'black'],
  [850, 1265, 'L', 'steel'],
  [1360, 1700, 'L', 'slim'],
];
const BOLLARD = { black: { h: 0.95, r: 0.11, every: 1.4, col: '#1b1b1e' }, steel: { h: 0.8, r: 0.07, every: 2.5, col: '#2a2c30' }, slim: { h: 0.8, r: 0.05, every: 2.2, col: '#9bc23c' } };

/**
 * The bollards along the kerb, in rows with a driveway's gap now and then:
 * clear of the trees, the lamp posts (props.js: every 36 m from 4 m), the
 * side streets and anything already standing on the footpath.
 */
function bollards(ctx) {
  const { track, cb, world } = ctx;
  const trunks = new Map();
  for (const r of world.treeRequests) {
    if (r.type === 'bush') continue;
    const k = Math.floor(r.x / 8) + ',' + Math.floor(r.z / 8);
    if (!trunks.has(k)) trunks.set(k, []);
    trunks.get(k).push(r);
  }
  const nearTrunk = (x, z) => {
    for (let a = -1; a <= 1; a++) {
      for (let b = -1; b <= 1; b++) {
        for (const r of trunks.get(Math.floor(x / 8) + a + ',' + (Math.floor(z / 8) + b)) || []) if (Math.hypot(r.x - x, r.z - z) < 1.4) return true;
      }
    }
    return false;
  };
  const geo = {};
  for (const [s0, s1, side, kind] of BOLLARDS) {
    const B = BOLLARD[kind];
    const g = (geo[kind] ||= new THREE.CylinderGeometry(B.r, B.r * 1.15, B.h, 6));
    const col = C(B.col);
    for (let s = s0; s < s1; s += B.every) {
      // (rows of a dozen or so, a driveway between)
      if ((s - s0) % 22 > 18.5) continue;
      const ls = (((s + track.base - 4) % 36) + 36) % 36; // (the lap's s: props.js puts a lamp every 36 m from 4)
      if (ls < 1.2 || ls > 36 - 1.2) continue;
      const i = track.indexAt(s);
      if (mouthAt(track, i, side) || track.mouth?.[track.indexAt(s + 3)] || track.mouth?.[track.indexAt(s - 3)]) continue;
      const fr = track.frameAt(s, {});
      const cr = ctx.crossAt(track, i);
      const d = kerbOf(track, i, cr, side) + (side === 'L' ? -0.3 : 0.3);
      const x = fr.x + fr.rx * d;
      const z = fr.z + fr.rz * d;
      if (world.occ.get(x, z) >= 3 || nearTrunk(x, z)) continue;
      cb.get(x, z, 'plain').addGeometry(g, new THREE.Matrix4().makeTranslation(x, FOOT + B.h / 2, z), col);
      if (kind === 'black') cb.get(x, z, 'plain').box(x, FOOT + B.h - 0.12, z, B.r * 2.1, 0.05, B.r * 2.1, fr.heading, C('#d9d6cf'));
      world.occ.markCircle(x, z, 0.2, 2);
    }
  }
  for (const g of Object.values(geo)) g.dispose();
}

// ------------------------------------------------------------ walls, gates

/**
 * A run of wall (or railing, or fence) along the back of the footpath from s0
 * to s1: kind 'wall' (h, color, top: 'spear' | 'baluster' | 'razor' | 'pipe',
 * pillars: { every, color, h }), 'railing' (h, color), 'stripes' (a temple's
 * red and white), 'hoarding' (corrugated sheet, h, color, plinth), 'net' (green
 * shade net on poles); broken at side streets. mural: an atlas key painted
 * on its face, repeated along it.
 */
function wallRun(ctx, s0, s1, side, w) {
  const { track, cb, atlas } = ctx;
  const STEP = 2;
  const mural = w.mural && atlas.items.has(w.mural) ? atlas.get(w.mural) : null;
  for (let s = s0; s < s1; s += STEP) {
    const i = track.indexAt(s + STEP / 2);
    if (mouthAt(track, i, side)) continue;
    const sp = spot(ctx, s + STEP / 2, side, 0.15);
    const len = Math.min(STEP, s1 - s) + 0.02;
    const b = cb.get(sp.x, sp.z, 'plain');
    const box = (y, h, t, col, ox = 0) => b.box(sp.x + sp.n[0] * ox, y, sp.z + sp.n[1] * ox, t, h, len, sp.fr.heading, col);
    const col = C(w.color || '#e8e1d2');
    if (w.kind === 'railing') {
      box(FOOT + w.h, 0.05, 0.05, col);
      box(FOOT + w.h * 0.45, 0.04, 0.04, col);
      for (let k = 0; k < 2; k++) {
        const ax = (k - 0.5) * STEP * 0.5;
        lbox(ctx, sp, ax, FOOT + w.h / 2, 0, 0.05, w.h, 0.05, col);
      }
    } else if (w.kind === 'stripes') {
      for (let k = 0; k < 2; k++) lbox(ctx, sp, (k - 0.5) * STEP * 0.5, FOOT + w.h / 2, 0, STEP / 2 + 0.01, w.h, 0.25, (Math.floor(s / STEP) * 2 + k) % 2 ? C('#b8432f') : C('#f4efe2'));
      box(FOOT + w.h + 0.08, 0.16, 0.34, C('#d9a441'));
    } else if (w.kind === 'hoarding') {
      if (w.plinth) box(FOOT + w.plinth / 2, w.plinth, 0.4, C('#8d877d'));
      const y0 = FOOT + (w.plinth || 0);
      for (let k = 0; k < 3; k++) lbox(ctx, sp, (k - 1) * (STEP / 3), y0 + w.h / 2, 0, STEP / 3 + 0.01, w.h, 0.06 + (k % 2) * 0.03, col.clone().multiplyScalar(0.94 + (k % 2) * 0.08));
    } else if (w.kind === 'net') {
      lbox(ctx, sp, 0, FOOT + w.h / 2, 0, STEP + 0.01, w.h, 0.03, C('#2f6b3f'));
      lbox(ctx, sp, -STEP / 2, FOOT + w.h / 2 + 0.2, 0, 0.08, w.h + 0.4, 0.08, C('#a08562'));
    } else {
      box(FOOT + w.h / 2, w.h, 0.25, col);
      if (w.top === 'spear') {
        for (let k = 0; k < 8; k++) lbox(ctx, sp, -STEP / 2 + (k + 0.5) * (STEP / 8), FOOT + w.h + w.topH / 2, 0, 0.025, w.topH, 0.025, C('#1d1d22'));
        box(FOOT + w.h + w.topH * 0.8, 0.03, 0.03, C('#1d1d22'));
      } else if (w.top === 'baluster') {
        box(FOOT + w.h + 0.06, 0.12, 0.34, col.clone().multiplyScalar(0.95));
        for (let k = 0; k < 6; k++) lbox(ctx, sp, -STEP / 2 + (k + 0.5) * (STEP / 6), FOOT + w.h + 0.36, 0, 0.11, 0.48, 0.11, col);
        box(FOOT + w.h + 0.66, 0.1, 0.32, col.clone().multiplyScalar(0.95));
      } else if (w.top === 'razor') {
        box(FOOT + w.h + 0.25, 0.42, 0.06, C('#8e939a'));
      } else if (w.top === 'pipe') {
        box(FOOT + w.h + 0.5, 0.05, 0.05, C('#1d1d22'));
      }
      if (w.pillars && Math.floor(s / STEP) % Math.round(w.pillars.every / STEP) === 0) lbox(ctx, sp, -STEP / 2, FOOT + w.pillars.h / 2, 0, 0.55, w.pillars.h, 0.55, C(w.pillars.color));
      if (w.flowers && Math.floor(s / STEP) % 2 === 0) ctx.world.treeRequests.push({ type: 'bush', x: sp.x + sp.n[0] * -0.4, z: sp.z + sp.n[1] * -0.4, s: 1.1, y: FOOT + w.h * 0.7 });
    }
    if (mural && side === 'L') {
      // (on the wall's face, from this step's start to its end: the pattern repeats
      // every mw m along the wall, read left to right from the road)
      const mh = w.h * 0.9;
      const mw = mural.aspect * mh;
      const [u0, v0, u1, v1] = mural.uv;
      const y0 = FOOT + (w.h - mh) / 2;
      const strip = (sa, sb, fa, fb) => {
        const pa = spot(ctx, sa, side, 0.012);
        const pb = spot(ctx, sb, side, 0.012);
        const ua = u0 + (u1 - u0) * fa;
        const ub = u0 + (u1 - u0) * fb;
        cb.get(pa.x, pa.z, 'signBoard').quad([pa.x, y0, pa.z], [pb.x, y0, pb.z], [pb.x, y0 + mh, pb.z], [pa.x, y0 + mh, pa.z], [ua, v0, ub, v0, ub, v1, ua, v1], new THREE.Color(1, 1, 1), [pa.n[0], 0, pa.n[1]]);
      };
      const e = Math.min(s + STEP, s1);
      const fa = (((s - s0) % mw) + mw) % mw / mw;
      const fb = fa + (e - s) / mw;
      if (fb <= 1) strip(s, e, fa, fb);
      else {
        const cut = s + (1 - fa) * mw;
        strip(s, cut, fa, 1);
        strip(cut, e, 0, fb - 1);
      }
    }
    ctx.world.occ.markRect(sp.x, sp.z, 0.6, len, sp.fr.heading, 2);
  }
}

// the walls, railings and hoardings along the lap (s0, s1, side, what)
const WALLS = [
  [190, 211, 'L', { h: 1.6, color: '#efe2c6', pillars: { every: 4, color: '#b8432f', h: 2.0 } }],
  [417, 470, 'L', { h: 1.4, color: '#efe6cf', top: 'baluster' }],
  [478, 510, 'L', { kind: 'hoarding', h: 2.4, color: '#e9e9e4', plinth: 0.5 }],
  [1350, 1395, 'L', { h: 3.0, color: '#7a1f1c', mural: 'blr_mural_legal' }],
  [1455, 1513, 'L', { h: 1.4, color: '#f2e6c8', top: 'spear', topH: 0.9, pillars: { every: 4, color: '#efe3c6', h: 2.6 }, mural: 'blr_mural_school' }],
  [1890, 2022, 'L', { h: 2.0, color: '#2f6db5' }],
  [2024, 2140, 'L', { h: 2.4, color: '#f1efe8', top: 'razor', pillars: { every: 8, color: '#2f6db5', h: 3.0 } }],
  [2315, 2324, 'L', { kind: 'net', h: 2.6 }],
  [2325, 2430, 'L', { h: 1.2, color: '#8a3a26', top: 'spear', topH: 1.5, pillars: { every: 6, color: '#8a3a26', h: 2.0 } }],
  [2560, 2600, 'L', { h: 3.0, color: '#f4f2ec', flowers: true }],
  [2640, 2680, 'L', { kind: 'net', h: 2.2 }],
  [2745, 2765, 'L', { kind: 'stripes', h: 1.9 }],
  [2965, 2995, 'L', { h: 3.2, color: '#9e1418', mural: 'blr_mural_dragon' }],
  [2995, 3030, 'L', { kind: 'railing', h: 1.0, color: '#1d1d22' }],
  [3078, 3150, 'L', { kind: 'railing', h: 1.0, color: '#6b3d22' }],
  [3980, 4002, 'L', { kind: 'hoarding', h: 2.4, color: '#2f6db5' }],
  // across the median
  [846, 940, 'R', { kind: 'hoarding', h: 2.6, color: '#9da1a6' }],
  [3736, 3742, 'R', { kind: 'railing', h: 1.6, color: '#1d1d22' }],
  [3900, 3925, 'R', { h: 1.5, color: '#8c8780' }],
];

/** A small South Indian temple's gopuram over a gate: tiers of painted figures, a kalasha on top. */
function gopuram(ctx, sp, ax, an, w, tiers, base = FOOT) {
  const pillar = C('#b8432f');
  const gold = C('#d9a441');
  // the gate: two pillars and a lintel
  for (const e of [-1, 1]) lbox(ctx, sp, ax + e * (w / 2 - 0.3), base + 1.6, an, 0.6, 3.2, 0.9, pillar);
  lbox(ctx, sp, ax, base + 3.45, an, w, 0.5, 1.0, pillar);
  const FIG = ['#e05a7a', '#2f8fd8', '#4caf50', '#f2c230', '#ffffff'].map(C);
  let y = base + 3.7;
  for (let k = 0; k < tiers; k++) {
    const tw = w * (1 - k * 0.17);
    const th = 0.9;
    lbox(ctx, sp, ax, y + th / 2, an, tw, th, 1.0 - k * 0.12, k % 2 ? gold : C('#e8d6a8'));
    // its figures across the front
    const n = Math.max(2, Math.round(tw / 0.7));
    for (let f = 0; f < n; f++) lbox(ctx, sp, ax - tw / 2 + (f + 0.5) * (tw / n), y + th / 2, an + (1.0 - k * 0.12) / 2 + 0.03, 0.28, 0.55, 0.06, FIG[(f + k) % FIG.length]);
    y += th;
  }
  // the barrel vault on top and its kalashas
  lbox(ctx, sp, ax, y + 0.3, an, w * (1 - tiers * 0.17) + 0.2, 0.6, 0.7, C('#e07a5f'));
  for (const e of [-0.3, 0, 0.3]) lbox(ctx, sp, ax + e * w * 0.5, y + 0.85, an, 0.16, 0.5, 0.16, gold);
  return y + 1.1;
}

/** A temple's name board, hung under its gate's lintel, to the road (atlas key, width, its middle's height). */
function templeName(ctx, sp, key, w, y) {
  const { atlas, cb } = ctx;
  if (!atlas.items.has(key)) return;
  const it = atlas.get(key);
  const x = sp.x + sp.n[0] * 0.56;
  const z = sp.z + sp.n[1] * 0.56;
  addSignQuad(cb.get(x, z, 'signBoard'), it, x, y, z, w, w / it.aspect, sp.ry);
}

/** A roadside shrine: a whitewashed plinth, orange walls, a stepped roof, a saffron flag. */
function shrine(ctx, x, z, ry, s = 1) {
  const b = ctx.cb.get(x, z, 'plain');
  b.box(x, FOOT + 0.25 * s, z, 1.4 * s, 0.5 * s, 1.4 * s, ry, C('#f2efe8'));
  b.box(x, FOOT + 0.5 * s + 0.65 * s, z, 1.1 * s, 1.3 * s, 1.1 * s, ry, C('#f08a24'));
  for (let k = 0; k < 3; k++) b.box(x, FOOT + 1.8 * s + 0.15 * s + k * 0.3 * s, z, (1.3 - k * 0.35) * s, 0.3 * s, (1.3 - k * 0.35) * s, ry, k % 2 ? C('#f2c230') : C('#d9531c'));
  b.box(x, FOOT + 2.95 * s, z, 0.12, 0.4 * s, 0.12, ry, C('#d9a441'));
  b.box(x + 0.5 * s, FOOT + 2.2 * s, z, 0.04, 2.6 * s, 0.04, ry, C('#c9c4b8'));
  b.box(x + 0.5 * s + 0.3, FOOT + 3.25 * s, z, 0.6, 0.4, 0.02, ry, C('#ff8f1f'));
  claim(ctx, x, z, 1.8 * s, 1.8 * s, ry, 3);
}

/** Strings of little triangular flags from a to b (each [x, y, z]), sagging in the middle. */
function bunting(ctx, a, b, colors, sag = 0.7) {
  const n = Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / 0.5));
  const cb = ctx.cb.get((a[0] + b[0]) / 2, (a[2] + b[2]) / 2, 'plain');
  const pt = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
  for (let k = 0; k < n; k++) {
    const p0 = pt(k / n);
    const p1 = pt((k + 0.7) / n);
    const tip = pt((k + 0.35) / n);
    tip[1] -= 0.32;
    const col = C(colors[k % colors.length]);
    cb.quad(p0, p1, tip, tip, undefined, col);
    cb.quad(p1, p0, tip, tip, undefined, col);
  }
}

/** A timber road-name arch on two posts at the footpath's back, facing the traffic coming (atlas key). */
function nameArch(ctx, s, side, key) {
  const { atlas, track } = ctx;
  if (!atlas.items.has(key)) return;
  // (in the footpath's middle: its posts 1.6 m apart across it)
  const { i, cr } = here(ctx, s);
  const walk = Math.abs(backOf(track, i, cr, side) - kerbOf(track, i, cr, side));
  if (walk < 2.0) return;
  const sp = spot(ctx, s, side, -walk / 2);
  const brown = C('#5a3418');
  for (const e of [-0.8, 0.8]) {
    const x = sp.x + sp.n[0] * e;
    const z = sp.z + sp.n[1] * e;
    ctx.cb.get(x, z, 'plain').box(x, FOOT + 1.2, z, 0.12, 2.4, 0.12, sp.fr.heading, brown);
  }
  const item = atlas.get(key);
  addSignQuad(ctx.cb.get(sp.x, sp.z, 'signCut'), item, sp.x, FOOT + 2.0, sp.z, 1.8, 1.8 / item.aspect, sp.fr.heading + Math.PI, null, true);
  claim(ctx, sp.x, sp.z, 2.0, 0.4, sp.fr.heading, 3);
}

/** A bronze bust on a granite pedestal, in a little planter ring. */
function bust(ctx, s, side) {
  const sp = spot(ctx, s, side, -1.2);
  const { cb } = ctx;
  const b = cb.get(sp.x, sp.z, 'plain');
  const ring = new THREE.CylinderGeometry(1.2, 1.2, 0.4, 20, 1, true);
  b.addGeometry(ring, new THREE.Matrix4().makeTranslation(sp.x, FOOT + 0.2, sp.z), C('#9c4b33'));
  ring.dispose();
  b.box(sp.x, FOOT + 0.7, sp.z, 0.8, 1.4, 0.8, sp.ry, C('#4a4a4e'));
  lbox(ctx, sp, 0, FOOT + 1.62, 0, 0.62, 0.45, 0.36, C('#7b5a32'));
  const head = new THREE.SphereGeometry(0.19, 12, 8);
  b.addGeometry(head, new THREE.Matrix4().makeTranslation(sp.x, FOOT + 2.05, sp.z), C('#7b5a32'));
  head.dispose();
  ctx.world.treeRequests.push({ type: 'bush', x: sp.x + sp.fr.tx * 0.8, z: sp.z + sp.fr.tz * 0.8, s: 0.6, y: FOOT });
  claim(ctx, sp.x, sp.z, 2.6, 2.6, sp.fr.heading, 3);
}

/** A kiosk on the footpath: 'hex' (a hexagonal one), 'tea' (a blue box), 'toilet' (an e-toilet block), 'cabinets' (three electrical ones), 'stalls' (tin kiosks and a tarpaulin shack), 'coconut' (a cart and its heap). */
function kiosk(ctx, s, side, kind) {
  const { cb, atlas } = ctx;
  const sp = spot(ctx, s, side, -1.3);
  const b = cb.get(sp.x, sp.z, 'plain');
  const board = (key, ax, y, an, w) => {
    if (!atlas.items.has(key)) return;
    const it = atlas.get(key);
    const x = sp.x + sp.fr.tx * ax + sp.n[0] * an;
    const z = sp.z + sp.fr.tz * ax + sp.n[1] * an;
    addSignQuad(cb.get(x, z, 'signBoard'), it, x, y, z, w, w / it.aspect, sp.ry);
  };
  if (kind === 'hex') {
    const g = new THREE.CylinderGeometry(1.2, 1.2, 2.4, 6);
    b.addGeometry(g, new THREE.Matrix4().makeTranslation(sp.x, FOOT + 1.2, sp.z), C('#2f6db5'));
    const r = new THREE.ConeGeometry(1.55, 0.7, 6);
    b.addGeometry(r, new THREE.Matrix4().makeTranslation(sp.x, FOOT + 2.75, sp.z), C('#e9e6de'));
    g.dispose();
    r.dispose();
    claim(ctx, sp.x, sp.z, 2.8, 2.8, sp.fr.heading);
  } else if (kind === 'tea') {
    lbox(ctx, sp, 0, FOOT + 1.1, 0, 2.0, 2.2, 1.4, C('#1f5fb8'));
    lbox(ctx, sp, 0, FOOT + 2.3, 0.3, 2.4, 0.08, 2.0, C('#e9e6de'));
    board('blr_tea', 0, FOOT + 1.7, 0.72, 1.8);
    claim(ctx, sp.x, sp.z, 2.4, 2.2, sp.ra);
  } else if (kind === 'toilet') {
    lbox(ctx, sp, 0, FOOT + 1.25, -0.2, 5.0, 2.5, 2.5, C('#1f8f8c'));
    lbox(ctx, sp, 0, FOOT + 2.55, -0.2, 5.2, 0.1, 2.7, C('#e9e6de'));
    lbox(ctx, sp, 3.2, FOOT + 0.8, -0.2, 0.9, 1.6, 0.6, C('#2f6b3f'));
    board('blr_toilet', 0, FOOT + 2.05, 1.07, 2.6);
    claim(ctx, sp.x, sp.z, 6.6, 3.0, sp.ra);
  } else if (kind === 'cabinets') {
    for (let k = 0; k < 3; k++) lbox(ctx, sp, (k - 1) * 2.7, FOOT + 1.25, -0.4, 2.5, 2.5, 0.8, k % 2 ? C('#e9e2c9') : C('#3f7a4a'));
    claim(ctx, sp.x, sp.z, 8.4, 1.2, sp.ra);
  } else if (kind === 'stalls') {
    for (let k = 0; k < 3; k++) {
      lbox(ctx, sp, (k - 1) * 2.6, FOOT + 1.0, 0, 2.0, 2.0, 1.4, k % 2 ? C('#d83a2b') : C('#f2c230'));
      lbox(ctx, sp, (k - 1) * 2.6, FOOT + 2.1, 0.4, 2.3, 0.06, 2.0, C('#2f6db5'));
    }
    claim(ctx, sp.x, sp.z, 8, 2.4, sp.ra);
  } else if (kind === 'coconut') {
    lbox(ctx, sp, 0, FOOT + 0.7, 0, 2.2, 0.12, 1.2, C('#8a5a32'));
    for (const e of [-0.9, 0.9]) {
      const w = new THREE.CylinderGeometry(0.32, 0.32, 0.08, 12);
      const x = sp.x + sp.fr.tx * e;
      const z = sp.z + sp.fr.tz * e;
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, sp.ra, 0, 'YXZ'));
      b.addGeometry(w, new THREE.Matrix4().compose(new THREE.Vector3(x, FOOT + 0.32, z), q, new THREE.Vector3(1, 1, 1)), C('#3a2a1c'));
      w.dispose();
    }
    const nut = new THREE.SphereGeometry(0.17, 8, 6);
    for (let k = 0; k < 14; k++) {
      const ax = ((k % 5) - 2) * 0.32;
      const ay = Math.floor(k / 5) * 0.22;
      const x = sp.x + sp.fr.tx * ax;
      const z = sp.z + sp.fr.tz * ax;
      b.addGeometry(nut, new THREE.Matrix4().makeTranslation(x, FOOT + 0.9 + ay, z), C(k % 3 ? '#4f8f2f' : '#6aa83a'));
    }
    nut.dispose();
    claim(ctx, sp.x, sp.z, 2.6, 1.6, sp.ra);
  }
}

/** The temple chariot (ratha) parked by Double Road: a carved wooden car on four big wheels, its tiers gold and maroon. */
function chariot(ctx, s, side) {
  const { cb } = ctx;
  const sp = spot(ctx, s, side, -1.6);
  const b = cb.get(sp.x, sp.z, 'plain');
  const wood = C('#6b3f22');
  const wheel = new THREE.CylinderGeometry(0.75, 0.75, 0.22, 16);
  for (const ax of [-1.3, 1.3]) {
    for (const an of [-0.95, 0.95]) {
      const x = sp.x + sp.fr.tx * ax + sp.n[0] * an;
      const z = sp.z + sp.fr.tz * ax + sp.n[1] * an;
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, sp.ra, 0, 'YXZ'));
      b.addGeometry(wheel, new THREE.Matrix4().compose(new THREE.Vector3(x, 0.75, z), q, new THREE.Vector3(1, 1, 1)), wood);
    }
  }
  wheel.dispose();
  lbox(ctx, sp, 0, 1.15, 0, 3.4, 0.7, 2.2, wood);
  const tiers = [C('#8a1f2b'), C('#d9a441'), C('#8a1f2b'), C('#d9a441')];
  let y = 1.5;
  for (let k = 0; k < 4; k++) {
    const w = 2.8 - k * 0.5;
    lbox(ctx, sp, 0, y + 0.4, 0, w, 0.8, w * 0.75, tiers[k]);
    y += 0.8;
  }
  lbox(ctx, sp, 0, y + 0.35, 0, 0.8, 0.7, 0.8, C('#d9a441'));
  // its arch at the front, lined in blue
  for (const e of [-1, 1]) lbox(ctx, sp, e * 1.2, 2.6, 1.1, 0.12, 2.2, 0.12, C('#2f6db5'));
  lbox(ctx, sp, 0, 3.75, 1.1, 2.5, 0.16, 0.12, C('#2f6db5'));
  claim(ctx, sp.x, sp.z, 4.2, 3.0, sp.ra);
}

/** Bamboo scaffolding up a building's front (s0 to s1), a blue tin hoarding at its foot (WALLS). */
function scaffold(ctx, s0, s1, side, h) {
  const { cb } = ctx;
  const bamboo = C('#b59762');
  for (let s = s0; s <= s1; s += 1.8) {
    const sp = spot(ctx, s, side, 1.2);
    cb.get(sp.x, sp.z, 'plain').box(sp.x, h / 2, sp.z, 0.08, h, 0.08, sp.fr.heading, bamboo);
    const so = spot(ctx, s, side, 2.0);
    cb.get(so.x, so.z, 'plain').box(so.x, h / 2, so.z, 0.08, h, 0.08, so.fr.heading, bamboo);
  }
  for (let y = 1.8; y < h; y += 1.8) {
    for (const off of [1.2, 2.0]) {
      const mid = spot(ctx, (s0 + s1) / 2, side, off);
      lbox(ctx, mid, 0, y, 0, s1 - s0 + 0.4, 0.07, 0.07, bamboo);
    }
  }
  const mid = spot(ctx, (s0 + s1) / 2, side, 1.6);
  lbox(ctx, mid, -(s1 - s0) * 0.2, h * 0.6, 0, (s1 - s0) * 0.4, h * 0.5, 0.03, C('#3f8a4f'));
}

/** Festival flex banners on bamboo frames along the footpath's back, facing the road. */
function banners(ctx, s0, s1, side) {
  const { cb, atlas } = ctx;
  let k = 0;
  for (let s = s0 + 2; s < s1 - 2; s += 4.5, k++) {
    const key = 'blr_banner_' + ((k % 3) + 1);
    if (!atlas.items.has(key)) continue;
    const item = atlas.get(key);
    const sp = spot(ctx, s, side, -0.4);
    for (const e of [-1.6, 1.6]) lbox(ctx, sp, e, FOOT + 2.4, 0, 0.09, 4.8, 0.09, C('#b59762'));
    const x = sp.x + sp.n[0] * 0.06;
    const z = sp.z + sp.n[1] * 0.06;
    addSignQuad(cb.get(x, z, 'signBoard'), item, x, FOOT + 2.6, z, 3.0, 3.0 / item.aspect, sp.ry);
    claim(ctx, sp.x, sp.z, 3.6, 0.5, sp.ra, 2);
  }
}

/** A pole with the Kannada flag at its top. */
function flagPole(ctx, s, side) {
  const { cb, atlas } = ctx;
  const sp = spot(ctx, s, side, -0.6);
  const b = cb.get(sp.x, sp.z, 'plain');
  b.box(sp.x, FOOT + 0.3, sp.z, 0.7, 0.6, 0.7, sp.fr.heading, C('#d8d2c6'));
  b.box(sp.x, FOOT + 3.4, sp.z, 0.09, 6.2, 0.09, sp.fr.heading, C('#e9e6de'));
  const top = new THREE.SphereGeometry(0.12, 10, 8);
  b.addGeometry(top, new THREE.Matrix4().makeTranslation(sp.x, FOOT + 6.6, sp.z), C('#d9a441'));
  top.dispose();
  if (!atlas.items.has('blr_kn_flag')) return;
  const it = atlas.get('blr_kn_flag');
  const x = sp.x + sp.fr.tx * 0.65;
  const z = sp.z + sp.fr.tz * 0.65;
  addSignQuad(cb.get(x, z, 'signBoard'), it, x, FOOT + 6.0, z, 1.2, 0.8, sp.ry, null, true);
}

/** A school-zone sign at the kerb: the yellow triangle and the 25 under it. */
function schoolSign(ctx, s, side) {
  const { cb, atlas, track } = ctx;
  const { i, fr, cr } = here(ctx, s);
  const d = kerbOf(track, i, cr, side) + (side === 'L' ? -0.4 : 0.4);
  const x = fr.x + fr.rx * d;
  const z = fr.z + fr.rz * d;
  cb.get(x, z, 'plain').box(x, FOOT + 1.4, z, 0.07, 2.8, 0.07, fr.heading, C('#9aa0a6'));
  const face = side === 'L' ? fr.heading + Math.PI : fr.heading;
  if (atlas.items.has('blr_school_sign')) addSignQuad(cb.get(x, z, 'signCut'), atlas.get('blr_school_sign'), x, FOOT + 2.45, z, 0.9, 0.79, face);
  if (atlas.items.has('blr_speed25')) addSignQuad(cb.get(x, z, 'signCut'), atlas.get('blr_speed25'), x, FOOT + 1.65, z, 0.6, 0.6, face);
}

/**
 * A green direction board over the road: on a cantilever from a pole at the
 * left kerb, or (pier) hung on the metro's column in the median; facing the
 * traffic coming.
 */
function overheadBoard(ctx, s, key) {
  const { cb, atlas, world } = ctx;
  if (!atlas.items.has(key)) return;
  const { fr, cr } = here(ctx, s);
  const item = atlas.get(key);
  const w = 4.6;
  const h = w / item.aspect;
  const face = fr.heading + Math.PI;
  const dp = -(cr.hw + KERB + 0.5);
  const px = fr.x + fr.rx * dp;
  const pz = fr.z + fr.rz * dp;
  const top = 7.2;
  const b = cb.get(px, pz, 'plain');
  b.box(px, top / 2, pz, 0.32, top, 0.32, fr.heading, C('#9aa0a6'));
  const reach = Math.min(cr.hw * 1.2, 6);
  const ax = px + fr.rx * reach / 2;
  const az = pz + fr.rz * reach / 2;
  b.box(ax, top - 0.3, az, reach, 0.22, 0.22, fr.heading, C('#9aa0a6'));
  const bx = px + fr.rx * (reach - w / 2);
  const bz = pz + fr.rz * (reach - w / 2);
  addSignQuad(cb.get(bx, bz, 'signBoard'), item, bx, top - 0.5 - h / 2, bz, w, h, face);
  world.clear.markRect(ax, az, reach + 1, 1, fr.heading, top - 1 - h, top + 0.5);
}

/** Saffron bunting strung across the CMH junction and a shrine at the median's end there. */
function junctionFestoon(ctx) {
  const { track } = ctx;
  const m = track.layout.marks;
  const sJ = track.cpS[m.cmhIn];
  for (const s of [sJ - 30, sJ - 22]) {
    const { i, fr, cr } = here(ctx, s);
    const l = cr.walkL + 0.4;
    const r = track.divided[i] ? cr.far - 0.4 : cr.walkR - 0.4;
    bunting(ctx, [fr.x + fr.rx * l, 6.4, fr.z + fr.rz * l], [fr.x + fr.rx * r, 6.4, fr.z + fr.rz * r], ['#ff8f1f', '#ff8f1f', '#ffffff', '#ffb02e'], 1.0);
  }
  // the shrine at the corner across the road, where the median ends
  const sp = spot(ctx, sJ - 18, 'R', -1.0);
  shrine(ctx, sp.x, sp.z, sp.ra, 0.8);
}

// ---------------------------------------------------------------- landmarks

function landmarks(ctx) {
  const { track } = ctx;
  for (const [s0, s1, side, w] of WALLS) wallRun(ctx, s0, s1, side, w);
  // the temple on Double Road behind its striped wall, its gopuram over the gate, its name over the way in
  {
    const sp = spot(ctx, 2755, 'L', 0.15);
    gopuram(ctx, sp, 0, 0, 3.6, 4);
    templeName(ctx, sp, 'blr_temple_mun', 3.2, FOOT + 2.85);
    claim(ctx, sp.x, sp.z, 4.4, 1.6, sp.ra);
  }
  // the temple gateway on 100 Feet Road (red and gold, figures in its tiers) and its steps
  {
    const sp = spot(ctx, 3560, 'L', 0.4);
    gopuram(ctx, sp, 0, 0, 4.2, 3, FOOT + 0.45);
    templeName(ctx, sp, 'blr_temple_vin', 3.8, FOOT + 0.45 + 2.85);
    for (let k = 0; k < 3; k++) lbox(ctx, sp, 0, FOOT + 0.075 + k * 0.15, 0.6 + (2 - k) * 0.35, 4.6, 0.15, 0.35, C('#b4aea5'));
    claim(ctx, sp.x, sp.z, 5.2, 3.0, sp.ra);
  }
  // shrines: at the 7th Main corner under the banyan, with its red and white pole and bunting along the wall
  {
    const sp = spot(ctx, 2026, 'L', -0.9);
    shrine(ctx, sp.x, sp.z, sp.ra, 0.8);
    cutPole(ctx, spot(ctx, 2029, 'L', -0.6));
    const a = spot(ctx, 2020, 'L', -0.1);
    const b = spot(ctx, 2060, 'L', -0.1);
    bunting(ctx, [a.x, FOOT + 2.7, a.z], [b.x, FOOT + 2.7, b.z], ['#ff8f1f', '#d32f2f', '#1d1d22'], 0.4);
  }
  junctionFestoon(ctx);
  // Doopanahalli Park's golden arch over its gate
  if (ctx.atlas.items.has('blr_park_arch')) {
    const sp = spot(ctx, 2371, 'L', 0.2);
    const it = ctx.atlas.get('blr_park_arch');
    for (const e of [-1.6, 1.6]) lbox(ctx, sp, e, FOOT + 1.4, 0, 0.3, 2.8, 0.3, C('#d9a441'));
    const x = sp.x + sp.n[0] * 0.2;
    const z = sp.z + sp.n[1] * 0.2;
    addSignQuad(ctx.cb.get(x, z, 'signCut'), it, x, FOOT + 3.2, z, 3.6, 3.6 / it.aspect, sp.ry, null, true);
  }
  // the busts: at a side street's corner on 100 Feet Road, and across from the temple gateway
  bust(ctx, 305, 'L');
  bust(ctx, 3562, 'R');
  // the banyan in its red brick ring (its tree: avenueTrees' specials)
  {
    const sp = spot(ctx, 364, 'L', -1.6);
    const ring = new THREE.CylinderGeometry(1.6, 1.6, 0.5, 24, 1, true);
    ctx.cb.get(sp.x, sp.z, 'plain').addGeometry(ring, new THREE.Matrix4().makeTranslation(sp.x, FOOT + 0.25, sp.z), C('#a9583c'));
    ring.dispose();
    ctx.banyan = [sp.x, sp.z];
  }
  // the timber road-name arches at the junctions
  nameArch(ctx, 205, 'L', 'blr_arch_7th');
  nameArch(ctx, 583, 'L', 'blr_arch_10th');
  nameArch(ctx, 3200, 'L', 'blr_arch_hft');
  nameArch(ctx, 3756, 'L', 'blr_arch_13th');
  nameArch(ctx, 3930, 'L', 'blr_arch_12th');
  // Double Road's own name boards
  board(ctx, 2016, 'L', 'blr_name_pyr', 2.6);
  board(ctx, 2600, 'L', 'blr_rd_pyr', 2.2);
  // kiosks and stalls
  kiosk(ctx, 3936, 'L', 'hex');
  flagPole(ctx, 3944, 'L');
  kiosk(ctx, 3040, 'L', 'tea');
  kiosk(ctx, 3160, 'L', 'toilet');
  kiosk(ctx, 1980, 'L', 'cabinets');
  kiosk(ctx, 3096, 'L', 'stalls');
  kiosk(ctx, 776, 'R', 'stalls');
  kiosk(ctx, 2612, 'L', 'coconut');
  kiosk(ctx, 2652, 'L', 'tea');
  chariot(ctx, 1895, 'L');
  banners(ctx, 1820, 1860, 'L');
  scaffold(ctx, 3982, 4000, 'L', 12);
  // the school-zone signs
  for (const s of [1302, 1444, 1697]) schoolSign(ctx, s, 'L');
  schoolSign(ctx, 3862, 'R');
  // the green boards over the junctions
  overheadBoard(ctx, track.cpS[track.layout.marks.cmhIn] - 48, 'blr_dir_cmh');
  overheadBoard(ctx, track.cpS[track.layout.marks.cmhDouble] - 30, 'blr_dir_double');
  overheadBoard(ctx, 1986, 'blr_dir_7th');
}

/** A red and white banded pole (a shrine's). */
function cutPole(ctx, sp) {
  for (let k = 0; k < 8; k++) ctx.cb.get(sp.x, sp.z, 'plain').box(sp.x, FOOT + 0.25 + k * 0.5, sp.z, 0.1, 0.5, 0.1, sp.fr.heading, k % 2 ? C('#d32f2f') : C('#f4f1ea'));
}

/** A board on two posts at the footpath's back, facing the traffic coming. */
function board(ctx, s, side, key, w0) {
  const { cb, atlas, track } = ctx;
  if (!atlas.items.has(key)) return;
  // (as wide as the footpath lets it be, in its middle)
  const { i, cr } = here(ctx, s);
  const walk = Math.abs(backOf(track, i, cr, side) - kerbOf(track, i, cr, side));
  const w = Math.min(w0, walk - 0.4);
  if (w < 1.2) return;
  const sp = spot(ctx, s, side, -walk / 2);
  const it = atlas.get(key);
  const h = w / it.aspect;
  for (const e of [-w / 2 + 0.1, w / 2 - 0.1]) {
    const x = sp.x + sp.n[0] * e;
    const z = sp.z + sp.n[1] * e;
    cb.get(x, z, 'plain').box(x, FOOT + 1.3, z, 0.06, 2.6, 0.06, sp.fr.heading, C('#3d4148'));
  }
  addSignQuad(cb.get(sp.x, sp.z, 'signBoard'), it, sp.x, FOOT + 2.2, sp.z, w, h, sp.fr.heading + Math.PI);
  claim(ctx, sp.x, sp.z, w + 0.3, 0.4, sp.fr.heading, 3);
}

// ---------------------------------------------------------------- buildings

/**
 * The buildings the captures single out, by stretch and side: how each
 * looks (kind), its floors, its colour, what it says on it (an invented
 * name's board, atlas key), and what's on its front. world/bengaluru.js
 * builds every building from its real outline; one whose middle falls in a
 * stretch here (and fronts the lap) is built this way.
 */
export const FACADES = [
  [0, 35, 'L', { kind: 'darkGlass', floors: 5, steps: true }],
  [54, 78, 'L', { kind: 'arches', floors: 3, color: '#efe2c4' }],
  [78, 100, 'L', { kind: 'glass', floors: 4, color: '#2f5f9e' }],
  [78, 96, 'R', { kind: 'church', floors: 3 }],
  [104, 130, 'R', { kind: 'plaster', floors: 3, color: '#e8e4f0', band: '#4a3a8f' }],
  [146, 168, 'R', { kind: 'arches', floors: 3, color: '#f6f3ec' }],
  [168, 190, 'R', { kind: 'darkGlass', floors: 3 }],
  [190, 211, 'L', { kind: 'bungalow' }],
  [220, 300, 'L', { kind: 'plaster', floors: 4, color: '#b9875a', band: '#8a6440' }],
  [220, 300, 'R', { kind: 'plaster', floors: 4, color: '#f4f2ec' }],
  [324, 360, 'R', { kind: 'plaster', floors: 3, color: '#cfb48c', band: '#6b4a2a' }],
  [640, 668, 'R', { kind: 'lattice', floors: 3, sign: 'blr_hopscotch' }],
  [668, 700, 'R', { kind: 'plaster', floors: 5, color: '#f4f2ec', sign: 'blr_eye' }],
  [696, 712, 'L', { kind: 'arches', floors: 2, color: '#e9d8b6' }],
  [736, 750, 'R', { kind: 'tile', floors: 2, color: '#2e7d4f', sign: 'blr_bakery' }],
  [790, 812, 'L', { kind: 'plaster', floors: 4, color: '#e8531c', band: '#ffffff', sign: 'blr_megastore' }],
  [890, 905, 'L', { kind: 'plaster', floors: 2, color: '#efe9dc', sign: 'blr_traffic' }],
  [1076, 1086, 'L', { kind: 'glass', floors: 3, color: '#6f8f86', sign: 'blr_kfc' }],
  [1086, 1096, 'L', { kind: 'plaster', floors: 3, color: '#f2e6c8', sign: 'blr_burger' }],
  [1262, 1300, 'L', { kind: 'glass', floors: 4, color: '#2f6db5' }],
  [1455, 1515, 'L', { kind: 'plaster', floors: 5, color: '#f6f4ee', sign: 'blr_school2' }],
  [1530, 1670, 'L', { kind: 'plaster', floors: 3, color: '#b65a3c', band: '#5a3418' }],
  [2135, 2150, 'L', { kind: 'arches', floors: 2, color: '#efe2c4' }],
  [2195, 2220, 'L', { kind: 'glass', floors: 6, color: '#4f9a8f' }],
  [2268, 2300, 'L', { kind: 'bungalow' }],
  [2300, 2322, 'L', { kind: 'colonial' }],
  [2376, 2394, 'R', { kind: 'plaster', floors: 3, color: '#2f9a94', band: '#f07a6a' }],
  [2430, 2475, 'L', { kind: 'darkGlass', floors: 6 }],
  [2475, 2530, 'L', { kind: 'plaster', floors: 3, color: '#f07a6a', mural: 'blr_mural_tiger' }],
  [2520, 2580, 'R', { kind: 'glass', floors: 4, color: '#3f8f9a' }],
  [2560, 2600, 'L', { kind: 'plaster', floors: 4, color: '#f6f4ee', band: '#1d1d22' }],
  [2619, 2640, 'L', { kind: 'brick', floors: 4 }],
  [2736, 2746, 'L', { kind: 'plaster', floors: 8, color: '#f4f2ec', band: '#8fb3c4' }],
  [2965, 2995, 'L', { kind: 'bungalow' }],
  [3150, 3185, 'L', { kind: 'glass', floors: 5, color: '#8ea9b8' }],
  [3205, 3225, 'L', { kind: 'darkGlass', floors: 4, terraces: true }],
  [3405, 3430, 'L', { kind: 'colonial' }],
  [3600, 3690, 'R', { kind: 'jaali', floors: 4, sign: 'blr_school1' }],
  [3732, 3746, 'R', { kind: 'gothic' }],
  [3820, 3830, 'R', { kind: 'brick', floors: 3 }],
  [3849, 3911, 'L', { kind: 'zigzag', floors: 3 }],
  [3870, 3890, 'R', { kind: 'glass', floors: 5, color: '#2f5f9e', sign: 'blr_knockout', roofSign: true }],
  [3905, 3925, 'R', { kind: 'bungalow' }],
];

/** The facade the captures give a building at the review's s on a side, or null. */
export function facadeAt(s, side) {
  for (const [a, b, sd, f] of FACADES) if (sd === side && s >= a && s < b) return f;
  return null;
}

/** Everything along the street (called before the buildings: they keep off it). */
export function streetDetail(ctx) {
  const c = { ...ctx, track: reviewTrack(ctx.track) };
  medians(c);
  landmarks(c);
  // (the banyan's ring: where it was put, for the trees)
  ctx.banyan = c.banyan;
}

/** What goes down once the shops and trees are placed: the bollards and the paint. */
export function streetFinish(ctx) {
  const c = { ...ctx, track: reviewTrack(ctx.track) };
  bollards(c);
  roadPaint(c);
}
