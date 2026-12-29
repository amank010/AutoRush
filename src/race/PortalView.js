import * as THREE from 'three';
import { setAutoSelfLight, autoSelfLightNow } from '../vehicles/autoModel.js';

/**
 * The next world seen live through Dr. D's portal (race/BossGate.js), and the
 * crossing into it with nothing on the screen changing (the user, 12 Dec, of
 * the round before's crossing, a held picture and a flash: "make it full
 * smooth and with no flash ... as if the track next to the portal is
 * connected with this track ... without any gap and without any other color
 * change in between").
 *
 *  - The worlds past the portals are built ahead behind the race's loading
 *    screen (World.buildParked), each with its own sky, its own shade map and
 *    its light and shared surfaces captured as its preset left them.
 *  - Each frame the window is in view, the next world is drawn from where the
 *    camera would be there: the camera carried by M, the move from this
 *    world's portal to the next one's entry (PORTAL_ENTRY m down its road),
 *    into a scene of its own holding that world, its sky, the lights (their
 *    light and the shared materials' surfaces set as that world has them for
 *    the pass, World.lookOf, this world's put back after), the ground, the
 *    autos (the player's carried by M, Dr. D's once in, down that road as far
 *    as he is past the portal here) and the smoke and sparks (carried by M).
 *    That pass goes through the whole of PostFX, graded as that world is, into
 *    a picture of its own (only the part where the window is: a scissor).
 *  - The window (BossGate) marks where it shows (alpha below 0) and PostFX
 *    puts that finished picture's pixel there.
 *  - At the crossing (Game._riftSwap, the camera at the window's plane) the
 *    player's auto, the chase camera and the motion blur's memory are carried
 *    by the same M, Dr. D comes out where he was drawn, the parked world goes
 *    up with its own sky and shade map: the next frame is the last one's.
 *
 * Single player, the Doomsday event only (removed with it: race/doomsday.js).
 */

/** m down the next world's road where a portal comes out (clear of its start line's gantry). */
export const PORTAL_ENTRY = 30;

// the post's look a pass takes from its world (Game.postLookOf), the rest kept as the frame has it
const POST_KEYS = ['bloomStrength', 'threshold', 'exposure', 'outlineStrength', 'vignette', 'saturation', 'contrast', 'warm', 'dof', 'ao', 'shafts', 'hazeDensity', 'lampAir', 'lampHue', 'mist', 'mistTop', 'mistBase', 'sharpen'];
const POST_VECS = ['sunDir', 'sunColor', 'hazeColor', 'hazeSun', 'mistColor', 'gradeShadow', 'gradeLight'];
const HEAD_KEYS = ['intensity', 'distance', 'angle', 'penumbra', 'decay'];

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _fa = {};
const _fb = {};
const UP = new THREE.Vector3(0, 1, 0);

export class PortalView {
  constructor(game) {
    this.game = game;
    this.scene = new THREE.Scene();
    this.scene.name = 'portal-view';
    this.scene.fog = new THREE.FogExp2(0x000000, 0.001);
    this.camera = new THREE.PerspectiveCamera();
    // (the finished picture: what PostFX would have put on the screen)
    this.rt = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
    // what lives in this world's coordinates and goes through with M: the smoke, the sparks, the headlight's pool
    this.carried = new THREE.Group();
    this.carried.name = 'portal-carried';
    this.carried.matrixAutoUpdate = false;
    this.scene.add(this.carried);
    this.M = new THREE.Matrix4();
    this.dYaw = 0;
    this.gt = null; // (Dr. D's gate it was aimed for)
    this.snap = null; // (the parked world through it)
    this.view = {}; // (the motion blur's memory of this view: PostFX.saveView)
    this._main = {};
    this._cur = {};
    this._post = { head: {} };
    this._dest = null;
    this._held = [];
    this._poses = [];
    this._riders = [];
  }

