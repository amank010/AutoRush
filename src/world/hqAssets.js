import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { paintWorld, RAMP_SOFT } from './materials.js';
import barrierUrl from './models/hq/barrier.glb?url';
import lampUrl from './models/hq/lamp.glb?url';
import shutter1Url from './models/hq/shutter1.glb?url';
import shutter2Url from './models/hq/shutter2.glb?url';
import trunkUrl from './models/hq/jacaranda_trunk.glb?url';
import frondsUrl from './models/hq/fronds.webp?url';
import airconUrl from './models/hq/aircon.glb?url';
import plantUrl from './models/hq/plant.glb?url';
import benchUrl from './models/hq/bench.glb?url';
import barrier2Url from './models/hq/barrier2.glb?url';
import utilityUrl from './models/hq/utilitybox.glb?url';
import pole1Url from './models/hq/pole1.glb?url';
import pole3Url from './models/hq/pole3.glb?url';
import trashUrl from './models/hq/trashcan.glb?url';
import barrelUrl from './models/hq/barrel.glb?url';

/**
 * The realistic assets (the user's GraphicUpgrade pack, Poly Haven, CC0) every
 * city drawn for realism uses (world/looks.js; first built for Bandung),
 * for the high-quality build only (not phones: World.buildTrack): a concrete
 * Jersey barrier, the Victorian street lamp, two roller shutters (each plain
 * and sprayed), a jacaranda's trunk and its fronds (the trembesi's stand-ins:
 * the same feathery bipinnate leaves), six wall surfaces (concrete and
 * plaster: albedo and normal, a world-space detail on the buildings, see
 * materials.js); and the second pack (2026-12-04): the street's own things
 * (AC units plain and rusted, a potted plant, a bench, a taller barrier, a
 * utility cabinet, two electricity poles, bins plain and rusted, an oil drum)
 * and the ground's surfaces (asphalt, brick pavers, concrete slabs, a worn
 * concrete yard). Converted from the .blend files to small GLBs and 1K
 * textures (scripts in the session's scratchpad; sources in
 * Racing Game/GraphicUpgrade).
 *
 * Each model comes back as one geometry (its parts' geometry groups, in
 * order) and the maps its parts had, to be drawn with the world's own
 * materials (lit as the city is: the sky, the occlusion, the wet).
 */

const WALL_NAMES = ['concrete_layers_02', 'concrete_slab_wall_02', 'concrete_wall_001', 'concrete_wall_004', 'concrete_wall_007', 'plaster_brick_pattern', 'asphalt_02', 'pavement_03', 'concrete_tiles_02', 'concrete_floor_damaged_01', 'checkered_pavement_tiles', 'corrugated_iron_03'];
// (only the surfaces in use: a glob ships every file it matches; the pack's other surfaces, the
// setts, roof tiles and floor tiles, wait in the GraphicUpgrade folder unused. The sheet iron: the
// metal's surface, posts and rails, 2026-12-05)
const wallUrls = import.meta.glob('./models/hq/{concrete_layers_02,concrete_slab_wall_02,concrete_wall_001,concrete_wall_004,concrete_wall_007,plaster_brick_pattern,asphalt_02,pavement_03,concrete_tiles_02,concrete_floor_damaged_01,checkered_pavement_tiles,corrugated_iron_03}_{diff,nor}.jpg', { query: '?url', import: 'default', eager: true });
// (the snow pack, 2026-12-05: fresh snow's surface; Manali only, fetched with it)
const snowUrls = import.meta.glob('./models/hq/snow_01_{diff,nor}.jpg', { query: '?url', import: 'default', eager: true });
// (the user's event pack, 2026-12-11, Poly Haven CC0: cracked concrete for Doom City's road and ruins,
// grey setts for its pavements; the Doomsday event's only, fetched with Doom City)
const eventUrls = import.meta.glob('./models/hq/{cracked_concrete,cobblestone_floor_04}_{diff,nor}.jpg', { query: '?url', import: 'default', eager: true });

