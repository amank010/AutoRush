import * as THREE from 'three';
import { STEP, LOW, HIGH, arithmetic, canHide, count } from './sight.js';

/**
 * Works out what can be seen from where on the lap that is up (npm run sight: scripts/sight.mjs runs
 * this in Chrome, once per track and build; no part of the game itself). For each STEP metres, from
 * places right across the road and from an auto's height to a jump's, all round: the pieces that hide
 * others are drawn to depth alone, then each piece is asked for, by an occlusion query, whether any
 * of it passes; and a box as high as an auto standing on each stretch of the road, too. What a cell
 * sees is all that shows from its own places and the next cells' on either side.
 *
 * Only what stays put hides anything: solid walls, ground and buildings. Leaves, glass, netting,
 * posters cut out of their sheet, and whatever an auto can knock down (street furniture) do not.
 */
const LOOSE = new Set(['streetProps', 'props1', 'props2', 'funnels', 'junctions', 'flags', 'grass', 'vegetation', 'leaves', 'hqDressing', 'skidMarks', 'bollards']);
const TOP = 3.4; // m: as high as an auto and whoever sits on it, and its smoke

const VERTEX = `void main() {
  vec4 p = vec4(position, 1.0);
  #ifdef USE_INSTANCING
    p = instanceMatrix * p;
  #endif
  gl_Position = projectionMatrix * modelViewMatrix * p;
}`;

