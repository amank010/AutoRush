import * as THREE from 'three';
import { markOpenings } from '../world/corridor.js';
import { ChunkedBuilder } from '../core/GeoBuilder.js';
import { RAMP_SOFT, paintWorld, paintKey } from '../world/materials.js';
import { MOUNTAIN_ROAD, mountainRoadTexture, mountainCentreTexture } from '../world/textures.js';

// A mountain road (layout.road 'mountain': the Manali track): the asphalt
// of each way of the race, ploughed, with its shoulder, and where the two ways
// run side by side the strip between them with the centre line (the cones on
// it are world/manali.js's, like the snow banks, the crash barriers and the
// rock cut beside it, all on the real ground). No kerbs, no footpaths, no
// flyovers: everything the city's buildRoad does that this road has no use
// for, it leaves at zero, so the rest of the game reads the road as level
// ground at its own height (corridor.js, props, trees).

const SKIRT = 0.7; // m the road's side faces reach down (the ground under it is lower: world/terrain.js)

/** The road's materials: snow settling on it between the wheel paths when it snows (WORLD_FX.uSnow). */
function roadMaterial(map, centre) {
  const mat = paintWorld(new THREE.MeshToonMaterial({ gradientMap: RAMP_SOFT, map }), { paint: 0.4, grime: 0, road: true });
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, r) => {
    prev.call(mat, shader, r);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      {
        float u = vMapUv.x;
        ${centre ? 'float paths = 0.0;' : 'float paths = exp(-pow((u - 0.47) / 0.075, 2.0)) + exp(-pow((u - 0.83) / 0.075, 2.0));'}
        float sn = texture2D(uBrush, vWPos.xz * 0.21 + 0.4).r;
        float lie = clamp(1.0 - paths * 1.35, 0.0, 1.0) * smoothstep(0.28, 0.6, sn + uSnow * 0.45);
        // (the wheel paths stay wet and grey under a snowfall, slush at their edges)
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.36, 0.38, 0.42) + diffuseColor.rgb * 0.5, clamp(paths, 0.0, 1.0) * uSnow * 0.55);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.84, 0.86, 0.9), lie * uSnow * 0.78);
      }`
    );
  };
  mat.customProgramCacheKey = () => `mountainRoad${centre ? 'Centre' : ''}${paintKey()}`;
  return mat;
}

export function buildMountainRoad(track, mats, occ) {
  const { N, ds, layout } = track;
  const HW = track.halfWidth;
  const group = new THREE.Group();
  group.name = 'road';

  // ---- the flags the rest of the game reads (as buildRoad sets them)
  track.divided = new Uint8Array(N);
  track.elevated = new Uint8Array(N);
  track.closedMedian = new Uint8Array(N);
  track.medianFence = new Uint8Array(N);
  track.medianWall = new Uint8Array(N);
  track.medianCones = new Uint8Array(N);
  track.medianBare = new Uint8Array(N);
  track.turnNear = new Uint8Array(N);
  track.medianKerbH = new Float32Array(N);
  track.mouth ||= new Uint8Array(N);
  track.mouthReach ||= new Float32Array(N);
  markOpenings(track);

  const twin = track.twin || new Uint8Array(N);
  const rx = (i) => -track.tz[i % N];
  const rz = (i) => track.tx[i % N];
  const hw = (i) => track.hwAt(i % N);
  const fr = {};
  // a point d across the road (its own width's units: -1 the left edge, 1 the right) at s
  const F = (s, e, h) => {
    track.frameAt(s, fr);
    const w = track.hwAt(track.indexAt(s));
    return [fr.x + fr.rx * e * w, fr.y + h, fr.z + fr.rz * e * w];
  };
  const P = (i, d, h) => {
    const k = i % N;
    return [track.x[k] + rx(k) * d, track.y[k] + h, track.z[k] + rz(k) * d];
  };
  const cb = new ChunkedBuilder(200);
  const L = track.length;
  const texLen = L / Math.round(L / MOUNTAIN_ROAD.len);
  const white = new THREE.Color(1, 1, 1);
  const edgeCol = new THREE.Color('#5b5650');
  // where no road is drawn: through a tunnel's bore, facade to facade (the
  // bore lays its own floor: world/atalPortal.js), and the hidden way back
  // (Track.tunnels: each from its facade to the other, the layout's offsets from the marks included)
  const bores = (track.tunnels || []).map((tn) => [tn.s0, tn.s1]);
  const pieces = (sa, sb) => {
    let out = [[sa, sb]];
    for (const [a, b] of bores) {
      const next = [];
      for (const [p, q] of out) {
        if (q <= a || p >= b) next.push([p, q]);
        else {
          if (p < a) next.push([p, a]);
          if (q > b) next.push([b, q]);
        }
      }
      out = next;
    }
    return out.filter(([p, q]) => q - p > 1e-3);
  };
  const sep = layout.twin?.sep ?? 0;
  for (let i = 0; i < N; i++) {
    const next = (i + 1) % N;
    if (track.hidden?.[i] || track.hidden?.[next]) continue;
    // (a shuttle's way back, where it runs over the way up: drawn once, by the way up.
    // Round a turning bay, where the two ways part, both are drawn: the later one a
    // centimetre under the other where they overlap, no edge face on the inside)
    if (track.mirror?.[i]) continue;
    const m = track.mirror ? track.mate[i] : -1;
    const bay = m >= 0 && !track.mirror[m] && track.mateD[i] < 2 * hw(i) + 1;
    const sink = bay && m < i ? -0.012 : 0;
    const sa = i * ds;
    for (const [p, q] of pieces(sa, sa + ds)) {
      const whole = p === sa && q === sa + ds;
      const v0 = p / texLen;
      const v1 = q / texLen;
      // the asphalt, edge to edge
      const a = whole ? P(i, -hw(i), sink) : F(p, -1, sink);
      const b = whole ? P(i, hw(i), sink) : F(p, 1, sink);
      const c = whole ? P(i + 1, hw(next), sink) : F(q, 1, sink);
      const d = whole ? P(i + 1, -hw(next), sink) : F(q, -1, sink);
      cb.get(a[0], a[2], 'road').quad(a, b, c, d, [0, v0, 1, v0, 1, v1, 0, v1], white);
      // a side face down from each edge (the ground falls away or a bank covers it)
      const down = (x) => [x[0], x[1] - SKIRT, x[2]];
      cb.get(a[0], a[2], 'edge').quad(down(d), down(a), a, d, [0, 0, 1, 0, 1, 1, 0, 1], edgeCol);
      // the strip to the centre line where the other way runs beside this one
      if (twin[i] && twin[next] && sep > 2 * HW && whole) {
        const half = Math.min(track.twinD[i], track.twinD[next]) / 2;
        if (half > HW + 0.01) {
          const e = P(i, HW, 0);
          const f = P(i, half, 0);
          const g = P(i + 1, half, 0);
          const h = P(i + 1, HW, 0);
          cb.get(e[0], e[2], 'centre').quad(e, f, g, h, [0, v0, 0.5, v0, 0.5, v1, 0, v1], white);
        }
      } else if (!bay) cb.get(b[0], b[2], 'edge').quad(down(b), down(c), c, b, [0, 0, 1, 0, 1, 1, 0, 1], edgeCol);
    }
  }

  // ---- the start's checker strip (as buildRoad lays it), and a sprint's finish
  const checker = (i0) => {
    const b = cb.get(track.x[i0 % N], track.z[i0 % N], 'checker');
    const h = 0.015;
    for (let i = i0; i < i0 + 3; i++) {
      const a = P(i, -hw(i), h);
      const bb = P(i, hw(i), h);
      const c = P(i + 1, hw(i + 1), h);
      const d = P(i + 1, -hw(i + 1), h);
      b.quad(a, bb, c, d, [0, (i - i0) / 3, 1, (i - i0) / 3, 1, (i - i0 + 1) / 3, 0, (i - i0 + 1) / 3], white);
    }
  };
  checker(0);
  // (a shuttle's other end, in Lahaul: where every odd lap ends, the race's finish)
  if (track.sprint || track.shuttle) checker(track.indexAt(track.raceLength) - 1);

  mats.tex.mountainRoad ||= mountainRoadTexture();
  mats.tex.mountainCentre ||= mountainCentreTexture();
  for (const t of [mats.tex.mountainRoad, mats.tex.mountainCentre]) t.anisotropy = mats.road.map.anisotropy;
  const roadMat = (mats.mountainRoad = roadMaterial(mats.tex.mountainRoad, false));
  const centreMat = roadMaterial(mats.tex.mountainCentre, true);
  cb.build(group, { road: roadMat, centre: centreMat, edge: mats.plain, checker: mats.checker });
  group.traverse((o) => {
    if (o.isMesh) o.receiveShadow = true;
  });
  group.userData.materials = [roadMat, centreMat];

  // ---- occupancy: the road and a margin either side is off limits
  if (occ) {
    for (let i = 0; i < N; i++) {
      const s = i * ds;
      const far = twin[i] ? track.twinD[i] : HW + 2.5;
      occ.markTrackBand(track, s, s + ds, -(HW + 2.5), far, 1);
    }
  }
  return group;
}