let loading = null;
export function loadHqAssets(renderer) {
  loading ||= (async () => {
    const gl = new GLTFLoader();
    const tl = new THREE.TextureLoader();
    const aniso = Math.min(8, renderer?.capabilities?.getMaxAnisotropy?.() || 4);
    const model = async (url) => {
      const g = await gl.loadAsync(url);
      g.scene.updateMatrixWorld(true);
      const parts = [];
      g.scene.traverse((o) => {
        if (!o.isMesh) return;
        const geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
        for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k);
        parts.push({ name: o.name, material: o.material, geo });
      });
      return parts;
    };
    // (a model's parts merged into one geometry, a group each, and their maps by part)
    const merged = (parts) => ({
      geo: mergeGeometries(parts.map((p) => (p.geo.index ? p.geo.toNonIndexed() : p.geo)), true),
      maps: parts.map((p) => ({ name: p.material.name, map: p.material.map, normalMap: p.material.normalMap, opacity: p.material.opacity, transparent: p.material.transparent, alphaTest: p.material.alphaTest, side: p.material.side })),
    });
    // (a street thing, or one of a file's variants: its own origin the middle of its foot, or of its
    // back for what hangs on a wall (back: the face towards -z); its size)
    const prop = (parts, back = false) => {
      const m = merged(parts);
      m.geo.computeBoundingBox();
      const bb = m.geo.boundingBox;
      m.geo.translate(-(bb.min.x + bb.max.x) / 2, back ? 0 : -bb.min.y, back ? -bb.min.z : -(bb.min.z + bb.max.z) / 2);
      m.geo.computeBoundingBox();
      m.size = m.geo.boundingBox.getSize(new THREE.Vector3());
      return m;
    };
    const split = (parts, re) => [parts.filter((p) => !re.test(p.material.name)), parts.filter((p) => re.test(p.material.name))];
    const tex = (url, srgb) =>
      tl.loadAsync(url).then((t) => {
        t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = aniso;
        return t;
      });
    const [barrier, lamp, shutter1, shutter2, trunk, fronds, aircon, plant, bench, barrier2, utility, pole1, pole3, trash, barrel] = await Promise.all([
      model(barrierUrl), model(lampUrl), model(shutter1Url), model(shutter2Url), model(trunkUrl), loadImage(frondsUrl),
      model(airconUrl), model(plantUrl), model(benchUrl), model(barrier2Url), model(utilityUrl), model(pole1Url), model(pole3Url), model(trashUrl), model(barrelUrl),
    ]);
    const walls = {};
    await Promise.all(
      WALL_NAMES.map(async (name) => {
        const [diff, nor] = await Promise.all([tex(wallUrls[`./models/hq/${name}_diff.jpg`], true), tex(wallUrls[`./models/hq/${name}_nor.jpg`], false)]);
        walls[name] = { diff, nor, mean: meanColour(diff.image) };
      })
    );
    return {
      barrier: merged(barrier),
      lamp: merged(lamp),
      // (each file: the plain one and its sprayed twin)
      shutters: [...shutter1, ...shutter2].map((p) => {
        const geo = p.geo;
        geo.computeBoundingBox();
        const bb = geo.boundingBox;
        // (its own origin: the middle of its foot, its back on the wall)
        geo.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -bb.min.z);
        geo.computeBoundingBox();
        return { geo, map: p.material.map, normalMap: p.material.normalMap, graffiti: /graffiti/.test(p.name), size: geo.boundingBox.getSize(new THREE.Vector3()) };
      }),
      trunk: { geo: trunk[0].geo, map: trunk[0].material.map, normalMap: trunk[0].material.normalMap },
      fronds,
      walls,
      props: {
        // (each AC unit's back on the wall; plain and rusted)
        aircon: split(aircon, /rusted/).map((p) => prop(p, true)),
        plant: prop(plant),
        bench: prop(bench),
        barrier2: prop(barrier2),
        utility: prop(utility),
        poles: [pole1, pole3].map((p) => poleOf(prop(p))),
        trash: split(trash, /rust/).map((p) => prop(p)),
        barrel: prop(barrel),
      },
    };
  })().catch((e) => {
    console.warn('High-quality assets did not load; the city is drawn without them', e);
    loading = null;
    return null;
  });
  return loading;
}

let snowLoading = null;
/** The snow surface (Manali's high-quality build): { snow_01: { diff, nor, mean } }, or null. */
export function loadSnowSurfaces(renderer) {
  snowLoading ||= (async () => {
    const tl = new THREE.TextureLoader();
    const aniso = Math.min(8, renderer?.capabilities?.getMaxAnisotropy?.() || 4);
    const tex = (url, srgb) =>
      tl.loadAsync(url).then((t) => {
        t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = aniso;
        return t;
      });
    const out = {};
    for (const name of ['snow_01']) {
      const [diff, nor] = await Promise.all([tex(snowUrls[`./models/hq/${name}_diff.jpg`], true), tex(snowUrls[`./models/hq/${name}_nor.jpg`], false)]);
      out[name] = { diff, nor, mean: meanColour(diff.image) };
    }
    return out;
  })().catch((e) => {
    console.warn('Snow surfaces did not load', e);
    snowLoading = null;
    return null;
  });
  return snowLoading;
}

