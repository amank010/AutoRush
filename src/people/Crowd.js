import * as THREE from 'three';
import { peopleLib } from './People.js';
import { personMaterial, personDepthMaterial, packColor } from './material.js';
import { CLIPS, walkStep } from './clips.js';
import { MEN, WOMEN } from './faces.js';
import { mulberry32 } from '../world/textures.js';

/** Where each level of detail starts (m). */
const LOD_FAR = [15, 62, 300];
const LOD_FAR_LITE = [7, 34, 170];
const REPICK = 4; // m the camera moves before the people in view are chosen again
const REPICK_TURN = 0.985; // (the cosine of how far it turns first)
const TURN_SLACK = Math.sqrt(1 - REPICK_TURN * REPICK_TURN) * 1.15;
const LITE_SHARE = 0.55; // of the people a phone draws
// at night fewer people are out than in the morning or the evening (the user's call), all but
// those at work (a stall's seller, a traffic constable); in the rain nobody is (setMood)
const NIGHT_SHARE = 0.35;

const SKINS = ['#8a5a3c', '#a86f4c', '#6e4630', '#b97f58', '#7a4e34', '#94603f', '#c08a62'].map((c) => new THREE.Color(c));
const HAIRS = ['#15110f', '#15110f', '#2a1c14', '#15110f', '#1d1512', '#5e5a56'].map((c) => new THREE.Color(c));
// what people really wear: washed cottons, nothing out of a paint tin
const SHIRTS = ['#ece7dc', '#e6dfd0', '#d8cfc0', '#c9733a', '#4f7a55', '#54749e', '#a85a48', '#c9a85c', '#b98295', '#6f6390', '#3a3d47', '#8aa6bb'].map((c) => new THREE.Color(c));
const SAREES = ['#a8324a', '#c9743a', '#2f7f70', '#6b3a86', '#b98f33', '#2f5596', '#b95478', '#4a8650', '#8f2d2a'].map((c) => new THREE.Color(c));
const TROUSERS = ['#2c2f3c', '#3a3a46', '#4a4034', '#57524a', '#23262e', '#e4dfd2', '#6a5f4d'].map((c) => new THREE.Color(c));
const GREY = new THREE.Color('#9a958c');
const KHAKI = new THREE.Color('#a68a56');
const BELT = new THREE.Color('#2a1c12');
export const POLICE_CAP = new THREE.Color('#1c2740');
const POLRI_BROWN = new THREE.Color('#86684a');
const POLRI_DARK = new THREE.Color('#4e3c2a');
const POLRI_VEST = new THREE.Color('#d2f03a');

const MEN_BODIES = ['man_kurta', 'man_shirt', 'teen'];
const WOMEN_BODIES = ['saree', 'woman_kurta', 'woman_lehenga'];
// (Indian dress: nobody wears it in a city abroad, setCrowdStyle)
const INDIAN_DRESS = new Set(['man_kurta', 'saree', 'woman_kurta', 'woman_lehenga']);
const LONG_SKIRT = new Set(['saree', 'woman_lehenga']);
const SEATED = new Set(['stool', 'seat', 'chai']);
// (Indonesia's women: a hijab over a long tunic and trousers of one colour, People.js woman_hijab)
// (clearly cloth: no tone that could pass for skin)
const HIJAB_DRESS = ['#2f4f7a', '#7a3b52', '#3f6b5a', '#5a4a7a', '#1f2430', '#4a6a8a', '#6b6f3a', '#8a2f3a'].map((c) => new THREE.Color(c));
const HIJABS = ['#f2efe8', '#1f2430', '#c9a9a6', '#5b7fa6', '#d9c7a3', '#7a5a8a', '#2e6b4a', '#e8d5c8'].map((c) => new THREE.Color(c));
// faces abroad: no bindi on a woman's, no tilak on a man's (faces.js)
const FACES_WOMEN_ID = [9, 12, 15];
const FACES_MEN_ID = [0, 1, 2, 3, 4, 5, 6];
// Thailand's: T-shirts, polo shirts, blouses and trousers, brighter than India's washed cottons
const SKINS_TH = ['#c99a74', '#b9845c', '#d9ae88', '#a8734e', '#c08c64', '#e2bc98', '#cfa27c'].map((c) => new THREE.Color(c));
const HAIRS_TH = ['#120e0d', '#120e0d', '#1a1210', '#120e0d', '#2c1c14', '#3a2418', '#6a625c'].map((c) => new THREE.Color(c));
const SHIRTS_TH = ['#f2efe8', '#1f2430', '#c8202b', '#2f6fb2', '#efc23a', '#2e8a5a', '#e8836a', '#6a5aa8', '#8fb8d8', '#e9e2d0', '#30343c', '#d96a9a', '#f4f4f0', '#3f4650'].map((c) => new THREE.Color(c));
const TROUSERS_TH = ['#23262e', '#2f3b57', '#3d4c6b', '#57524a', '#1a1c22', '#7a7a72', '#b8ad94'].map((c) => new THREE.Color(c));
const FACES_MEN_TH = [2, 6, 2, 6, 1];
const RTP_KHAKI = new THREE.Color('#7d6a48');
const RTP_VEST = new THREE.Color('#c9e63a');
let STYLE = 'in';
/**
 * The country the crowds are dressed for: 'in' (India, every body), 'id'
 * (Indonesia: men in shirts and trousers, women in a hijab and a long dress;
 * no kurta, sari or lehenga, no bindi or tilak) or 'th' (Thailand: shirts,
 * blouses and trousers).
 */
