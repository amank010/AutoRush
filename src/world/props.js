import { isThailand } from '../track/cities.js';
import * as THREE from 'three';
import { ON_TOP } from './materials.js';
import { bar } from './bangkokKit.js';
import { ChunkedBuilder, GeoBuilder } from '../core/GeoBuilder.js';
import { mulberry32 } from './textures.js';
import { addSignQuad, addCurvedSign } from './signs.js';
import { CROSS, RAMP_SOLID_BELOW } from '../track/roadMesh.js';
import { LightPools } from './lightPools.js';
import { modelMaterial } from './hqAssets.js';
import { planned } from './cityPlan.js';

const C = (h) => new THREE.Color(h);
const METAL = C('#4a4a58');
const GALV = C('#8f9598'); // (Bangkok's street lamps: hot-dipped, dull)
const CONCRETE = C('#cdbfb2');
const WHITE = C('#ffffff');
const IRON = C('#1e2024'); // Delhi's heritage lamp posts: black cast iron, gilt collars
const GILT = C('#b8913a');
// Kolkata's trident lamps: white posts, the city's blue in bands, a blue-and-white chain of lights
const TRI_WHITE = C('#eef0f0');
const TRI_BLUE = C('#2c63c4');
const TRI_CHAIN_B = C('#5aa2ff');
const CURB_TOP = 0.22;
/** Metres from the road's middle to the start gantry's two posts (each 1 m square, on a foot of 1.6). */
function gantryPosts(track) {
  const i0 = track.indexAt(1.5);
  // (a mountain road: over both ways of the race, its posts on the ground
  // either side of the whole road, at the road's own height)
  if (track.layout.road === 'mountain') return [-(CROSS.HW + 1.6), (track.twin?.[i0] ? track.twinD[i0] : 0) + CROSS.HW + 1.6];
  return [
    // (layout.startGantry.kerb: the left post at the kerb, so many metres in from it, not out
    // by the fronts: Braga's shop awnings and boards ran through it, the user said, 2026-12-04)
    track.warpD(i0, track.layout.startGantry?.kerb != null ? -(CROSS.HW + CROSS.CURB + track.layout.startGantry.kerb) : -(CROSS.walkEnd - 1.2)),
    track.twin?.[i0] ? track.twinD[i0] / 2 : track.warpD(i0, CROSS.medianCentre),
  ];
}
/** Where they stand: [{ x, z }, { x, z }] (a city's awnings and boards keep clear of them: bangkok.js). */
export function gantryLegs(track) {
  const f = track.frameAt(1.5, {});
  return gantryPosts(track).map((d) => ({ x: f.x + f.rx * d, z: f.z + f.rz * d }));
}

/** A street lamp as a breakable (Solids.begin): steel, it takes a real hit to fold one. */
// the banners on Marine Drive's lamp posts (signs.js registerMumbaiSigns)
const MARINE_BANNERS = ['mb_ban_0', 'mb_ban_1', 'mb_ban_2', 'mb_ban_3'];
const LED_BODY = C('#5d6367');
const UP = new THREE.Vector3(0, 1, 0);
let MAST_GEO = null;
const MAST_M = new THREE.Matrix4(), MAST_P = new THREE.Vector3(), MAST_Q = new THREE.Quaternion(), MAST_S = new THREE.Vector3();
const LAMP_SPEC = (x, y, z, ry) => ({ kind: 'lamp', mat: 'pole', strength: 6.5, mass: 0.3, x, y, z, ry, lamp: true, colors: [METAL, C('#9a9a9a')] });

/** Soft additive point sprites for every light source (one draw call). */
export function makeGlowPoints(positions, colors, size, texture) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const m = new THREE.PointsMaterial({
    size,
    map: texture,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
    fog: true,
  });
  const p = new THREE.Points(g, m);
  p.frustumCulled = false;
  return p;
}

/**
 * The same lamps seen from far off, across a bay: a few pixels each whatever
 * the distance, past the fog, fading in from 250 m (nearer, the ordinary
 * glows have them). By night Marine Drive's whole curve reads as a string of
 * lights, the Queen's Necklace. The preset sets their strength (World).
 */
function farGlowPoints(positions, color, texture) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const m = new THREE.PointsMaterial({ size: 7, map: texture, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: false, fog: false });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vFar;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvFar = smoothstep(250.0, 650.0, -mvPosition.z);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vFar;')
      .replace('#include <alphatest_fragment>', '#include <alphatest_fragment>\ndiffuseColor.a *= vFar;');
  };
  m.customProgramCacheKey = () => 'farGlow';
  const p = new THREE.Points(g, m);
  p.frustumCulled = false;
  p.name = 'necklace';
  return p;
}

/**
 * Phase 1 (before buildings): structures that must reserve space —
 * flyover piers and roadside hoardings.
 */
/** Street lamps' heads (x, y, z in turn) closer together than `near` metres as one, at their middle. */
export function mergeLamps(pos, near = 3.2) {
  const out = [];
  const count = [];
  for (let i = 0; i < pos.length; i += 3) {
    let k = -1;
    // (one post's heads are built one after another: only the last few can be its)
    for (let j = out.length - 3; j >= Math.max(0, out.length - 9); j -= 3) {
      if (Math.hypot(out[j] - pos[i], out[j + 2] - pos[i + 2]) < near && Math.abs(out[j + 1] - pos[i + 1]) < near) {
        k = j;
        break;
      }
    }
    if (k < 0) {
      out.push(pos[i], pos[i + 1], pos[i + 2]);
      count.push(1);
      continue;
    }
    const n = ++count[k / 3];
    for (let c = 0; c < 3; c++) out[k + c] += (pos[i + c] - out[k + c]) / n;
  }
  return new Float32Array(out);
}