  /** The move from the gate's foot here to the next world's entry: M, its turn dYaw. */
  aim(gt) {
    const g = this.game;
    this.gt = gt;
    this.snap = gt ? g.world.parkedFor(gt.to) : null;
    this.view = {};
    this._dest = null;
    if (!this.snap) return false;
    const root = gt.gate.root;
    const tr = this.snap.state.track;
    const e = tr.frameAt(tr.wrapS(PORTAL_ENTRY), _fb);
    this.dYaw = e.heading - root.rotation.y;
    this.M.makeTranslation(-root.position.x, -root.position.y, -root.position.z)
      .premultiply(_m.makeRotationY(this.dYaw))
      .premultiply(_m.makeTranslation(e.x, e.y, e.z));
    // the next world's grading and headlight, as Game.onPreset would set them there
    this._dest = g.postLookOf(this.snap.preset, this.snap.state.env);
    return true;
  }

  /**
   * Draw the next world for this frame if the window is in view: its finished picture's texture
   * (for PostFX.setPortal), or null. dt: the frame's.
   */
  render(dt) {
    const g = this.game;
    const gt = g.boss?.gate;
    const gate = gt?.gate;
    if (!gate || gt.through || g.state !== 'race' || !gate.win.visible || !g.world.parkedFor(gt.to)) {
      gate?.setLive(null);
      return null;
    }
    if (gt !== this.gt || !this.snap) this.aim(gt);
    if (!this.snap) return null;
    const cam = g.camera;
    const post = g.post;
    cam.updateMatrixWorld();
    const short = gate.cameraShort(cam);
    const W = post.rtScene.width;
    const H = post.rtScene.height;
    const rect = short > 0 ? gate.screenRect(cam, W, H) : null;
    if (!rect) {
      gate.setLive(null);
      return null;
    }
    if (this.rt.width !== W || this.rt.height !== H) this.rt.setSize(W, H);
    // the camera there: this one carried by M (near the window, cut short so little of that world's
    // road behind its entry gets in)
    const pc = this.camera;
    pc.fov = cam.fov;
    pc.aspect = cam.aspect;
    pc.zoom = cam.zoom;
    pc.far = cam.far;
    pc.near = Math.max(cam.near, Math.min(40, short * 0.5));
    // (the lens as this one's, shifted or not: the menu's showroom shifts it, setViewOffset)
    pc.view = cam.view?.enabled ? { ...cam.view } : null;
    pc.filmOffset = cam.filmOffset;
    pc.updateProjectionMatrix();
    _m.multiplyMatrices(this.M, cam.matrixWorld);
    _m.decompose(pc.position, pc.quaternion, pc.scale);
    pc.updateMatrixWorld(true);
    try {
      this._enter(dt, pc);
      post.saveView(this._main);
      post.loadView(this.view);
      post.render(this.scene, pc, dt, { target: this.rt, rect });
      // (the speed ring round the auto: over the picture against its scene's depth, which past
      // the window is the window's own on the screen: drawn here, on that world's road)
      g.speedRing?.draw(g.renderer, pc, post, this.rt);
      post.saveView(this.view);
      post.loadView(this._main);
    } finally {
      this._leave();
    }
    gate.setLive(this.rt.texture);
    return this.rt.texture;
  }