export function setCrowdStyle(style) {
  STYLE = style;
}

/**
 * An animated crowd: everyone at once on the GPU. Each person is an instance of
 * one of the bodies at a level of detail for their distance, playing a clip from
 * the bone texture at their own phase, in their own colours and face. No per-frame
 * work on the CPU except choosing, every few metres, who's in view at what detail.
 */
export class Crowd {
  /**
   * Phones draw only some of the people (lite). Everyone still counts where they
   * stand, and the crowd rolls its own dice: online, every browser knocks down what a
   * friend's auto runs into on its own copy of the street, so what gets built round
   * people must come out the same on a phone as on a desktop.
   */
  constructor({ lite = false, seed = 4111 } = {}) {
    this.items = [];
    this.spots = []; // [x, z, y] of everyone, drawn or not
    this.lite = lite;
    this.rnd = mulberry32(seed);
    this.thin = mulberry32(seed + 1);
    this.share = 1; // of the people not at work, how many are out (setMood)
    this.atWork = true; // and whether those at work are
  }

  /**
   * Who's out, by the time of day and the weather (World._streetMood): in the
   * rain nobody, they've all taken shelter (the user's call); at night only some
   * (NIGHT_SHARE), though whoever is at work stays on. Only who's drawn changes:
   * everyone still has their place (spots), so the street is built the same.
   */
  setMood({ rain = false, night = false, nightShare = NIGHT_SHARE } = {}) {
    const share = rain ? 0 : night ? nightShare : 1;
    const atWork = !rain;
    if (share === this.share && atWork === this.atWork) return;
    this.share = share;
    this.atWork = atWork;
    this.lastCam?.set(1e9, 0, 0); // (who's in view is chosen again next frame)
  }

  /** Is this person out now (setMood)? Their own dice say who stays home at night. */
  out(it) {
    return it.work ? this.atWork : it.seed < this.share;
  }