export function buildPropsPhase1(world) {
  const { track, occ, atlas } = world;
  const cb = new ChunkedBuilder(200);
  const fr = {};

  // ---- flyover piers (hammerhead) under the bridge section
  const cap = (() => {
    const shape = new THREE.Shape();
    shape.moveTo(-1.6, 0);
    shape.lineTo(1.6, 0);
    shape.lineTo(6.8, 1.5);
    shape.lineTo(-6.8, 1.5);
    shape.closePath();
    const g = new THREE.ExtrudeGeometry(shape, { depth: 2.4, bevelEnabled: false });
    g.translate(0, 0, -1.2);
    return g;
  })();
  const colGeo = new THREE.CylinderGeometry(1.1, 1.2, 1, 16);
  let last = -1e9;
  for (let s = 0; s < track.length; s += 2) {
    const i = track.indexAt(s);
    if (!track.elevated[i] || track.y[i] < RAMP_SOLID_BELOW + 0.3) continue;
    if (s - last < 24) continue;
    track.frameAt(s, fr);
    // don't stand a pier on the road below (ignore the flyover itself)
    let blocked = false;
    for (let k = 0; k < track.N; k++) {
      if (Math.abs(track.deltaS(s, k * track.ds)) < 60) continue;
      const dx = fr.x - track.x[k];
      const dz = fr.z - track.z[k];
      if (dx * dx + dz * dz > 45 * 45) continue;
      const t = dx * track.tx[k] + dz * track.tz[k];
      if (Math.abs(t) > 1.6) continue;
      const d = dx * -track.tz[k] + dz * track.tx[k];
      const hw = CROSS.HW + CROSS.CURB + 1.4;
      if (Math.abs(d) < hw || (track.divided[k] && d > CROSS.oppStart - 1.4 && d < CROSS.oppEnd + 1.4)) blocked = true;
    }
    if (!blocked && world.noPier?.(fr.x, fr.z)) blocked = true;
    // (a road hanging in the air, the Collision's: rock under it, no piers: world/riftWorld.js)
    if (track.layout.env?.floating) blocked = true;
    if (blocked) continue;
    last = s;
    const deckBottom = track.y[i] - 1.4;
    const colH = deckBottom - 1.5;
    const m = new THREE.Matrix4().compose(new THREE.Vector3(fr.x, colH / 2, fr.z), new THREE.Quaternion(), new THREE.Vector3(1, colH, 1));
    cb.get(fr.x, fr.z, 'plain').addGeometry(colGeo, m, CONCRETE);
    const mc = new THREE.Matrix4().compose(new THREE.Vector3(fr.x, colH, fr.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), fr.heading), new THREE.Vector3(1, 1, 1));
    cb.get(fr.x, fr.z, 'plain').addGeometry(cap, mc, CONCRETE);
  }
  const decor = track.layout.decor || {};
  // flyover names lettered on the bridge fascia (both faces), following the
  // deck edge round curves and up ramps
  for (const b of decor.flyoverBanners || []) {
    const sB = b.between ? track.cpS[b.between[0]] + (track.cpS[b.between[1]] - track.cpS[b.between[0]]) * 0.5 : track.cpS[b.at[0]] + b.at[1];
    const item = atlas.get(b.key);
    const W = 15;
    for (const side of [-1, 1]) {
      const d = side * (CROSS.parapetOuter + 0.08);
      // dense samples of the fascia line, then W metres of it centred on sB
      const line = [];
      const f2 = {};
      for (let t = -W; t <= W; t += 0.5) {
        track.frameAt(sB + t, f2);
        line.push({ x: f2.x + f2.rx * d, y: f2.y - 0.2, z: f2.z + f2.rz * d, t });
      }
      const cum = [0];
      for (let k = 1; k < line.length; k++) cum.push(cum[k - 1] + Math.hypot(line[k].x - line[k - 1].x, line[k].z - line[k - 1].z));
      const mid = cum[line.findIndex((p) => p.t === 0)];
      const pts = line.filter((p, k) => Math.abs(cum[k] - mid) <= W / 2 && (k % 2 === 0 || Math.abs(cum[k] - mid) > W / 2 - 0.5));
      // text reads left to right: along the road on the right-hand face
      if (side < 0) pts.reverse();
      const [cx, , cz] = [pts[pts.length >> 1].x, 0, pts[pts.length >> 1].z];
      addCurvedSign(cb.get(cx, cz, 'signNeon'), item, pts, W / item.aspect);
    }
  }

  // ---- unipole hoardings (reserve space before buildings)
  for (const h of decor.hoardings || []) {
    const s = track.cpS[h.cp] + h.off;
    const i = track.indexAt(s);
    track.frameAt(s, fr);
    const base = h.side > 0 && track.divided[i] ? CROSS.farWalkEnd : CROSS.walkEnd;
    const d = h.side * (Math.max(base, track.elevated[i] ? 12 : 0) + (h.out ?? 5));
    const x = fr.x + fr.rx * d;
    const z = fr.z + fr.rz * d;
    if (!occ.rectFree(x, z, 14, 4, fr.heading, 0)) continue;
    // face oncoming traffic, angled toward the road
    const ry = fr.heading + Math.PI - h.side * 0.45;
    const poleH = track.y[i] + 11;
    cb.get(x, z, 'plain').box(x, poleH / 2, z, 0.9, poleH, 0.9, ry, C('#5a5a66'));
    cb.get(x, z, 'plain').box(x, poleH + 3.2, z, 13.4, 7.0, 0.5, ry, C('#2a2433'));
    const item = atlas.get(h.key);
    const ox = x + Math.sin(ry) * 0.3;
    const oz = z + Math.cos(ry) * 0.3;
    addSignQuad(cb.get(ox, oz, 'signBoard'), item, ox, poleH + 3.2, oz, 12.8, 6.4, ry);
    // spot lights under the board, held out before it on arms (run into its
    // lower edge, the strip and the board flickered from down the road)
    const lx = x + Math.sin(ry) * 0.85;
    const lz = z + Math.cos(ry) * 0.85;
    cb.get(ox, oz, 'emissive').box(lx, poleH - 0.55, lz, 11, 0.15, 0.3, ry, C('#fff2d0').multiplyScalar(2));
    for (const u of [-4.6, 0, 4.6]) cb.get(x, z, 'plain').box(x + Math.sin(ry) * 0.42 + Math.cos(ry) * u, poleH - 0.47, z + Math.cos(ry) * 0.42 - Math.sin(ry) * u, 0.1, 0.1, 0.9, ry, C('#5a5a66'));
    occ.markRect(x, z, 16, 6, fr.heading, 3);
  }

  // ---- an underpass's wall tops and the board over its way in
  // (layout.underpasses[].tops / .sign). Sikanderpur's (the drive, 3:06-3:18):
  // a steel pipe railing on the outer wall's coping, a clipped hedge with
  // bougainvillea along the median's, the blue direction board on the fascia
  for (const u of track.underpasses || []) {
    const T = track.halfWidth + 0.45; // (the middle of the walls' tops)
    const PARA = 1.0; // (their height over the ground, roadMesh.js)
    const STEEL = C('#9aa3ad');
    for (let s = u.s0, n = 0; u.tops && s < u.s1; s += 2, n++) {
      const i = track.indexAt(s);
      if (!track.sunk[i] || track.roofed[i]) continue;
      track.frameAt(s, fr);
      const ry = Math.atan2(fr.tx, fr.tz);
      for (const [side, kind] of [[-1, u.tops.left], [1, u.tops.right]]) {
        const x = fr.x + fr.rx * side * T;
        const z = fr.z + fr.rz * side * T;
        const B = cb.get(x, z, 'plain');
        if (kind === 'railing') {
          B.box(x, PARA + 0.55, z, 0.06, 1.1, 0.06, ry, STEEL);
          for (const y of [PARA + 0.45, PARA + 1.05]) B.box(x, y, z, 0.07, 0.07, 2.02, ry, STEEL, { faces: '+x-x+y-y' });
        } else if (kind === 'hedge' && !track.layout.gurugram) { // (Gurugram's own: gurugramStreet.js)
          B.box(x, PARA + 0.45, z, 0.7, 0.9, 2.04, ry, n % 3 ? C('#4f8a3c') : C('#5f9a46'), { faces: '+x-x+y' });
          if (n % 5 === 1) B.box(x, PARA + 0.95, z, 0.8, 0.35, 1.2, ry, C('#c2307a'), { faces: '+x-x+y+z-z' });
        }
      }
    }
    const item = u.sign && atlas.get(u.sign);
    if (item) {
      // on the fascia over the way in, read by the race coming down the ramp
      track.frameAt(u.r0 - 1.2, fr);
      const d = -track.halfWidth * 0.3;
      const x = fr.x + fr.rx * d;
      const z = fr.z + fr.rz * d;
      const w = 3.8;
      addSignQuad(cb.get(x, z, 'signBoard'), item, x, 0.05, z, w, w / item.aspect, fr.heading + Math.PI);
    }
  }

  const group = new THREE.Group();
  group.name = 'props1';
  cb.build(group, { plain: world.mats.plain, signBoard: world.signMats.board, signNeon: world.signMats.neon, emissive: world.mats.emissiveVC }, new Set(['plain']));
  return group;
}

/**
 * Phase 2 (after buildings): lamps, chevrons, gantries, road signs,
 * bazaar wires and fairy lights, and all the light glows.
 */