export async function bakeSight(g, { size = 512, onCell = null } = {}) {
  const { renderer: R, track, world } = g, gl = R.getContext(), content = world.content;
  R.setAnimationLoop(null);
  const cells = Math.round((track.N * track.ds) / STEP), L = track.length;
  for (const s of world.statics) {
    s.o.visible = true;
    s.o.layers.mask = 1;
  }
  const home = content.parent, scene = new THREE.Scene();
  scene.matrixAutoUpdate = false;
  scene.add(content);
  content.updateMatrixWorld(true);

  // what is asked about, and what hides
  const groupOf = (o) => {
    while (o.parent && o.parent !== content) o = o.parent;
    return o.name;
  };
  const list = [], undo = [];
  const shown = new Map();
  content.traverse((o) => shown.set(o, o.visible));
  for (const s of world.statics) {
    const o = s.o;
    if (!canHide(o)) continue;
    const m = o.material, thin = m.transparent || m.alphaTest > 0 || m.depthWrite === false || m.visible === false;
    list.push({ o, s, hides: !thin && !LOOSE.has(groupOf(o)) });
  }
  // (all else out of the way: the trees, the crowd, the trains)
  const asked = new Set(list.map((t) => t.o));
  content.traverse((o) => {
    if ((o.isMesh || o.isLine || o.isPoints || o.isSprite) && !asked.has(o)) o.visible = false;
  });
  const mats = new Map();
  const plain = (m) => {
    const k = [m.side, m.polygonOffset, m.polygonOffsetFactor, m.polygonOffsetUnits].join();
    if (!mats.has(k)) mats.set(k, new THREE.ShaderMaterial({ side: m.side, polygonOffset: m.polygonOffset, polygonOffsetFactor: m.polygonOffsetFactor, polygonOffsetUnits: m.polygonOffsetUnits, vertexShader: VERTEX, fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }', depthFunc: THREE.LessEqualDepth, colorWrite: false }));
    return mats.get(k);
  };
  // the road's stretches: a box over each, as wide as may be driven
  const boxes = new THREE.Group(), unit = new THREE.BoxGeometry(1, 1, 1);
  const boxMat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }', colorWrite: false, depthWrite: false });
  const roads = Array.from({ length: cells }, (_, c) => {
    const s = ((c + 0.5) * L) / cells, f = track.frameAt(s, {}), i = track.indexAt(s), m = new THREE.Mesh(unit, boxMat), a = track.wallL[i], b = track.wallR[i];
    m.position.set(f.x + (f.rx * (b - a)) / 2, f.y + TOP / 2 + 0.05, f.z + (f.rz * (b - a)) / 2);
    m.rotation.y = Math.atan2(f.tx, f.tz);
    m.scale.set(a + b, TOP, L / cells + 3);
    boxes.add(m);
    return m;
  });
  scene.add(boxes);
  boxes.updateMatrixWorld(true);

  const rt = new THREE.WebGLRenderTarget(size, size, { depthBuffer: true });
  const cam = new THREE.PerspectiveCamera(90, 1, 0.3, Math.min(g.camera.far, world.fogCut() * 1.4));
  const asks = [];
  const pool = [];
  const ask = (into, k) => ({
    before: () => {
      const q = pool.pop() || gl.createQuery();
      gl.beginQuery(gl.ANY_SAMPLES_PASSED, q);
      asks.push([q, into, k]);
    },
    after: () => gl.endQuery(gl.ANY_SAMPLES_PASSED),
  });
  const M = list.length;
  let into = null; // (the sample's: a mark for every piece, then for every stretch)
  list.forEach((t, k) => {
    const o = t.o;
    undo.push([o, o.material, o.onBeforeRender, o.onAfterRender, o.castShadow, o.renderOrder]);
    const hook = { before: () => ask(into, k).before(), after: ask(null, k).after };
    t.hook = hook;
    o.material = plain(o.material);
    o.castShadow = false;
  });
  roads.forEach((m, k) => {
    m.onBeforeRender = () => ask(into, M + k).before();
    m.onAfterRender = () => gl.endQuery(gl.ANY_SAMPLES_PASSED);
  });
  const none = () => {};
  const breath = () => new Promise((r) => {
    const c = new MessageChannel();
    c.port1.onmessage = () => r();
    c.port2.postMessage(0);
  });
  const drain = async () => {
    gl.flush();
    for (const [q, to, k] of asks) {
      while (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) await breath();
      if (gl.getQueryParameter(q, gl.QUERY_RESULT)) to[k] = 1;
      pool.push(q);
    }
    asks.length = 0;
  };
  const shadows = R.shadowMap.enabled, auto = R.autoClear, sort = R.sortObjects;
  R.shadowMap.enabled = false;
  R.autoClear = false;
  const samples = [];
  for (let c = 0; c <= cells; c++) {
    if (c === cells) {
      samples.push(samples[0]);
      break;
    }
    into = new Uint8Array(M + cells);
    samples.push(into);
    const s = (c * L) / cells, f = track.frameAt(s, {}), i = track.indexAt(s), a = -track.wallL[i] + 0.4, b = track.wallR[i] - 0.4, n = Math.max(2, Math.ceil((b - a) / 7));
    for (let k = 0; k <= n; k++) {
      const d = a + ((b - a) * k) / n;
      for (const h of k % 2 ? [LOW + 0.8, 3, HIGH] : [LOW + 1.4, 4.6]) {
        cam.position.set(f.x + f.rx * d, f.y + h, f.z + f.rz * d);
        for (let q = 0; q < 4; q++) {
          const yaw = Math.atan2(f.tx, f.tz) + (q * Math.PI) / 2;
          cam.lookAt(cam.position.x + Math.sin(yaw), cam.position.y, cam.position.z + Math.cos(yaw));
          cam.updateMatrixWorld(true);
          R.setRenderTarget(rt);
          R.clear();
          boxes.visible = false;
          for (const t of list) {
            t.o.visible = t.hides;
            t.o.onBeforeRender = t.o.onAfterRender = none;
          }
          for (const m of mats.values()) m.depthWrite = true;
          R.render(scene, cam);
          boxes.visible = true;
          list.forEach((t, j) => {
            t.o.visible = !into[j];
            t.o.onBeforeRender = t.hook.before;
            t.o.onAfterRender = t.hook.after;
          });
          roads.forEach((m, j) => (m.visible = !into[M + j]));
          for (const m of mats.values()) m.depthWrite = false;
          R.render(scene, cam);
        }
        await drain();
      }
    }
    onCell?.(c, cells);
  }
  // all as it was
  for (const [o, m, x, y, cs] of undo) {
    o.material = m;
    o.onBeforeRender = x;
    o.onAfterRender = y;
    o.castShadow = cs;
  }
  for (const [o, v] of shown) o.visible = v;
  R.shadowMap.enabled = shadows;
  R.autoClear = auto;
  R.sortObjects = sort;
  R.setRenderTarget(null);
  home.add(content);
  for (const q of pool) gl.deleteQuery(q);
  rt.dispose();
  for (const m of mats.values()) m.dispose();

  // a cell's: from its own two ends and one more on either side
  const see = (k) => Uint8Array.from({ length: cells }, (_, c) => (samples[(c + cells - 1) % cells][k] | samples[c][k] | samples[(c + 1) % cells][k] | samples[(c + 2) % cells][k] ? 1 : 0));
  return pack(cells, list.map((t, k) => ({ ...t, see: see(k) })), Array.from({ length: cells }, (_, c) => {
    const own = Uint8Array.from({ length: cells }, (_, j) => see1(samples, cells, c, M + j));
    return own;
  }));
}
const see1 = (S, n, c, k) => (S[(c + n - 1) % n][k] | S[c][k] | S[(c + 1) % n][k] | S[(c + 2) % n][k] ? 1 : 0);

/** The file: how many cells; whose arithmetic; the pieces by name, corners and place, each with the cells it shows from; the road likewise. */
export function pack(cells, pieces, road) {
  const out = [];
  const u = (v) => {
    while (v > 127) {
      out.push((v % 128) | 128);
      v = Math.floor(v / 128);
    }
    out.push(v);
  };
  const z = (v) => u(v < 0 ? -v * 2 - 1 : v * 2);
  const runs = (see) => {
    const R = [];
    let at = 0;
    for (let c = 0; c < cells;) {
      if (!see[c]) {
        c++;
        continue;
      }
      let e = c;
      while (e < cells && see[e]) e++;
      R.push([c - at, e - c]);
      at = c = e;
    }
    u(R.length);
    for (const [a, b] of R) u(a), u(b);
  };
  u(cells);
  u(arithmetic());
  // (a piece that shows from everywhere and hides nothing need not be told of)
  const told = pieces.filter((t) => t.hides || t.see.some((v) => !v)), names = [...new Set(told.map((t) => t.o.name))];
  u(names.length);
  for (const n of names) {
    const b = new TextEncoder().encode(n);
    u(b.length);
    out.push(...b);
  }
  u(told.length);
  for (const t of told) {
    const [v, i] = count(t.o);
    u(names.indexOf(t.o.name));
    u(v);
    u(i);
    for (const q of [t.s.c.x, t.s.c.y, t.s.c.z]) z(Math.round(q));
    u(t.hides ? 1 : 0);
    runs(t.see);
  }
  for (const r of road) runs(r);
  return Uint8Array.from(out);
}
