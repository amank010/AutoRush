import * as THREE from 'three';

/**
 * What keeps the rain off (2026-12-05, the user: "the rain should be minimal
 * when the auto is under a bridge or under some metro structure"): the height
 * of whatever is overhead round the camera, seen from straight above (a depth
 * map of the city's built things: the metro's viaducts and stations, the
 * flyovers, an underpass's roof, a tunnel's mountain, the gantries; never the
 * trees, the people, the autos, nor the sky). Rain falls all but straight
 * down, so a drop below the top of what is over its spot is in its shelter and
 * isn't drawn, and no splash rises on the road there (the road under it stays
 * wet, as it would: water runs in from the open).
 *
 * A 160 m square at 256 x 256 (0.63 m to a texel), drawn again only when the
 * camera has gone 30 m from where it was drawn round (the rain's box is 56 m
 * across), or the city changed: a depth-only draw of what's near, a fraction of
 * a millisecond, a couple of times a second at speed.
 */
const SIZE = 160;
const RES = 256;
const MOVE = 30;
const UP = 150; // m above the camera the map is drawn from
const DEEP = 420; // m it reaches down

// (left out: what isn't a roof over the road, or would flutter in and out of the map)
const SKIP = /vegetation|crowd|people|flags|grass|tuft|bush|lightPool|glow|halo|rain|snow/i;

export class RainCover {
  constructor() {
    this.rt = null;
    this.cam = new THREE.OrthographicCamera(-SIZE / 2, SIZE / 2, SIZE / 2, -SIZE / 2, 0.5, DEEP);
    // (looking straight down: its x is the world's x, its up the world's -z)
    this.cam.rotation.set(-Math.PI / 2, 0, 0);
    this.scene = new THREE.Scene();
    this.scene.overrideMaterial = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
    this.at = new THREE.Vector3(Infinity, 0, Infinity);
    this.content = null;
    this.hidden = null;
    // the shaders' view of it: its texture, its square (min x, min z, size), the height its depth counts down from and how far
    this.uniforms = {
      uCover: { value: null },
      uCoverBox: { value: new THREE.Vector4(0, 0, SIZE, 0) },
      uCoverY: { value: new THREE.Vector2(0, 0) },
    };
  }

  /** Forget the map (a new city: drawn again on the next update). */
  reset() {
    this.at.set(Infinity, 0, Infinity);
    this.content = null;
    this.hidden = null;
    this.uniforms.uCoverY.value.set(0, 0);
  }

  /** Keep the map round the camera (content: the city's group, World.content). */
  update(renderer, camera, content) {
    if (!renderer || !content) return;
    const p = camera.position;
    if (content === this.content && Math.hypot(p.x - this.at.x, p.z - this.at.z) < MOVE && Math.abs(p.y - this.at.y) < 20) return;
    if (content !== this.content) {
      this.content = content;
      // (what to leave out of it, found once per city)
      this.hidden = [];
      content.traverse((o) => {
        if (o === content) return;
        if (SKIP.test(o.name) || o.isPoints || o.isSprite || o.isLine || o.isSkinnedMesh) this.hidden.push(o);
      });
    }
    if (!this.rt) {
      this.rt = new THREE.WebGLRenderTarget(RES, RES, { depthBuffer: true });
      this.rt.depthTexture = new THREE.DepthTexture(RES, RES);
      this.uniforms.uCover.value = this.rt.depthTexture;
    }
    this.at.copy(p);
    const cam = this.cam;
    cam.position.set(p.x, p.y + UP, p.z);
    cam.updateMatrixWorld(true);
    const was = this.hidden.map((o) => o.visible);
    for (const o of this.hidden) o.visible = false;
    // (the city lent to a scene of its own for the draw: the main scene's lights and
    // fog stay out of it, and so no shader of the real frame is rebuilt)
    const parent = content.parent;
    this.scene.add(content);
    const prevRt = renderer.getRenderTarget();
    const prevAuto = renderer.autoClear;
    const prevShadow = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.autoClear = true;
    renderer.setRenderTarget(this.rt);
    renderer.clear(true, true, false);
    renderer.render(this.scene, cam);
    renderer.setRenderTarget(prevRt);
    renderer.autoClear = prevAuto;
    renderer.shadowMap.autoUpdate = prevShadow;
    parent?.add(content);
    this.hidden.forEach((o, k) => (o.visible = was[k]));
    this.uniforms.uCoverBox.value.set(p.x - SIZE / 2, p.z - SIZE / 2, SIZE, 0);
    this.uniforms.uCoverY.value.set(p.y + UP, DEEP);
  }
}

/**
 * GLSL: the height of what's overhead at a world point's spot (the top of it; far below
 * the world where nothing is). With the uniforms above.
 */
export const COVER_GLSL = /* glsl */ `
  uniform sampler2D uCover;
  uniform vec4 uCoverBox;
  uniform vec2 uCoverY;
  float coverAt(vec2 xz) {
    if (uCoverY.y <= 0.0) return -1e6;
    vec2 uv = vec2((xz.x - uCoverBox.x) / uCoverBox.z, 1.0 - (xz.y - uCoverBox.y) / uCoverBox.z);
    if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return -1e6;
    float d = texture2D(uCover, uv).x;
    if (d >= 0.9999) return -1e6;
    return uCoverY.x - (0.5 + d * (uCoverY.y - 0.5));
  }
`;