export function buildPropsPhase2(world) {
  const { track, occ, atlas, mats } = world;
  const cb = new ChunkedBuilder(200);
  const rnd = mulberry32(555);
  const fr = {};
  const glowPos = [];
  const glowCol = [];
  // (in chunks, so the pools off the screen aren't drawn: Marine Drive's lap
  // has a pair under every one of its median's lamps; a knocked-down lamp's
  // pool just goes out, its builder's key 'pool': see Wreckage)
  const pools = new ChunkedBuilder(240);
  const lampCol = C(track.layout.gurugram ? '#f1f4dc' : '#ffd28a'); // (its highways' are white LEDs)
  const solids = world.solids;
  const addGlow = (x, y, z, c = lampCol) => {
    solids?.glow(glowPos.length / 3); // (a lamp being recorded goes dark with it)
    glowPos.push(x, y, z);
    glowCol.push(c.r, c.g, c.b);
  };
  /**
   * A prop an auto can knock down: build() adds its geometry (see
   * Solids.begin). spec: what it is (kind, mat, strength, mass, colors),
   * foot at (x, y, z), turned ry.
   */
  const breakable = (spec, build) => {
    solids?.begin(spec);
    try {
      return build();
    } finally {
      solids?.end();
    }
  };
  // a flat board on posts (quads aren't solid by themselves): its footprint
  const board = (x, z, w, ry, y0, y1, mat = 'sheet') => solids?.offer(x, z, w / 2, 0.06, ry, y0, y1, false, mat);
  // pools of lamplight laid on whatever is under each lamp
  const lightPools = new LightPools(pools);
  // (a big pool: a street light throws its light most of the way across the road)
  // (Bangkok's footpaths are paved on out to the fronts: world.pavedY)
  const addPool = (x, z, hint) => lightPools.onTrack(track, x, z, hint, 9, world.highwayY || world.pavedY);
  const metroCfg = track.layout.metro;
  const metroS0 = metroCfg ? track.cpS[metroCfg.from[0]] + metroCfg.from[1] - 8 : 0;
  const metroS1 = metroCfg ? track.cpS[metroCfg.to[0]] + metroCfg.to[1] + 8 : 0;

  // ------------------------------------------------------- street lamps
  let lampHint = 0; // track sample the current lamp belongs to (for its pool)
  const clear = world.clear;
  // (Bandung's, env.lamps 'bandung': black iron posts with a lantern, Braga's and the
  // back streets'; along Asia-Afrika the white globe lamps on cast-iron columns, both sides)
  const bdg = world.env?.lamps === 'bandung';
  let globe = false;
  let heritage = world.env?.lamps === 'heritage' || bdg;
  // (Kolkata's, env.lamps 'trident': the city's trident lamps, a white post with three lanterns
  // on a crossbar, blue bands and a blue-and-white light chain coiled up it; both footpaths)
  const trident = world.env?.lamps === 'trident';
  // (Bangkok's, env.lamps 'bangkok': a slim galvanised pole at the kerb, its arm curving up and out
  // over the lanes to one flat lamp head; both footpaths, staggered)
  const bkk = world.env?.lamps === 'bangkok';
  // (Gurugram's, env.lamps 'gurugram': tall galvanised masts, eight-sided and tapering, a slender arm
  // rising from the top to one flat LED head; two arms on the medians' masts)
  const ggn = world.env?.lamps === 'gurugram';
  // (or in the zones the layout names: Mumbai's Fort has the black posts, the rest of the lap ordinary poles)
  const heritageZones = new Set(world.env?.heritageZones || []);
  // (Bandung's high-quality build: the real Victorian post lamp, world.hq, in place of the iron
  // posts on Braga and the back streets; one draw for all of them, built at the end)
  const modelLamps = [];
  const LAMP_SCALE = 1.2;
  // (every other heritage post in the high-quality build: the same model, knocked down as the drawn
  // posts are: heritageBody)
  const lampParts = world.hq ? lampModelParts(world.hq) : null;
  const lamp = (px, pz, baseY, armDir, armLen, h, ry, knock = true) => {
    const ax = px + armDir[0] * armLen * 0.5;
    const az = pz + armDir[1] * armLen * 0.5;
    const hx = px + armDir[0] * armLen;
    const hz = pz + armDir[1] * armLen;
    // nothing may poke up through a flyover, viaduct or canopy overhead
    if (clear.blocked(px, pz, baseY, baseY + h, 0.3) || clear.blocked(ax, az, baseY + h - 0.3, baseY + h, 0) || clear.blocked(hx, hz, baseY + h - 0.5, baseY + h, 0.4)) return false;
    if (bdg && world.hq && baseY < 0.5 && !globe) {
      // (cast iron, too heavy to knock down: a solid post; its lantern's glow and pool of light)
      modelLamps.push([px, baseY, pz, ry]);
      solids?.offer(px, pz, 0.16, 0.16, 0, baseY, baseY + 3.9 * LAMP_SCALE, true, 'metal');
      solids?.pole(px, pz, 0.25);
      addGlow(px, baseY + 3.5 * LAMP_SCALE, pz);
      addPool(px, pz, lampHint);
      return true;
    }
    if (trident && baseY < 0.5) {
      if (knock) return breakable({ ...LAMP_SPEC(px, baseY, pz, Math.atan2(armDir[0], armDir[1])), strength: 6.5, colors: [TRI_WHITE, TRI_BLUE] }, () => tridentBody(px, pz, baseY, armDir));
      return tridentBody(px, pz, baseY, armDir);
    }
    if (heritage && baseY < 0.5 && globe) {
      if (knock) breakable({ ...LAMP_SPEC(px, baseY, pz, Math.atan2(armDir[0], armDir[1])), strength: 7, colors: [IRON, GILT] }, () => globeBody(px, pz, baseY, ry));
      else globeBody(px, pz, baseY, ry);
      return true;
    }
    if (heritage && baseY < 0.5) {
      if (knock) heritageLamp(px, pz, baseY, armDir, ry);
      else heritageBody(px, pz, baseY, armDir, ry);
      return true;
    }
    const armRy = Math.atan2(armDir[0], armDir[1]);
    if (bkk && baseY < 0.5) {
      if (knock) return breakable(LAMP_SPEC(px, baseY, pz, armRy), () => curvedBody(px, pz, baseY, armDir, armLen, h, ry, armRy));
      return curvedBody(px, pz, baseY, armDir, armLen, h, ry, armRy);
    }
    if (ggn) {
      if (knock) return breakable(LAMP_SPEC(px, baseY, pz, armRy), () => mastBody(px, pz, baseY, [armDir], armLen, h, ry));
      return mastBody(px, pz, baseY, [armDir], armLen, h, ry);
    }
    if (knock) return breakable(LAMP_SPEC(px, baseY, pz, armRy), () => lampBody(px, pz, baseY, armDir, armLen, h, ry, armRy));
    return lampBody(px, pz, baseY, armDir, armLen, h, ry, armRy);
  };
  const lampBody = (px, pz, baseY, armDir, armLen, h, ry, armRy) => {
    const ax = px + armDir[0] * armLen * 0.5;
    const az = pz + armDir[1] * armLen * 0.5;
    cb.get(px, pz, 'plain').box(px, baseY + h / 2, pz, 0.26, h, 0.26, ry, METAL);
    cb.get(ax, az, 'plain').box(ax, baseY + h - 0.1, az, 0.14, 0.14, armLen, armRy, METAL);
    const lx = px + armDir[0] * armLen;
    const lz = pz + armDir[1] * armLen;
    cb.get(lx, lz, 'lamp').box(lx, baseY + h - 0.3, lz, 0.45, 0.16, 0.9, armRy, WHITE);
    addGlow(lx, baseY + h - 0.45, lz);
    addPool(lx, lz, lampHint);
    return true;
  };
  /** Gurugram's: the mast on its flange, a door low in it, a collar at the top; the arms (dirs: one, or a median's two), each climbing a little to its flat head. */
  function mastBody(px, pz, baseY, dirs, armLen, h, ry, pool = addPool) {
    const b = cb.get(px, pz, 'plain');
    b.box(px, baseY + 0.025, pz, 0.46, 0.05, 0.46, ry, GALV);
    const H = h - 0.55;
    MAST_M.compose(MAST_P.set(px, baseY + H / 2, pz), MAST_Q.setFromAxisAngle(UP, ry), MAST_S.set(1, H, 1));
    b.addGeometry((MAST_GEO ||= new THREE.CylinderGeometry(0.075, 0.13, 1, 8, 1, true)), MAST_M, GALV);
    b.box(px, baseY + H + 0.02, pz, 0.2, 0.18, 0.2, ry, GALV);
    for (const dir of dirs) {
      const q = (d, y) => [px + dir[0] * d, baseY + y, pz + dir[1] * d];
      const A = q(0.04, H), B = q(armLen * 0.42, H + 0.36), D = q(armLen + 0.1, H + 0.5), aRy = Math.atan2(dir[0], dir[1]);
      bar(cb, ...A, ...B, 0.075, 0.075, GALV);
      bar(cb, ...B, ...D, 0.06, 0.06, GALV);
      const lx = px + dir[0] * (armLen + 0.34), lz = pz + dir[1] * (armLen + 0.34), y = baseY + H + 0.5;
      cb.get(lx, lz, 'plain').box(lx, y + 0.02, lz, 0.3, 0.09, 0.66, aRy, LED_BODY);
      cb.get(lx, lz, 'lamp').box(lx, y - 0.04, lz, 0.22, 0.04, 0.48, aRy, WHITE);
      addGlow(lx, y - 0.16, lz);
      pool(lx, lz, lampHint);
    }
    return true;
  }
  /** Bangkok's street lamp: an eight-sided pole on its bolted base, tapering, the arm curving over in four lengths, the lamp's flat head. */
  function curvedBody(px, pz, baseY, dir, armLen, h, ry, armRy) {
    const METAL = GALV;
    const b = cb.get(px, pz, 'plain');
    b.box(px, baseY + 0.03, pz, 0.44, 0.06, 0.44, ry, METAL);
    b.box(px, baseY + 0.36, pz, 0.26, 0.6, 0.26, ry, METAL);
    const H = h - 1.15;
    b.box(px, baseY + H * 0.28, pz, 0.2, H * 0.56, 0.2, ry, METAL);
    b.box(px, baseY + H * 0.28, pz, 0.2, H * 0.56, 0.2, ry + Math.PI / 4, METAL);
    b.box(px, baseY + H * 0.78, pz, 0.15, H * 0.46, 0.15, ry, METAL);
    // (the arm: up and over, each length flatter than the last)
    const pts = [];
    for (let k = 0; k <= 5; k++) {
      const a = (k / 5) * Math.PI * 0.5;
      pts.push([armLen * (1 - Math.cos(a)) * 0.62 + (k === 5 ? armLen * 0.38 : (k / 5) * armLen * 0.2), H + 1.1 * Math.sin(a)]);
    }
    for (let k = 0; k < 5; k++) {
      const [d0, y0] = pts[k], [d1, y1] = pts[k + 1];
      bar(cb, px + dir[0] * d0, baseY + y0, pz + dir[1] * d0, px + dir[0] * d1, baseY + y1, pz + dir[1] * d1, 0.1, 0.1, METAL);
    }
    const lx = px + dir[0] * (armLen + 0.2), lz = pz + dir[1] * (armLen + 0.2), y = baseY + H + 1.08;
    cb.get(lx, lz, 'plain').box(lx, y + 0.05, lz, 0.3, 0.1, 0.78, armRy, METAL);
    cb.get(lx, lz, 'lamp').box(lx, y - 0.02, lz, 0.22, 0.05, 0.6, armRy, WHITE);
    addGlow(lx, y - 0.14, lz);
    addPool(lx, lz, lampHint);
    return true;
  }
  /**
   * Kolkata's trident lamp (the city has put them up on every main street since 2011): a
   * white post on a plinth, banded blue, a crossbar near the top and three lanterns on it,
   * the middle one higher, the outer two on uprights curling out like a trident's tines; a
   * blue-and-white chain of little lights coiled round the post. 5.6 m to the middle lantern.
   */
  function tridentBody(px, pz, baseY, dir) {
    const b = cb.get(px, pz, 'plain');
    const ry = Math.atan2(dir[0], dir[1]); // (local z out over the road, local x along it)
    const along = [Math.cos(ry), -Math.sin(ry)];
    const H = 4.9;
    b.box(px, baseY + 0.32, pz, 0.42, 0.64, 0.42, ry, TRI_WHITE);
    b.box(px, baseY + 0.66, pz, 0.3, 0.06, 0.3, ry, TRI_BLUE);
    b.box(px, baseY + 0.66 + (H - 0.66) / 2, pz, 0.15, H - 0.66, 0.15, ry + Math.PI / 4, TRI_WHITE);
    for (const y of [1.5, 2.7, 3.9]) b.box(px, baseY + y, pz, 0.2, 0.09, 0.2, ry + Math.PI / 4, TRI_BLUE);
    // the chain coiled up the post: little lit beads every 0.25 m round a helix
    for (let k = 0; k < 14; k++) {
      const y = 1.0 + k * 0.25, a = k * 1.25;
      const bx = px + Math.cos(a) * 0.11, bz = pz + Math.sin(a) * 0.11;
      cb.get(px, pz, 'lamp').box(bx, baseY + y, bz, 0.05, 0.05, 0.05, 0, k % 2 ? TRI_CHAIN_B : WHITE);
    }
    // the crossbar, the three lanterns' uprights (the outer two splayed: the tines)
    b.box(px, baseY + H, pz, 1.34, 0.08, 0.08, ry, TRI_WHITE);
    b.box(px, baseY + H + 0.45, pz, 0.08, 0.9, 0.08, ry, TRI_WHITE);
    for (const sgn of [-1, 1]) {
      const ox = px + along[0] * sgn * 0.62, oz = pz + along[1] * sgn * 0.62;
      b.box(ox, baseY + H + 0.22, oz, 0.07, 0.46, 0.07, ry, TRI_WHITE);
      b.box(px + along[0] * sgn * 0.5, baseY + H - 0.18, pz + along[1] * sgn * 0.5, 0.05, 0.36, 0.05, ry - sgn * 0.5, TRI_WHITE);
    }
    const heads = [[0, H + 1.08], [-0.62, H + 0.62], [0.62, H + 0.62]];
    for (const [u, y] of heads) {
      const hx = px + along[0] * u, hz = pz + along[1] * u;
      cb.get(hx, hz, 'lamp').box(hx, baseY + y, hz, 0.24, 0.34, 0.24, ry + Math.PI / 4, WHITE);
      b.box(hx, baseY + y + 0.22, hz, 0.32, 0.08, 0.32, ry + Math.PI / 4, TRI_WHITE);
      b.box(hx, baseY + y + 0.34, hz, 0.05, 0.18, 0.05, ry, TRI_BLUE); // (the finial: a tine's point)
      b.box(hx, baseY + y - 0.21, hz, 0.18, 0.06, 0.18, ry + Math.PI / 4, TRI_WHITE);
      addGlow(hx, baseY + y, hz);
    }
    addPool(px, pz, lampHint);
    return true;
  }
  /**
   * Lutyens' Delhi post: a fluted iron base, a slim shaft with gilt collars,
   * a scroll bracket and a glass lantern under a black cap (lower than a
   * highway lamp, and closer together in reality: a warm pool every post).
   */
  function heritageLamp(px, pz, baseY, dir, ry) {
    return breakable({ ...LAMP_SPEC(px, baseY, pz, Math.atan2(dir[0], dir[1])), strength: 7, colors: [IRON, GILT] }, () => heritageBody(px, pz, baseY, dir, ry));
  }
  function heritageBody(px, pz, baseY, dir, ry) {
    // (the high-quality build: the real Victorian post lamp, world.hq, in its place, its parts the
    // post, its glass and its bulb. The drawn post is still built, not drawn (key hqGhost): what an
    // auto hits there, and what falls when it is knocked down, are the same as on a phone, where the
    // drawn one is all there is (an online race knocks down the same street in every browser))
    if (lampParts) {
      drawnHeritage(px, pz, baseY, dir, ry, true);
      const M = new THREE.Matrix4().compose(new THREE.Vector3(px, baseY, pz), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(LAMP_SCALE, LAMP_SCALE, LAMP_SCALE));
      const parts = () => lampParts.forEach((g, k) => cb.get(px, pz, LAMP_KEYS[k]).addGeometry(g, M));
      if (solids) solids.quiet(parts);
      else parts();
      addGlow(px, baseY + 3.5 * LAMP_SCALE, pz);
      addPool(px, pz, lampHint);
      return true;
    }
    drawnHeritage(px, pz, baseY, dir, ry, false);
  }
  /** The drawn post (ghost: built under a key never drawn, for its shapes only; no light). */
  function drawnHeritage(px, pz, baseY, dir, ry, ghost) {
    const K = ghost ? 'hqGhost' : 'plain';
    const KL = ghost ? 'hqGhost' : 'lamp';
    const H = 6.4;
    const b = cb.get(px, pz, K);
    b.box(px, baseY + 0.42, pz, 0.62, 0.84, 0.62, ry, IRON);
    b.box(px, baseY + 0.9, pz, 0.44, 0.14, 0.44, ry, GILT);
    b.box(px, baseY + 0.97 + (H - 1) / 2, pz, 0.17, H - 1, 0.17, ry, IRON);
    b.box(px, baseY + 2.6, pz, 0.26, 0.12, 0.26, ry, GILT);
    b.box(px, baseY + H - 0.2, pz, 0.24, 0.14, 0.24, ry, GILT);
    // scroll bracket out over the footpath, the lantern hanging from it
    const len = 0.85;
    const bx = px + dir[0] * len * 0.5;
    const bz = pz + dir[1] * len * 0.5;
    const bRy = Math.atan2(dir[0], dir[1]);
    cb.get(bx, bz, K).box(bx, baseY + H - 0.1, bz, 0.08, 0.08, len, bRy, IRON);
    cb.get(bx, bz, K).box(bx, baseY + H - 0.42, bz, 0.06, 0.5, 0.06, bRy, IRON);
    // the wrought-iron scroll under the arm: a C from the post up to the arm, a small curl at its foot
    {
      const turn = new THREE.Matrix4().makeRotationY(bRy - Math.PI / 2);
      const place = (r, cx, cy, a0, arc) => {
        const g = new THREE.TorusGeometry(r, 0.022, 4, 14, arc).rotateZ(a0);
        const m = new THREE.Matrix4().makeTranslation(px + dir[0] * cx, baseY + H + cy, pz + dir[1] * cx).multiply(turn);
        cb.get(px, pz, K).addGeometry(g, m, IRON);
        g.dispose();
      };
      place(0.24, 0.3, -0.36, Math.PI / 2, Math.PI);
      place(0.08, 0.38, -0.66, -Math.PI / 2, Math.PI * 1.4);
    }
    const lx = px + dir[0] * len;
    const lz = pz + dir[1] * len;
    const l = cb.get(lx, lz, K);
    l.box(lx, baseY + H - 0.3, lz, 0.5, 0.12, 0.5, ry, IRON);
    l.box(lx, baseY + H - 0.18, lz, 0.2, 0.14, 0.2, ry, IRON);
    cb.get(lx, lz, KL).box(lx, baseY + H - 0.72, lz, 0.38, 0.7, 0.38, ry, WHITE);
    // (the lantern's frame: its corner posts, a pyramid cap and a finial over the glass)
    for (const [cx, cz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const ox = (cx * Math.cos(ry) + cz * Math.sin(ry)) * 0.2, oz = (-cx * Math.sin(ry) + cz * Math.cos(ry)) * 0.2;
      l.box(lx + ox, baseY + H - 0.72, lz + oz, 0.035, 0.74, 0.035, ry, IRON);
    }
    {
      const g = new THREE.ConeGeometry(0.34, 0.22, 4).rotateY(Math.PI / 4);
      l.addGeometry(g, new THREE.Matrix4().makeRotationY(ry).setPosition(lx, baseY + H - 0.28, lz), IRON);
      g.dispose();
    }
    l.box(lx, baseY + H - 1.12, lz, 0.3, 0.1, 0.3, ry, IRON);
    if (ghost) return;
    addGlow(lx, baseY + H - 0.72, lz);
    addPool(lx, lz, lampHint);
  }

  /**
   * Asia-Afrika's globe lamp (Bandung): a fluted cast-iron column on a square
   * plinth, a gilt collar, four short scrolls round its head and the white
   * globe on them, as the street has had since the 1955 conference.
   */
  function globeBody(px, pz, baseY, ry) {
    const H = 4.3;
    const b = cb.get(px, pz, 'plain');
    b.box(px, baseY + 0.3, pz, 0.56, 0.6, 0.56, ry, IRON);
    b.box(px, baseY + 0.64, pz, 0.42, 0.08, 0.42, ry, GILT);
    for (let k = 0; k < 4; k++) b.box(px, baseY + 0.7 + (H - 1.3) / 2, pz, k % 2 ? 0.2 : 0.13, H - 1.3, k % 2 ? 0.13 : 0.2, ry + (k * Math.PI) / 4, IRON);
    b.box(px, baseY + H - 0.55, pz, 0.3, 0.1, 0.3, ry, GILT);
    for (let k = 0; k < 4; k++) {
      const a = ry + (k * Math.PI) / 2;
      b.box(px + Math.sin(a) * 0.13, baseY + H - 0.42, pz + Math.cos(a) * 0.13, 0.05, 0.22, 0.24, a, IRON);
    }
    const g = new THREE.SphereGeometry(0.36, 14, 10);
    cb.get(px, pz, 'lamp').addGeometry(g, new THREE.Matrix4().makeTranslation(px, baseY + H, pz), WHITE);
    g.dispose();
    b.box(px, baseY + H + 0.38, pz, 0.08, 0.1, 0.08, ry, GILT);
    addGlow(px, baseY + H, pz);
    addPool(px, pz, lampHint);
  }

  // Marine Drive's lights (env.lamps 'marine'): down the middle of its
  // median, a tall pole every 34 m with a forked head, one lamp over each
  // carriageway, and a lit banner on a bracket half way up. None on the
  // footpaths. By night, the Queen's Necklace. Where the poles stand (along
  // the lap and on past it): world/mumbai.js, world.seaFront.poles.
  const marine = world.env?.lamps === 'marine';
  const necklace = []; // (the lamps' heads, for the far glow: the Queen's Necklace)
  // (and no ordinary street lamps along Marine Drive itself)
  const marineZones = new Set(['mdNB', 'mdSB', 'mdTurn']);
  if (marine) {
    const POLE_H = 11.2;
    for (const f of world.seaFront?.poles || []) {
      const i = f.s >= 0 ? track.indexAt(f.s) : -1;
      const s = f.u;
      lampHint = Math.max(0, i);
      fr.x = f.x;
      fr.z = f.z;
      fr.rx = f.rx;
      fr.rz = f.rz;
      fr.heading = f.heading;
      const mid = CROSS.medianCentre;
      const mx = fr.x + fr.rx * mid;
      const mz = fr.z + fr.rz * mid;
      const base = 0.26;
      if (clear.blocked(mx, mz, base, base + POLE_H, 0.4)) continue;
      const ry = fr.heading;
      breakable({ ...LAMP_SPEC(mx, base, mz, Math.atan2(fr.rx, fr.rz)), strength: 8.5, mass: 0.4 }, () => {
        const b = cb.get(mx, mz, 'plain');
        // the pole: a fat base, the shaft tapering, a collar under the fork
        b.box(mx, base + 0.45, mz, 0.42, 0.9, 0.42, ry, METAL);
        b.box(mx, base + 0.9 + (POLE_H - 1.6) / 2, mz, 0.24, POLE_H - 1.6, 0.24, ry, METAL);
        b.box(mx, base + POLE_H - 0.7, mz, 0.3, 0.16, 0.3, ry, METAL);
        for (const sd of [-1, 1]) {
          // the fork: an arm rising out over the carriageway, the lamp at its end
          const ax = mx + fr.rx * sd * 0.9;
          const az = mz + fr.rz * sd * 0.9;
          cb.get(ax, az, 'plain').box(ax, base + POLE_H - 0.35, az, 0.12, 0.12, 2.0, Math.atan2(fr.rx, fr.rz), METAL);
          const hx = mx + fr.rx * sd * 1.85;
          const hz = mz + fr.rz * sd * 1.85;
          cb.get(hx, hz, 'lamp').box(hx, base + POLE_H - 0.18, hz, 0.42, 0.14, 0.95, Math.atan2(fr.rx, fr.rz), WHITE);
          addGlow(hx, base + POLE_H - 0.34, hz);
          necklace.push(hx, base + POLE_H - 0.34, hz);
          // (a coarser grid than the other tracks' pools: two to every pole, a long lap of them; on the lap only)
          if (i >= 0) lightPools.onTrack(track, hx + fr.rx * sd * 1.6, hz + fr.rz * sd * 1.6, i, 9, world.highwayY, 2);
        }
      });
      // a banner on its bracket, facing up the road (the lap goes both ways past it)
      const banKey = MARINE_BANNERS[Math.floor(s / 34) % MARINE_BANNERS.length];
      const ban = atlas.items.has(banKey) ? atlas.get(banKey) : null;
      if (ban) {
        for (const f of [0, Math.PI]) {
          const ox = mx + Math.sin(ry + f) * 0.2;
          const oz = mz + Math.cos(ry + f) * 0.2;
          addSignQuad(cb.get(ox, oz, 'signBoard'), ban, ox, base + 6.4, oz, 0.85, 0.85 / ban.aspect, ry + f);
        }
        cb.get(mx, mz, 'plain').box(mx, base + 6.4 + 0.85 / ban.aspect / 2 + 0.05, mz, 0.06, 0.06, 0.95, ry, METAL);
      }
    }
  }
  // (Bengaluru's, env.lamps 'bengaluru': a galvanised pole at the kerb with
  // a short arm, every 36 m or so along the left footpath, none in the medians)
  const blr = world.env?.lamps === 'bengaluru';
  // (env.lamps 'none': a road with no street lights, the Manali track's mountain highway)
  const noLamps = world.env?.lamps === 'none';
  let tridentN = 0;
  // (Bangkok's: every 30 m, evenly all the way round: the signs are hung between them, bangkokNeon.js)
  const bkkEvery = track.length / Math.round(track.length / 30);
  for (let s = 4; !noLamps && s < track.length - (bkk ? 5 : 0); s += trident ? 22 : heritage ? 26 : blr ? 36 : bkk ? bkkEvery : 32) {
    const i = track.indexAt(s);
    if (heritageZones.size) heritage = heritageZones.has(track.zones[track.zoneIndex[i]].kind);
    if (bdg) globe = track.zones[track.zoneIndex[i]].kind === 'asiaafrika';
    if (marine && marineZones.has(track.zones[track.zoneIndex[i]].kind)) continue; // (Marine Drive's own, above)
    lampHint = i;
    track.frameAt(s, fr);
    const y = track.y[i];
    const zone = track.zones[track.zoneIndex[i]].style;
    // (d across the standard cross-section: a street of its own widths, layout.sections, maps it onto its own)
    const P = (d) => {
      const w = track.warpD(i, d);
      return [fr.x + fr.rx * w, fr.z + fr.rz * w];
    };
    if (track.elevated[i]) {
      // lamps on the parapets, staggered
      const side = Math.round(s / 32) % 2 ? 1 : -1;
      const [px, pz] = P(side * (CROSS.HW + 0.5));
      lamp(px, pz, y + 1.0, [-side * fr.rx, -side * fr.rz], 2.2, 8.5, fr.heading);
      continue;
    }
    if (zone === 'bazaar') continue; // handled by electric poles below
    // (Kolkata's tridents: both footpaths in turn, every 22 m one side or the other)
    const right = trident && tridentN++ % 2 === 1;
    if (right) {
      const [gx, gz] = P(CROSS.walkEnd - 0.6);
      if (occ.get(gx, gz) < 3) lamp(gx, gz, 0.22, [-fr.rx, -fr.rz], 3.2, 9, fr.heading);
    } else {
      const [lx, lz] = P(blr || bkk ? -(CROSS.HW + CROSS.CURB + 0.45) : -(CROSS.walkEnd - 0.6));
      if (occ.get(lx, lz) < 3) lamp(lx, lz, 0.22, [fr.rx, fr.rz], blr ? 2.0 : bkk ? 2.2 : 3.2, bkk ? 8.4 : 9, fr.heading);
    }
    // (Asia-Afrika's globes stand on both footpaths, facing pairs)
    if (globe) {
      const [gx, gz] = P(CROSS.walkEnd - 0.6);
      if (occ.get(gx, gz) < 3) lamp(gx, gz, 0.22, [-fr.rx, -fr.rz], 3.2, 9, fr.heading);
    }
    const underMetro = !!metroCfg && track.inRange(s, metroS0, metroS1);
    const [mx0, mz0] = P(CROSS.medianCentre);
    // (and a divider too narrow for a pole's base, 100 Feet Road's in Indiranagar, has none)
    const medianFree = !clear.blocked(mx0, mz0, 0.2, 10.5, 3.2) && !track.medianClear?.[i] && (track.meds ? track.meds[i] : 3) >= 1;
    if (track.divided[i] && !underMetro && medianFree && heritage) {
      // a pair of heritage posts' lanterns on one iron standard in the median
      const [mx, mz] = P(CROSS.medianCentre);
      breakable({ ...LAMP_SPEC(mx, 0.22, mz, Math.atan2(fr.rx, fr.rz)), strength: 7.5, colors: [IRON, GILT] }, () => {
        heritageBody(mx, mz, 0.22, [fr.rx, fr.rz], fr.heading);
        heritageBody(mx, mz, 0.22, [-fr.rx, -fr.rz], fr.heading);
      });
    } else if (track.divided[i] && !underMetro && medianFree && !blr) {
      // double-arm pole in the median
      const [mx, mz] = P(CROSS.medianCentre);
      breakable({ ...LAMP_SPEC(mx, 0.22, mz, Math.atan2(fr.rx, fr.rz)), strength: 8, mass: 0.35 }, () => {
        if (ggn) return void mastBody(mx, mz, 0.22, [[fr.rx, fr.rz], [-fr.rx, -fr.rz]], 2.3, 10.4, fr.heading);
        cb.get(mx, mz, 'plain').box(mx, 5.2, mz, 0.3, 10, 0.3, fr.heading, METAL);
        for (const sd of [-1, 1]) {
          const ax = mx + fr.rx * sd * 1.4;
          const az = mz + fr.rz * sd * 1.4;
          cb.get(ax, az, 'plain').box(ax, 10.1, az, 2.8, 0.14, 0.14, fr.heading, METAL);
          const hx = mx + fr.rx * sd * 2.7;
          const hz = mz + fr.rz * sd * 2.7;
          cb.get(hx, hz, 'lamp').box(hx, 9.9, hz, 0.9, 0.16, 0.45, fr.heading, WHITE);
          addGlow(hx, 9.75, hz);
          addPool(hx, hz, i);
        }
      });
    } else if (track.divided[i]) {
      // (also when the median is under a structure: light the far side instead)
      const [fx, fz] = P(CROSS.farWalkEnd - 0.6);
      if (occ.get(fx, fz) < 3) lamp(fx, fz, 0.22, [-fr.rx, -fr.rz], 2.6, 9, fr.heading);
    } else {
      // the far side too, half a span on (staggered: the pools meet across the road)
      const half = heritage ? 13 : bkk ? 15 : 16;
      lampHint = track.indexAt(s + half);
      track.frameAt(s + half, fr);
      const [rx2, rz2] = P(bkk ? CROSS.HW + CROSS.CURB + 0.45 : CROSS.walkEnd - 0.6);
      if (!track.sunk?.[lampHint] && !track.medianClear?.[lampHint] && occ.get(rx2, rz2) < 3) lamp(rx2, rz2, 0.22, [-fr.rx, -fr.rz], bkk ? 2.2 : 3.2, bkk ? 8.4 : 9, fr.heading);
    }
  }
  // the roads that leave the lap, Gurugram's: the same masts (world/gurugramRoads.js), pools of light only near by
  for (const q of world.real?.lamps || []) {
    if (q.y < 1 && clear.blocked(q.x, q.z, q.y + 0.3, q.y + q.h, 0.6)) continue;
    solids?.quiet(() => mastBody(q.x, q.z, q.y, q.dirs, q.arm, q.h, q.ry, q.v < 130 ? (x, z) => lightPools.onSurface(x, z, q.ground, 9, world.lite ? 6 : 9) : () => {}));
    solids?.pole(q.x, q.z, 0.4);
  }
  // lamps under the metro viaduct soffit (the road underneath glows)
  if (world.metroPath) {
    const P = new THREE.Vector3();
    for (let u = 12; u < world.metroPath.length; u += 30) {
      world.metroPath.at(u, P);
      if (Math.abs(P.x) > 700 || Math.abs(P.z) > 700) continue;
      addGlow(P.x, 10.1, P.z, C('#bfe0ff'));
    }
  }

  // ------------------------------------------------ neon chevron boards
  // (a mountain road has its own, the hill roads' yellow and black boards on
  // each bend's real outer edge, never on the cone line: world/manali.js)
  // (the Collision's ring: round every bend, a near-unbroken line of them on the wall, the
  // user's reference, 12 Dec; elsewhere only the sharp bends)
  const rift = !!track.layout.env?.rift;
  // (env.turnBoards 'across', Park Street's street race: at a corner the boards start a little
  // before the bend, stand closer, and run on across the mouth of the street that carries
  // straight on: the closure a city race puts up, so the way round is plain from far off)
  const across = track.layout.env?.turnBoards === 'across';
  const ministry = planned(track.layout); // (Gurugram's and Delhi's: the road ministry's plain boards)
  const sharp = rift ? 1 / 240 : 1 / 70;
  const every = rift ? 4 : isThailand(track.layout.city) ? 6 : across ? 3 : ministry ? 4 : 5;
  const LEAD = across ? 7 : 0; // m: boards this far before and after the bend
  const bendK = (s) => {
    const k = track.curv[track.indexAt(s)];
    if (Math.abs(k) >= sharp || !LEAD) return Math.abs(k) >= sharp ? k : 0;
    for (const o of [3, -3, LEAD, -LEAD]) {
      const k2 = track.curv[track.indexAt(s + o)];
      if (Math.abs(k2) >= sharp) return k2;
    }
    return 0;
  };
  let acc = 0;
  for (let s = 0; track.layout.road !== 'mountain' && s < track.length; s += 1) {
    const i = track.indexAt(s);
    const k = bendK(s);
    if (!k) {
      acc = 0;
      continue;
    }
    acc += 1;
    if (acc % every !== 1) continue; // one board every 5 m (4 on the ring, 3 at a city race's corner)
    if (track.sunk?.[i]) continue; // (in an underpass: the walls guide you)
    if (track.void && (track.void[i] || track.void[track.indexAt(s + 4)] || track.void[track.indexAt(s - 4)])) continue; // (never over the Collision's broken slabs)
    const outer = k > 0 ? 1 : -1; // left bend -> boards on the right edge
    if (!across && track.mouth?.[i] & (outer < 0 ? 1 : 2)) continue; // (not across a side street's mouth)
    track.frameAt(s, fr);
    const y = track.y[i];
    const elev = track.elevated[i];
    // (Bangkok's streets change width: a step in from the kerb there, before the planted median's railing)
    const d = track.layout.bangkok ? track.warpD(i, outer * (CROSS.HW + 1)) : outer * (CROSS.HW + (elev ? 0.45 : 1.2));
    const x = fr.x + fr.rx * d;
    const z = fr.z + fr.rz * d;
    // face the road
    const ry = Math.atan2(-outer * fr.rx, -outer * fr.rz);
    const zone = track.zones[track.zoneIndex[i]].style;
    const item = atlas.get(track.layout.env?.doom ? 'chevron_g' : track.layout.env?.skyCity ? 'chevron_c' : track.layout.env?.rift ? 'chevron_r' : track.layout.bangkok ? 'chevron_th' : zone === 'bazaar' || ministry ? 'chevron_y' : 'chevron');
    const base = y + (elev ? 1.05 : CURB_TOP);
    if (clear.blocked(x, z, base, base + 1.9, 1.6)) continue;
    if (ministry) {
      // (the road ministry's own: one black arrow on a yellow square, on a post banded black and white)
      const t0 = item.uv[0] + 0.002 * (item.uv[2] - item.uv[0]), q = (item.uv[2] - item.uv[0]) * 0.247, uv = [t0, item.uv[1], t0 + q, item.uv[3]];
      breakable({ kind: 'chevron', mat: 'sheet', strength: 1.5, mass: 0.04, x, y: base, z, ry, colors: [C('#ffd23f'), C('#1b1b1b'), METAL] }, () => {
        const b = cb.get(x, z, 'plain'), foot = elev ? 0.5 : 0.95;
        for (let j = 0; j < (elev ? 2 : 4); j++) b.box(x, base + (foot / (elev ? 2 : 4)) * (j + 0.5), z, 0.09, foot / (elev ? 2 : 4), 0.09, ry, j % 2 ? C('#22242a') : WHITE);
        b.box(x, base + foot + 0.61, z, 1.26, 1.26, 0.035, ry, C('#1b1b1b'));
        const ox = x + Math.sin(ry) * 0.025, oz = z + Math.cos(ry) * 0.025;
        addSignQuad(cb.get(x, z, 'chevron'), outer > 0 ? { uv: [uv[2], uv[1], uv[0], uv[3]] } : { uv }, ox, base + foot + 0.61, oz, 1.2, 1.2, ry);
        board(x, z, 1.2, ry, base + foot, base + foot + 1.2);
      });
      continue;
    }
    // (on a flyover's parapet nothing can reach it: Solids.end drops it)
    breakable({ kind: 'chevron', mat: 'sheet', strength: 1.5, mass: 0.04, x, y: base, z, ry, colors: [track.layout.bangkok ? C('#d9a406') : C('#ff3fae'), C('#1b1233'), METAL] }, () => {
      cb.get(x, z, 'plain').box(x, base + 0.35, z, 0.1, 0.7, 0.1, ry, METAL);
      // flip arrows for left bends so they always point the way the road goes
      const uv = outer > 0 ? { uv: [item.uv[2], item.uv[1], item.uv[0], item.uv[3]] } : item;
      addSignQuad(cb.get(x, z, 'chevron'), uv, x, base + 1.25, z, 3.4, 1.1, ry);
      board(x, z, 3.4, ry, base + 0.7, base + 1.8);
    });
  }

  // ------------------------- arrow boards across a closed median's gaps
  // (layout.openings in a closed median: the asphalt runs across a
  // crossroads there but nobody turns through, the wall stays; so a row of
  // the turn boards' arrows stands in the gap, each pointing left, keep
  // left, to the lap's traffic and the other carriageway's, and it never
  // looks like a way over)
  if (track.closedMedian && track.openings?.length) {
    const item = atlas.get(ministry ? 'chevron_y' : 'chevron');
    const q = (item.uv[2] - item.uv[0]) / 4; // (one of its four arrows, turned round)
    const one = { uv: [item.uv[0] + q, item.uv[1], item.uv[0], item.uv[3]] };
    for (const o of track.openings) {
      const k0 = Math.round(o.s / track.ds);
      if (!track.closedMedian[(k0 + (o.n >> 1)) % track.N]) continue;
      const len = o.n * track.ds;
      const n = Math.max(2, Math.round((len - 2) / 2.6));
      for (let k = 0; k < n; k++) {
        const s = o.s + 1 + ((k + 0.5) / n) * (len - 2);
        const i = track.indexAt(s);
        track.frameAt(s, fr);
        const med = track.meds?.[i] ?? CROSS.MEDIAN;
        const w = Math.min(0.9, Math.max(0.45, 2 * CROSS.CURB + med - 0.4));
        const d = track.warpD(i, CROSS.medianCentre);
        const x = fr.x + fr.rx * d;
        const z = fr.z + fr.rz * d;
        const base = track.y[i];
        if (clear.blocked(x, z, base, base + 1.8, 0.4)) continue;
        cb.get(x, z, 'plain').box(x, base + 0.5, z, 0.08, 1.0, 0.08, fr.heading, METAL);
        cb.get(x, z, 'plain').box(x, base + 1.0 + w / 2, z, w + 0.06, w + 0.06, 0.04, fr.heading, C('#1b1233'));
        for (const f of [-1, 1]) {
          const ox = x + fr.tx * f * 0.03;
          const oz = z + fr.tz * f * 0.03;
          addSignQuad(cb.get(ox, oz, 'chevron'), one, ox, base + 1.0 + w / 2, oz, w, w, fr.heading + (f < 0 ? Math.PI : 0));
        }
      }
    }
  }

  // ------------------------------------------------ start / finish gantry
  {
    track.frameAt(1.5, fr);
    // (on the street's own cross-section where it has one: layout.sections, Track.warpD)
    const mountain = track.layout.road === 'mountain';
    const posts = gantryPosts(track);
    const Y0 = mountain ? fr.y : 0;
    const POST = 1.0;
    // (layout.startGantry.hang: no posts, the beam hung on straps from
    // something over the line, its underside that high: Indiranagar's
    // station, the line under its concourse)
    const hang = track.layout.startGantry?.hang;
    const item = atlas.get(world.festival === 'diwali' ? 'banner_diwali' : track.layout.startBanner || 'banner_start');
    // the banner between the posts' inner faces, as tall as its picture makes
    // it; the beam behind it a frame's width bigger all round, held between
    // the posts (nothing overhangs them); the posts up to the beam's top
    const inner = posts[1] - posts[0] - POST;
    const bannerW = inner - 0.3;
    const bannerH = bannerW / item.aspect;
    const beamH = bannerH + 0.3;
    const BEAM_Y = (hang ? hang - 0.5 - beamH / 2 : 7.8) + Y0;
    const postTop = BEAM_Y + beamH / 2 + 0.25;
    if (hang) {
      for (const t of [0.06, 0.35, 0.65, 0.94]) {
        const d = posts[0] + POST / 2 + t * inner;
        const x = fr.x + fr.rx * d;
        const z = fr.z + fr.rz * d;
        const y0 = BEAM_Y + beamH / 2;
        cb.get(x, z, 'plain').box(x, (y0 + hang) / 2, z, 0.08, hang - y0, 0.08, fr.heading, C('#3a3f45'));
      }
    } else {
      for (const d of posts) {
        const x = fr.x + fr.rx * d;
        const z = fr.z + fr.rz * d;
        // (a mountain road: down into the ground as it is drawn there, wherever that
        // lies, in the snow bank or on the slope beside it; no plinth, which there
        // stood out of the bank or hung over the drop as a dark block)
        const ground = mountain && world.groundAt ? Math.min(Y0, world.groundAt(x, z)) : Y0;
        const foot = mountain ? ground - 1.2 : 0;
        cb.get(x, z, 'plain').box(x, (postTop + foot) / 2, z, POST, postTop - foot, POST, fr.heading, C('#f4f1ea'));
        if (!mountain) cb.get(x, z, 'plain').box(x, Y0 + 0.4, z, 1.6, 0.8, 1.6, fr.heading, C('#1b1233'));
      }
    }
    const mid = (posts[0] + posts[1]) / 2;
    const x = fr.x + fr.rx * mid;
    const z = fr.z + fr.rz * mid;
    cb.get(x, z, 'plain').box(x, BEAM_Y, z, inner, beamH, 0.9, fr.heading, C('#1b1233'));
    for (const f of [-1, 1]) {
      const ox = x + fr.tx * f * 0.47;
      const oz = z + fr.tz * f * 0.47;
      addSignQuad(cb.get(ox, oz, 'signBoard'), item, ox, BEAM_Y, oz, bannerW, bannerH, fr.heading + (f < 0 ? Math.PI : 0));
    }
    // the lamps along the beam's underside
    const lampY = BEAM_Y - beamH / 2 - 0.12;
    for (let k = 0; k < 12; k++) {
      const d = posts[0] + POST / 2 + ((k + 0.5) / 12) * inner;
      const bx = fr.x + fr.rx * d - fr.tx * 0.5;
      const bz = fr.z + fr.rz * d - fr.tz * 0.5;
      cb.get(bx, bz, 'lamp').box(bx, lampY, bz, 0.25, 0.25, 0.25, 0, WHITE);
      addGlow(bx, lampY, bz, C('#ffeecc'));
    }
  }

  // ------------------------------------------------- direction gantries
  const decor = track.layout.decor || {};
  for (const g of decor.gantries || []) {
    if (g.boards) continue; // (Gurugram's: world/gurugramSigns.js)
    const s = track.cpS[g.cp] + g.off;
    const i = track.indexAt(s);
    track.frameAt(s, fr);
    const y = track.y[i];
    const elev = track.elevated[i];
    const dL = elev ? -(CROSS.HW + 0.4) : -(CROSS.walkEnd - 1.2);
    const dR = elev ? CROSS.HW + 0.4 : track.divided[i] ? CROSS.medianCentre : track.twin?.[i] ? track.twinD[i] / 2 : CROSS.walkEnd - 1.2;
    const base = y + (elev ? 1.0 : 0.22);
    for (const d of [dL, dR]) {
      const x = fr.x + fr.rx * d;
      const z = fr.z + fr.rz * d;
      cb.get(x, z, 'plain').box(x, base + 3.8, z, 0.45, 7.6, 0.45, fr.heading, C('#9aa0aa'));
    }
    const mid = (dL + dR) / 2;
    const width = dR - dL;
    // (no tree grows up round its legs or through its beam)
    for (let d = dL; d <= dR; d += 2) world.solids?.pole(fr.x + fr.rx * d, fr.z + fr.rz * d, 0.7);
    const mx = fr.x + fr.rx * mid;
    const mz = fr.z + fr.rz * mid;
    cb.get(mx, mz, 'plain').box(mx, base + 7.4, mz, width, 0.5, 0.5, fr.heading, C('#9aa0aa'));
    const n = g.signs.length;
    g.signs.forEach((key, k) => {
      const item = atlas.get(key);
      const w = n > 1 ? Math.min(6.4, width / n - 0.5) : 6.8;
      const d = mid + (k - (n - 1) / 2) * (width / n);
      const x = fr.x + fr.rx * d - fr.tx * 0.3;
      const z = fr.z + fr.rz * d - fr.tz * 0.3;
      addSignQuad(cb.get(x, z, 'signToon'), item, x, base + 5.4, z, w, w / item.aspect, fr.heading + Math.PI, null, true);
    });
  }

  // --------------------------------------- safety slogans + speed limits
  for (const b of decor.slogans || []) {
    const s = track.cpS[b.cp] + b.off;
    track.frameAt(s, fr);
    const d = -(CROSS.walkEnd - 0.8);
    const x = fr.x + fr.rx * d;
    const z = fr.z + fr.rz * d;
    if (occ.get(x, z) >= 3 || clear.blocked(x, z, 0, 3.2, 1.6)) continue;
    const ry = fr.heading + Math.PI - 0.5;
    breakable({ kind: 'sign', mat: 'sheet', strength: 2.5, mass: 0.06, x, y: 0.22, z, ry, colors: [C('#f4f1ea'), METAL] }, () => {
      // (its posts stop at the board's bottom edge: none of them across its face)
      for (const o of [-1.4, 1.4]) cb.get(x + Math.cos(ry) * o, z - Math.sin(ry) * o, 'plain').box(x + Math.cos(ry) * o, 1.07, z - Math.sin(ry) * o, 0.1, 2.14, 0.1, ry, METAL);
      addSignQuad(cb.get(x, z, 'signToon'), atlas.get(b.key), x, 2.5, z, 3.6, 0.75, ry, null, true);
      board(x, z, 2.9, ry, 0.22, 2.1);
    });
  }
  for (const [cp, off] of decor.speedSigns || []) {
    const s = track.cpS[cp] + off;
    track.frameAt(s, fr);
    const d = -(CROSS.walkEnd - 0.5);
    const x = fr.x + fr.rx * d;
    const z = fr.z + fr.rz * d;
    if (occ.get(x, z) >= 3 || track.elevated[track.indexAt(s)] || clear.blocked(x, z, 0, 3.7, 0.6)) continue;
    const ry = fr.heading + Math.PI - 0.35;
    breakable({ kind: 'sign', mat: 'sheet', strength: 2.5, mass: 0.05, x, y: 0.22, z, ry, colors: [C('#f4f1ea'), C('#d3202a'), METAL] }, () => {
      cb.get(x, z, 'plain').box(x, 1.32, z, 0.1, 2.64, 0.1, ry, METAL);
      addSignQuad(cb.get(x, z, 'signToon'), atlas.get('speed40'), x, 3.1, z, 0.95, 0.95, ry, null, true);
    });
  }

  // ----------------------------- bazaar: electric poles, wires, fairy lights
  const wirePts = [];
  const fairyPos = [];
  const fairyCol = [];
  const bulbColors = ['#ffcf6b', '#ff7a3d', '#ff4fb0', '#7ff3ff', '#b9ff5a'].map(C);
  for (const bz of track.zones.filter((z) => z.style === 'bazaar')) {
  let bLen = bz.s1 - bz.s0;
  if (bLen < 0) bLen += track.length;
  const poles = { '-1': [], 1: [] };
  let n = 0;
  for (let s = 4; s < bLen - 4; s += 24, n++) {
    lampHint = track.indexAt(bz.s0 + s);
    const sAbs = bz.s0 + s;
    track.frameAt(sAbs, fr);
    const placed = {};
    for (const side of [-1, 1]) {
      const d = side * (CROSS.walkEnd - 0.5);
      const x = fr.x + fr.rx * d;
      const z = fr.z + fr.rz * d;
      if (clear.blocked(x, z, 0, 8.9, 1.2)) {
        poles[side].push(null); // a gap: no wires run to it
        continue;
      }
      placed[side] = true;
      cb.get(x, z, 'plain').box(x, 4.4, z, 0.3, 8.8, 0.3, fr.heading, C('#9a9a9a'));
      cb.get(x, z, 'plain').box(x, 8.2, z, 1.8, 0.12, 0.12, fr.heading, C('#6a6a6a'));
      // transformer box on some poles
      if ((n + (side > 0 ? 1 : 0)) % 3 === 0) cb.get(x, z, 'plain').box(x - fr.rx * side * 0.4, 5.2, z - fr.rz * side * 0.4, 0.7, 1.0, 0.5, fr.heading, C('#5a6a5a'));
      poles[side].push(new THREE.Vector3(x, 8.2, z));
      // lamp bracket towards the road
      if ((n + (side > 0 ? 0 : 1)) % 2 === 0) lamp(x, z, 0, [-side * fr.rx, -side * fr.rz], 1.4, 7.2, fr.heading, false);
    }
    // cross-road wires & fairy lights
    const a = poles[-1][poles[-1].length - 1];
    const b = poles[1][poles[1].length - 1];
    if (!placed[-1] || !placed[1]) continue;
    if (n % 2 === 0) sagWire(wirePts, a, b, 1.2);
    if (n % 2 === 1) {
      const pts = catenary(a.clone().setY(7.6), b.clone().setY(7.6), 1.6, 22);
      pts.forEach((p, k) => {
        if (k === 0 || k === pts.length - 1) return;
        fairyPos.push(p.x, p.y - 0.1, p.z);
        const c = bulbColors[(k + n) % bulbColors.length];
        fairyCol.push(c.r, c.g, c.b);
      });
      for (let k = 0; k < pts.length - 1; k++) wirePts.push(pts[k], pts[k + 1]);
    }
  }
  // wires along each side of the street
  for (const side of [-1, 1]) {
    const list = poles[side];
    for (let k = 0; k < list.length - 1; k++) {
      if (!list[k] || !list[k + 1]) continue;
      for (const dy of [0, -0.45, -0.9]) sagWire(wirePts, list[k].clone().setY(list[k].y + dy), list[k + 1].clone().setY(list[k + 1].y + dy), 0.9 + rnd() * 0.6);
    }
  }
  }
  const wireGeo = new THREE.BufferGeometry().setFromPoints(wirePts);
  const wires = new THREE.LineSegments(wireGeo, new THREE.LineBasicMaterial({ color: 0x1a1620 }));

  // --------------------------------------------------------------- meshes
  const group = new THREE.Group();
  group.name = 'props2';
  const chevronMat = new THREE.MeshBasicMaterial({ map: atlas.texture, color: new THREE.Color(1, 1, 1).multiplyScalar(1.9), ...ON_TOP });
  world.chevronMat = chevronMat;
  cb.build(group, {
    plain: mats.plain,
    lamp: mats.lamp,
    chevron: chevronMat,
    signBoard: world.signMats.board,
    signToon: world.signMats.toon,
    ...(lampParts ? lampPartMaterials(world) : {}),
  }, new Set(['plain', 'hqLampPost']));
  group.add(wires);
  for (const b of pools.chunks.values()) {
    const poolMesh = b.toMesh(mats.lightPool, { receiveShadow: false, name: 'pool' });
    b.release();
    if (!poolMesh) continue;
    poolMesh.renderOrder = -1; // first of the see-through things: it multiplies what is behind it
    group.add(poolMesh);
  }
  pools.chunks.clear();
  const glows = makeGlowPoints(glowPos, glowCol, 2.6, mats.tex.glow);
  // (where the street lamps' heads are: the sky lighting puts the nearest in the road at night)
  // (a post's two or three heads as one light: three to a post took the nearest eight's places, and
  // burnt the footpath under them white: Park Street's trident lamps)
  world.lampSpots = mergeLamps(glowPos);
  group.add(glows);
  if (necklace.length) group.add(farGlowPoints(necklace, lampCol, mats.tex.glow));
  solids?.setGlows(glows);
  if (fairyPos.length) group.add(makeGlowPoints(fairyPos, fairyCol, 0.55, mats.tex.glow));
  if (world.diyas?.length) {
    const dp = [];
    const dc = [];
    const orange = C('#ffb347');
    for (const p of world.diyas) {
      dp.push(p.x, p.y, p.z);
      dc.push(orange.r, orange.g, orange.b);
    }
    group.add(makeGlowPoints(dp, dc, 0.8, mats.tex.glow));
  }
  world.glowMaterials.push(...group.children.filter((c) => c.isPoints).map((p) => p.material));
  if (modelLamps.length) group.add(lampInstances(world, modelLamps, LAMP_SCALE));
  return group;
}

/**
 * The real Victorian street lamps (world.hq: the post, its glass, its bulb, each part a
 * material: the post lit as the city is, the glass faintly tinted, the bulb the lamps' own
 * glowing material, lit with the street lights), one draw.
 */
function lampInstances(world, list, scale) {
  const L = world.hq.lamp;
  const post = modelMaterial(L.maps[0]);
  const glass = new THREE.MeshBasicMaterial({ color: 0xd9e4e8, transparent: true, opacity: 0.22, depthWrite: false });
  const im = new THREE.InstancedMesh(L.geo, [post, glass, world.mats.lamp], list.length);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), V = new THREE.Vector3(), S = new THREE.Vector3(scale, scale, scale);
  list.forEach(([x, y, z, ry], k) => im.setMatrixAt(k, M.compose(V.set(x, y, z), Q.setFromAxisAngle(Y, ry), S)));
  im.castShadow = im.receiveShadow = true;
  im.name = 'streetLamps';
  return im;
}