  /** Everything set as the next world has it for its pass (put back by _leave). */
  _enter(dt, pc) {
    const g = this.game;
    const w = g.world;
    const snap = this.snap;
    const post = g.post;
    const pp = post.params;
    // its light and surfaces on the shared lights and materials, this world's kept to put back
    w.lookOf(snap, pc, this._cur);
    this.scene.fog.color.copy(snap.look.fogCol);
    this.scene.fog.density = snap.look.fogK;
    // its grading; none of this world's flash or lightning
    const sv = this._post;
    const d = this._dest;
    for (const k of POST_KEYS) {
      sv[k] = pp[k];
      if (d[k] !== undefined) pp[k] = d[k];
    }
    for (const k of POST_VECS) {
      (sv[k] ||= pp[k].clone()).copy(pp[k]);
      pp[k].copy(d[k]);
    }
    sv.flash = pp.flash;
    sv.lightning = pp.lightning;
    sv.sea = pp.sea;
    sv.portal = post.compMat.uniforms.tPortal.value;
    pp.flash = pp.lightning = pp.sea = 0;
    post.setPortal(null);
    const hl = g.headlight;
    if (hl) {
      for (const k of HEAD_KEYS) {
        sv.head[k] = hl[k];
        if (d.head[k] !== undefined) hl[k] = d.head[k];
      }
    }
    sv.selfLight = autoSelfLightNow();
    setAutoSelfLight(d.selfLight);
    // (only that world: another put by and left in this scene (warm) drew over it, the third
    // world's flyover and planet through the first portal, its sky for this one's)
    const keep = [this.carried, snap.state.content, snap.sky.mesh, snap.sky.skyline.group];
    for (let i = this.scene.children.length - 1; i >= 0; i--) {
      const o = this.scene.children[i];
      if (!keep.includes(o)) this.scene.remove(o);
    }
    // the lights, the ground and the headlight's rig over for the pass
    const held = this._held;
    held.length = 0;
    const take = (o, into = this.scene) => {
      if (!o) return;
      held.push(o, o.parent);
      into.add(o);
    };
    take(w.hemi);
    take(w.sun);
    take(w.sun.target);
    take(w.ground);
    // (that world, and its sky, live in this scene while they're put by)
    if (snap.state.content.parent !== this.scene) this.scene.add(snap.state.content);
    if (snap.sky.mesh.parent !== this.scene) this.scene.add(snap.sky.mesh, snap.sky.skyline.group);
    snap.sky.update(dt, pc);
    for (const a of snap.state.animated || []) a.update(dt, w.time, pc);
    // the autos: the player's carried by M; Dr. D's, once he's in, down that world's road as far
    // as he is past the portal here (its turns aren't this one's)
    const poses = this._poses;
    poses.length = 0;
    const p = g.player;
    const boss = g.boss;
    const pose = (root) => {
      poses.push(root, root.position.clone(), root.quaternion.clone(), root.visible);
    };
    this.carried.matrix.copy(this.M);
    this.carried.matrixWorldNeedsUpdate = true;
    for (const v of [p, boss?.v]) {
      if (!v?.model?.root || v.crash) continue;
      const root = v.model.root;
      pose(root);
      if (v === boss?.v && this.gt.in) this._down(v, root);
      else {
        root.position.applyMatrix4(this.M);
        root.quaternion.premultiply(_q.setFromAxisAngle(UP, this.dYaw));
      }
      take(root);
    }
    // the headlight follows the player's auto (where it is drawn now)
    if (g.headRig) {
      take(g.headRig);
      g._followHeadlight();
    }
    // the sun's shadow round the player's auto there
    (sv.sunPos ||= new THREE.Vector3()).copy(w.sun.position);
    (sv.sunAt ||= new THREE.Vector3()).copy(w.sun.target.position);
    w.aimSun(p ? _v.copy(p.renderPos).applyMatrix4(this.M) : pc.position);
    w.sun.target.updateMatrixWorld();
    // the smoke, the sparks, the flames and the headlight's pool: carried by M
    for (const o of this._carriedFx()) take(o, this.carried);
    // (no motion blur on the autos riding with the camera: their boxes where they're drawn)
    const rs = this._riders;
    rs.length = 0;
    for (const r of g._riders || []) {
      const o = (this._riderPool ||= []);
      const q = (o[rs.length] ||= {});
      Object.assign(q, r);
      _v.set(r.x, r.y, r.z).applyMatrix4(this.M);
      q.x = _v.x;
      q.y = _v.y;
      q.z = _v.z;
      q.h = r.h + this.dYaw;
      rs.push(q);
    }
    post.setCameraRiders(rs, pc);
  }

  /** Dr. D's auto down the next world's road: as far past its entry, as far across and as high off it, at the same angle to it. */
  _down(v, root) {
    const tr = this.game.track;
    const dest = this.snap.state.track;
    const past = tr.deltaS(this.gt.s, v.proj.s);
    tr.frameAt(v.proj.s, _fa);
    dest.frameAt(dest.wrapS(PORTAL_ENTRY + past), _fb);
    const dx = root.position.x - _fa.x;
    const dz = root.position.z - _fa.z;
    const along = dx * Math.sin(_fa.heading) + dz * Math.cos(_fa.heading);
    const across = dx * _fa.rx + dz * _fa.rz;
    const up = root.position.y - _fa.y;
    root.position.set(_fb.x + Math.sin(_fb.heading) * along + _fb.rx * across, _fb.y + up, _fb.z + Math.cos(_fb.heading) * along + _fb.rz * across);
    root.quaternion.premultiply(_q.setFromAxisAngle(UP, _fb.heading - _fa.heading));
    root.visible = true;
  }