let eventLoading = null;
/** The Doomsday event's surfaces: { cracked_concrete, cobblestone_floor_04: { diff, nor, mean } }, or null. */
export function loadEventSurfaces(renderer) {
  eventLoading ||= (async () => {
    const tl = new THREE.TextureLoader();
    const aniso = Math.min(8, renderer?.capabilities?.getMaxAnisotropy?.() || 4);
    const tex = (url, srgb) =>
      tl.loadAsync(url).then((t) => {
        t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = aniso;
        return t;
      });
    const out = {};
    for (const name of ['cracked_concrete', 'cobblestone_floor_04']) {
      const [diff, nor] = await Promise.all([tex(eventUrls[`./models/hq/${name}_diff.jpg`], true), tex(eventUrls[`./models/hq/${name}_nor.jpg`], false)]);
      out[name] = { diff, nor, mean: meanColour(diff.image) };
    }
    return out;
  })().catch((e) => {
    console.warn('Event surfaces did not load', e);
    eventLoading = null;
    return null;
  });
  return eventLoading;
}

/** A real model's maps, drawn with the world's own lighting (the sky, the occlusion, the wet). */
export function modelMaterial(maps, opts = {}) {
  const cut = maps?.alphaTest > 0 || maps?.transparent ? { alphaTest: Math.max(0.4, maps.alphaTest || 0), side: THREE.DoubleSide } : {};
  return paintWorld(new THREE.MeshToonMaterial({ map: maps?.map || null, normalMap: maps?.normalMap || null, gradientMap: RAMP_SOFT, ...cut, ...opts }), { paint: 0.12, grime: 0.5 });
}

/** An electricity pole: where its top cross-arm is (its height, its half-length along x), for the wires. */
function poleOf(m) {
  const pos = m.geo.attributes.position;
  let armY = 0, armX = 0;
  for (let i = 0; i < pos.count; i++) {
    const x = Math.abs(pos.getX(i));
    if (x > 0.4) {
      armY = Math.max(armY, pos.getY(i));
      armX = Math.max(armX, x);
    }
  }
  // (a drop wire hangs off one end further out: the arm itself is 0.6 m each way)
  m.arm = { y: armY, x: Math.min(armX, 0.6) };
  return m;
}

const PROP_MATS = new WeakMap();
const CELL = 70; // (metres: a block of the city's things, culled as one)
/**
 * One of the street things at each [x, y, z, ry, s] (s: its scale, 1 if left out), its parts' own
 * maps (the model's geometry groups): a draw for each 70 m block of the city, so the blocks out of
 * view are skipped, and none drawn past `cut` metres ahead (World._cullFogged: a bin or an AC unit
 * is a few pixels there). Returns a group of them, or null.
 */
export function propInstances(m, list, name, shadow = true, cut = 150) {
  if (!list.length) return null;
  if (!PROP_MATS.has(m)) PROP_MATS.set(m, m.maps.map((mp) => modelMaterial(mp)));
  const cells = new Map();
  for (const it of list) {
    const k = Math.floor(it[0] / CELL) + ',' + Math.floor(it[2] / CELL);
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k).push(it);
  }
  const group = new THREE.Group();
  group.name = name;
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), V = new THREE.Vector3(), S = new THREE.Vector3();
  for (const items of cells.values()) {
    const im = new THREE.InstancedMesh(m.geo, PROP_MATS.get(m), items.length);
    items.forEach(([x, y, z, ry, s = 1], k) => im.setMatrixAt(k, M.compose(V.set(x, y, z), Q.setFromAxisAngle(Y, ry), S.set(s, s, s))));
    im.computeBoundingSphere();
    im.castShadow = shadow;
    im.receiveShadow = true;
    im.name = name;
    // (static: World._collectStatics culls it by its block's bounds and the cut)
    im.matrixAutoUpdate = false;
    im.userData.cut = cut;
    group.add(im);
  }
  return group;
}

/** The concrete barrier at each [x, y, z, ry] (its length along its own x), one draw. */
let BARRIER_MAT = null;
export function barrierInstances(lib, list) {
  if (!list.length) return null;
  BARRIER_MAT ||= modelMaterial(lib.barrier.maps[0]);
  const im = new THREE.InstancedMesh(lib.barrier.geo, BARRIER_MAT, list.length);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), V = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1);
  list.forEach(([x, y, z, ry], k) => im.setMatrixAt(k, M.compose(V.set(x, y, z), Q.setFromAxisAngle(Y, ry), S)));
  im.castShadow = im.receiveShadow = true;
  im.name = 'concreteBarriers';
  return im;
}

function loadImage(url) {
  return new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = rej;
    im.src = url;
  });
}

/** A texture's average colour, linear (what its detail is measured against: the wall's own colour stays). */
function meanColour(image) {
  const c = document.createElement('canvas');
  c.width = c.height = 16;
  const g = c.getContext('2d');
  g.drawImage(image, 0, 0, 16, 16);
  const d = g.getImageData(0, 0, 16, 16).data;
  const lin = (v) => Math.pow(v / 255, 2.2);
  let r = 0, gg = 0, b = 0;
  for (let i = 0; i < d.length; i += 4) {
    r += lin(d[i]);
    gg += lin(d[i + 1]);
    b += lin(d[i + 2]);
  }
  const n = d.length / 4;
  return new THREE.Vector3(r / n, gg / n, b / n);
}