/** The real lamp's parts (its geometry groups: the post, its glass, its bulb) as geometries of their own. */
const LAMP_KEYS = ['hqLampPost', 'hqLampGlass', 'lamp'];
const LAMP_PARTS = new WeakMap();
function lampModelParts(lib) {
  if (!LAMP_PARTS.has(lib)) {
    const g = lib.lamp.geo;
    LAMP_PARTS.set(lib, g.groups.map((gr) => {
      const part = new THREE.BufferGeometry();
      for (const name of ['position', 'normal', 'uv']) {
        const a = g.attributes[name];
        if (a) part.setAttribute(name, new THREE.BufferAttribute(a.array.slice(gr.start * a.itemSize, (gr.start + gr.count) * a.itemSize), a.itemSize));
      }
      return part;
    }));
  }
  return LAMP_PARTS.get(lib);
}
let LAMP_PART_MATS = null;
function lampPartMaterials(world) {
  LAMP_PART_MATS ||= {
    hqLampPost: modelMaterial(world.hq.lamp.maps[0]),
    hqLampGlass: new THREE.MeshBasicMaterial({ color: 0xd9e4e8, transparent: true, opacity: 0.22, depthWrite: false }),
    // (the drawn posts' shapes under the real lamps: never drawn, heritageBody)
    hqGhost: new THREE.MeshBasicMaterial({ visible: false }),
  };
  // (shared by every track: never disposed with a city)
  for (const m of Object.values(LAMP_PART_MATS)) world.shared?.add(m);
  return LAMP_PART_MATS;
}

function catenary(a, b, sag, n) {
  const pts = [];
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    const p = new THREE.Vector3().lerpVectors(a, b, t);
    p.y -= sag * 4 * t * (1 - t);
    pts.push(p);
  }
  return pts;
}

function sagWire(out, a, b, sag) {
  const pts = catenary(a, b, sag, 8);
  for (let k = 0; k < pts.length - 1; k++) out.push(pts[k], pts[k + 1]);
}