  /**
   * opts: body (a key), clip (name), color (their clothes), bottom, trim, skin, hair,
   * face (atlas cell), speed (x the clip's own); work: they're at work there (a
   * stall's seller; the police always are), out at night too; walk: they go up and
   * down that many metres from here, the way they face, 0.2 m to one side going and to
   * the other coming back (clips.js WALK_TURN). The rest picked at random.
   * Returns the person, or null if a phone leaves this one out.
   */
  add(x, y, z, ry, s, opts) {
    this.spots.push([x, z, y]);
    // (a phone draws a share of them, but whoever is at work always: no cart or stall without its keeper)
    if (this.lite && this.thin() > LITE_SHARE && !opts.work) return null;
    const rnd = this.rnd;
    const pick = (a) => a[Math.floor(rnd() * a.length)];
    const police = opts.body === 'police';
    // (nobody's cloth is posed sitting on the ground but men's: skinned, a sari, a skirt or a long
    // kurta would part and tear over crossed legs)
    const abroad = STYLE !== 'in', thai = STYLE === 'th';
    const female = (opts.female ?? (opts.body ? WOMEN_BODIES.includes(opts.body) || opts.body === 'woman_hijab' || opts.body === 'woman_blouse' : rnd() < (thai ? 0.5 : 0.4))) && opts.clip !== 'sit' && opts.body !== 'police';
    const woman = thai ? 'woman_blouse' : 'woman_hijab';
    let body = opts.body || (female ? (abroad ? woman : pick(WOMEN_BODIES)) : pick(MEN_BODIES));
    if (abroad && INDIAN_DRESS.has(body)) body = female ? woman : rnd() < (thai ? 0.35 : 0.55) ? 'man_shirt' : 'teen';
    // (a sari or a lehenga parts over a full stride: whoever walks is in a kurta)
    if (opts.walk && LONG_SKIRT.has(body)) body = 'woman_kurta';
    // (and a kurta's skirt, cut for standing, juts out over a seat: whoever sits is in a sari)
    if (SEATED.has(opts.clip) && body === 'woman_kurta') body = 'saree';
    const hijab = body === 'woman_hijab';
    const dress = hijab ? (opts.color || pick(HIJAB_DRESS)) : null;
    const scarf = hijab ? pick(HIJABS) : null;
    // (a colour asked for is what they wear, a little dulled by the wash)
    const top = opts.color ? opts.color.clone().lerp(GREY, thai ? 0.08 : 0.2) : body === 'saree' || body === 'woman_lehenga' ? pick(SAREES) : pick(thai ? SHIRTS_TH : SHIRTS);
    const cloth = thai ? TROUSERS_TH : female ? SAREES : TROUSERS;
    this.items.push({
      x, y, z, ry, s, body,
      clip: opts.clip || 'idle',
      skin: opts.skin || pick(thai ? SKINS_TH : SKINS),
      hair: hijab ? scarf : opts.hair || pick(thai ? HAIRS_TH : HAIRS), // (under a hijab: the scarf's colour, should any show)
      // (abroad, Indonesia's police: the traffic police's hi-vis vest or Polri's brown, brown trousers)
      // (the Royal Thai Police: their dark khaki, a traffic man's vest over it)
      top: police ? (thai ? (rnd() < 0.5 ? RTP_VEST : RTP_KHAKI) : abroad ? (rnd() < 0.6 ? POLRI_VEST : POLRI_BROWN) : KHAKI) : hijab ? dress : top,
      bottom: police ? (thai ? RTP_KHAKI : abroad ? POLRI_DARK : KHAKI) : hijab ? dress.clone().multiplyScalar(0.86) : opts.bottom || pick(cloth),
      trim: police ? BELT : hijab ? scarf : opts.trim || (female && !thai ? pick(SAREES) : BELT),
      face: opts.face ?? (abroad ? (female ? pick(FACES_WOMEN_ID) : pick(thai ? FACES_MEN_TH : FACES_MEN_ID)) : female ? pick(WOMEN) : pick(MEN)),
      seed: police ? 0.55 + rnd() * 0.45 : rnd(), // (what their cloth is woven in, material.js: a uniform is plain)
      phase: rnd(),
      speed: (opts.speed ?? 1) * (0.85 + rnd() * 0.3),
      work: police || !!opts.work,
      walk: opts.walk || 0,
    });
    return this.items[this.items.length - 1];
  }