  /** What draws in this world's coordinates and goes through with M (the Particles' pools, the headlight's pool). */
  _carriedFx() {
    const g = this.game;
    const list = (this._fx ||= []);
    list.length = 0;
    for (const v of Object.values(g.particles || {})) {
      if (v?.points?.isObject3D) list.push(v.points);
      else if (v?.mesh?.isObject3D) list.push(v.mesh);
    }
    if (g.beam?.mesh) list.push(g.beam.mesh);
    return list;
  }

  /** Everything back as this world has it. */
  _leave() {
    const g = this.game;
    const w = g.world;
    const post = g.post;
    const pp = post.params;
    const sv = this._post;
    const held = this._held;
    for (let i = held.length - 2; i >= 0; i -= 2) held[i + 1] ? held[i + 1].add(held[i]) : held[i].parent?.remove(held[i]);
    held.length = 0;
    const poses = this._poses;
    for (let i = 0; i < poses.length; i += 4) {
      const root = poses[i];
      root.position.copy(poses[i + 1]);
      root.quaternion.copy(poses[i + 2]);
      root.visible = poses[i + 3];
    }
    poses.length = 0;
    if (g.headRig) g._followHeadlight();
    if (sv.sunPos) {
      w.sun.position.copy(sv.sunPos);
      w.sun.target.position.copy(sv.sunAt);
    }
    w.applyLook(this._cur);
    for (const k of POST_KEYS) if (sv[k] !== undefined) pp[k] = sv[k];
    for (const k of POST_VECS) if (sv[k]) pp[k].copy(sv[k]);
    if (sv.flash !== undefined) {
      pp.flash = sv.flash;
      pp.lightning = sv.lightning;
      pp.sea = sv.sea;
      post.setPortal(sv.portal);
    }
    const hl = g.headlight;
    if (hl) for (const k of HEAD_KEYS) if (sv.head[k] !== undefined) hl[k] = sv.head[k];
    if (sv.selfLight !== undefined) setAutoSelfLight(sv.selfLight);
    post.setCameraRiders(g._riders || [], g.camera);
  }

  /**
   * The crossing's move for Dr. D (Game._riftSwap): where he comes out, as he was drawn through
   * the window: { s, d, dHeading } on the next world's road (dHeading: his angle to the road).
   */
  bossOut(v) {
    const tr = this.game.track;
    const past = tr.deltaS(this.gt.s, v.proj.s);
    tr.frameAt(v.proj.s, _fa);
    return { s: PORTAL_ENTRY + past, d: v.proj.d, dHeading: v.heading - _fa.heading };
  }

  /**
   * Ready the passes (the loading screen's warm-up, Game.loadTrack): each world put by drawn
   * once through it from its entry, so its first frame through a window costs no more than any.
   */
  warm() {
    const g = this.game;
    const w = g.world;
    if (!w.parked?.size) return;
    const pc = this.camera;
    const saved = { gt: this.gt, snap: this.snap };
    for (const snap of w.parked.values()) {
      const tr = snap.state.track;
      const e = tr.frameAt(tr.wrapS(PORTAL_ENTRY - 6), _fb);
      pc.copy(g.camera);
      pc.view = null;
      pc.updateProjectionMatrix();
      pc.position.set(e.x, e.y + 2.4, e.z);
      pc.lookAt(e.x + Math.sin(e.heading) * 20, e.y + 1.5, e.z + Math.cos(e.heading) * 20);
      pc.updateMatrixWorld(true);
      this.snap = snap;
      this.gt = { in: false, s: 0 };
      this.M.identity();
      this.dYaw = 0;
      this._dest = g.postLookOf(snap.preset, snap.state.env);
      try {
        this._enter(0, pc);
        g.renderer.compile(this.scene, pc);
        g.post.saveView(this._main);
        g.post.render(this.scene, pc, 0, { target: this.rt });
        g.post.loadView(this._main);
      } catch (e) {
        console.warn('portal warm-up', e);
      } finally {
        this._leave();
        // (put by again, out of this scene: a window shows only its own world)
        this.scene.remove(snap.state.content, snap.sky.mesh, snap.sky.skyline.group);
      }
    }
    this.gt = saved.gt;
    this.snap = saved.snap;
    this.view = {};
    this._dest = null;
  }
}