  /** Add the meshes to group; world gets the update hook. Everyone's position goes to world.people. */
  build(world, group) {
    for (const sp of this.spots) world.people.push(sp);
    const n = this.items.length;
    if (!n) return;
    const lib = peopleLib();
    this.far = world.lite ? LOD_FAR_LITE : LOD_FAR;
    const { mats, depths, time } = crowdMaterials(lib, world);
    // per person, once: the transform as a sphere and a matrix, the look as packed numbers
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const v = new THREE.Vector3();
    const sc = new THREE.Vector3();
    const UP = new THREE.Vector3(0, 1, 0);
    const counts = {};
    this.data = { matrix: new Float32Array(n * 16), colors: new Float32Array(n * 4), more: new Float32Array(n * 4), anim: new Float32Array(n * 4) };
    this.items.forEach((it, k) => {
      q.setFromAxisAngle(UP, it.ry);
      m4.compose(v.set(it.x, it.y, it.z), q, sc.setScalar(it.s));
      m4.toArray(this.data.matrix, k * 16);
      this.data.colors.set([packColor(it.skin), packColor(it.top), packColor(it.bottom), packColor(it.hair)], k * 4);
      this.data.more.set([packColor(it.trim), it.face, it.seed, it.walk / it.s], k * 4);
      // (a walker is looked for round the middle of their stretch)
      it.cx = it.x + (Math.sin(it.ry) * it.walk) / 2;
      it.cz = it.z + (Math.cos(it.ry) * it.walk) / 2;
      const clip = CLIPS[it.clip];
      this.data.anim.set([lib.rowOf[it.body][it.clip], walkStep(lib.bodies[it.body].rig), clip.speed * it.speed, it.phase], k * 4);
      counts[it.body] = (counts[it.body] || 0) + 1;
    });
    this.meshes = {};
    for (const key of Object.keys(counts)) {
      const cap = counts[key];
      this.meshes[key] = [0, 1, 2].map((l) => {
        const g = lib.bodies[key].lods[l];
        // (a geometry of its own for the per-instance attributes; the body's buffers are shared)
        const geo = new THREE.BufferGeometry();
        for (const k of Object.keys(g.attributes)) geo.setAttribute(k, g.attributes[k]);
        geo.setIndex(g.index);
        geo.setAttribute('iColors', new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage));
        geo.setAttribute('iMore', new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage));
        geo.setAttribute('iAnim', new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage));
        const im = new THREE.InstancedMesh(geo, mats[l], cap);
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        im.count = 0;
        im.visible = false;
        im.frustumCulled = false; // (pick() does it person by person)
        im.castShadow = l < 2 || !world.lite;
        im.receiveShadow = true;
        im.customDepthMaterial = depths[l === 2 ? 1 : 0];
        im.matrixAutoUpdate = false;
        im.name = 'crowd';
        group.add(im);
        return im;
      });
    }
    group.userData.geometries = [...(group.userData.geometries || []), ...Object.values(this.meshes).flat().map((m) => m.geometry)];
    // (a track can have several: the protest's, the pedestrians')
    world.crowdCount += n;
    world.crowds.push(this);
    this.world = world;
    this.lastCam = new THREE.Vector3(1e9, 0, 0);
    this.setMood({ rain: !!world.raining, night: world.presetName === 'night', nightShare: world.env?.nightCrowd });
    this.lastFwd = new THREE.Vector3();
    world.animated.push({
      update: (dt, t, camera) => {
        time.value = t;
        if (camera) this.pick(camera);
      },
    });
  }

  /**
   * One of everybody in the next frame drawn: their shaders (the shadow pass's
   * too, which nothing else builds) and buffers are ready before anyone is seen.
   */
  warm() {
    const D = this.data;
    for (const meshes of Object.values(this.meshes || {})) {
      for (const im of meshes) {
        im.count = 1;
        im.visible = true;
        for (let j = 0; j < 16; j++) im.instanceMatrix.array[j] = D.matrix[j];
        im.instanceMatrix.clearUpdateRanges();
        im.instanceMatrix.needsUpdate = true;
        const g = im.geometry.attributes;
        for (let j = 0; j < 4; j++) {
          g.iColors.array[j] = D.colors[j];
          g.iMore.array[j] = D.more[j];
          g.iAnim.array[j] = D.anim[j];
        }
        for (const a of ['iColors', 'iMore', 'iAnim']) {
          g[a].clearUpdateRanges();
          g[a].needsUpdate = true;
        }
      }
    }
    this.lastCam?.set(1e9, 0, 0);
  }

  /** Who is in view (or in the shadow map), and how close: fills each mesh's instance buffers. */
  pick(camera) {
    const cam = _cam.setFromMatrixPosition(camera.matrixWorld);
    camera.getWorldDirection(_fwd);
    if (cam.distanceToSquared(this.lastCam) < REPICK * REPICK && _fwd.dot(this.lastFwd) > REPICK_TURN) return;
    this.lastCam.copy(cam);
    this.lastFwd.copy(_fwd);
    _pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _view.setFromProjectionMatrix(_pm);
    const sun = this.world.sun;
    sun?.shadow?.camera.updateMatrixWorld();
    _pm2.multiplyMatrices(sun.shadow.camera.projectionMatrix, sun.shadow.camera.matrixWorldInverse);
    _shadow.setFromProjectionMatrix(_pm2);
    const [f0, f1, f2] = this.far;
    const D = this.data;
    const used = {};
    for (const key of Object.keys(this.meshes)) used[key] = [0, 0, 0];
    this.items.forEach((it, k) => {
      if (!this.out(it)) return; // (sheltering from the rain, or home for the night)
      const dx = it.cx - cam.x, dz = it.cz - cam.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > f2 * f2) return;
      _sph.center.set(it.cx, it.y + 0.9, it.cz);
      // (slack for the camera moving REPICK m, and for it turning as far as the
      // re-pick allows, ~10 degrees: that is wider the further off someone is;
      // a fixed slack let people at 50 m pop into view as the camera came round)
      _sph.radius = 1.3 * REPICK + Math.sqrt(d2) * TURN_SLACK + it.walk / 2;
      const inView = _view.intersectsSphere(_sph);
      _sph.radius = 1.5 + it.walk / 2;
      const inShadow = !inView && d2 < 120 * 120 && _shadow.intersectsSphere(_sph);
      if (!inView && !inShadow) return;
      const l = d2 < f0 * f0 ? 0 : d2 < f1 * f1 ? 1 : 2;
      const im = this.meshes[it.body][l];
      const i = used[it.body][l]++;
      const mm = im.instanceMatrix.array;
      for (let j = 0; j < 16; j++) mm[i * 16 + j] = D.matrix[k * 16 + j];
      const g = im.geometry.attributes;
      for (let j = 0; j < 4; j++) {
        g.iColors.array[i * 4 + j] = D.colors[k * 4 + j];
        g.iMore.array[i * 4 + j] = D.more[k * 4 + j];
        g.iAnim.array[i * 4 + j] = D.anim[k * 4 + j];
      }
    });
    for (const key of Object.keys(this.meshes)) {
      this.meshes[key].forEach((im, l) => {
        const c = used[key][l];
        im.count = c;
        im.visible = c > 0;
        if (!c) return;
        im.instanceMatrix.clearUpdateRanges();
        im.instanceMatrix.addUpdateRange(0, c * 16);
        im.instanceMatrix.needsUpdate = true;
        for (const a of ['iColors', 'iMore', 'iAnim']) {
          const at = im.geometry.attributes[a];
          at.clearUpdateRanges();
          at.addUpdateRange(0, c * 4);
          at.needsUpdate = true;
        }
      });
    }
  }
}

let shared = null;
/** One set for every crowd on every track: their shaders are kept, and a new city needn't build them again. */
function crowdMaterials(lib, world) {
  if (!shared) {
    const time = { value: 0 };
    shared = {
      time,
      mats: [0, 1, 2].map((l) => personMaterial({ far: l === 2, faces: lib.faces, bones: lib.bones, time })),
      depths: [personDepthMaterial({ far: false, bones: lib.bones, time }), personDepthMaterial({ far: true, bones: lib.bones, time })],
    };
  }
  for (const m of shared.mats) world.shared.add(m);
  return shared;
}

const _cam = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _pm = new THREE.Matrix4();
const _pm2 = new THREE.Matrix4();
const _view = new THREE.Frustum();
const _shadow = new THREE.Frustum();
const _sph = new THREE.Sphere();
