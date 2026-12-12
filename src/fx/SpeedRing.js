import * as THREE from 'three';

const vertexShader = /* glsl */ `
  varying vec2 vPos;
  void main() {
    vPos = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/** The gauge itself: ring(): its colour (linear, bright) and how much of it there is here. */
const ringChunk = /* glsl */ `
  uniform float fill, boost, time, opacity;
  varying vec2 vPos;
  const float PI = 3.14159265;
  vec4 ring() {
    // local +Y points backward after the ring is laid flat; the gap faces forward (-Y)
    float ang = atan(vPos.y, vPos.x);               // -PI..PI, 0 = auto's left
    float a = mod(ang + PI * 0.5, 2.0 * PI);        // 0 at the front, increasing toward the left
    float gap = 0.7;                                // radians left open at the front
    float t = (a - gap * 0.5) / (2.0 * PI - gap);   // 0..1 along the arc
    if (t < 0.0 || t > 1.0) discard;
    float r = length(vPos);
    float edge = smoothstep(1.9, 1.96, r) * (1.0 - smoothstep(2.26, 2.32, r));
    // segment gaps
    float seg = fract(t * 28.0);
    float segMask = smoothstep(0.0, 0.08, seg) * (1.0 - smoothstep(0.86, 0.94, seg));
    vec3 cLow = vec3(0.25, 1.0, 0.55);
    vec3 cMid = vec3(1.0, 0.9, 0.2);
    vec3 cHigh = vec3(1.0, 0.25, 0.4);
    vec3 col = t < 0.55 ? mix(cLow, cMid, t / 0.55) : mix(cMid, cHigh, (t - 0.55) / 0.45);
    col = mix(col, vec3(0.25, 0.9, 1.0), boost);
    float on = step(t, fill);
    vec3 off = vec3(1.0, 0.75, 0.85) * 0.35;
    vec3 outc = mix(off, col * (2.2 + boost * 1.5 + 0.4 * sin(time * 12.0) * boost), on);
    float alpha = edge * segMask * mix(0.28, 0.95, on) * opacity;
    return vec4(outc, alpha);
  }
  // (over the picture, which the bloom has already been through: the glow it gave the lit segments)
  vec4 glow() {
    float ang = atan(vPos.y, vPos.x);
    float a = mod(ang + PI * 0.5, 2.0 * PI);
    float t = (a - 0.35) / (2.0 * PI - 0.7);
    if (t < 0.0 || t > fill + 0.03) return vec4(0.0);
    float r = length(vPos);
    float d = max(0.0, abs(r - 2.11) - 0.2);
    vec3 cLow = vec3(0.25, 1.0, 0.55);
    vec3 cMid = vec3(1.0, 0.9, 0.2);
    vec3 cHigh = vec3(1.0, 0.25, 0.4);
    vec3 col = t < 0.55 ? mix(cLow, cMid, t / 0.55) : mix(cMid, cHigh, (t - 0.55) / 0.45);
    col = mix(col, vec3(0.25, 0.9, 1.0), boost);
    return vec4(col, exp(-d * d / 0.018) * (0.5 + 0.25 * boost) * (1.0 - smoothstep(fill - 0.03, fill + 0.03, t)) * opacity);
  }
`;

/**
 * Segmented speed gauge drawn on the road around the player's auto
 * (inspired by the ring in the design reference). The arc opens toward the
 * front; it fills from the front-left, around the back, to the front-right.
 *
 * With the post-processing on (PostFX), it's drawn over the finished picture
 * (draw), not in the scene: the shutter's motion blur smears the road round
 * the auto, and the gauge on it with it (the user, 10 Dec 2026: "i am seeing
 * the ground bar of speed in blurred motion"). It still goes behind the auto
 * (the scene's depth), and gets the picture's exposure and tone curve.
 */
export class SpeedRing {
  constructor() {
    this.uniforms = {
      fill: { value: 0 },
      boost: { value: 0 },
      time: { value: 0 },
      opacity: { value: 1 },
    };
    const geo = new THREE.RingGeometry(1.85, 2.35, 128, 1);
    // in the scene (no post-processing): where it lies, and what's drawn when there's no PostFX
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader,
      fragmentShader: /* glsl */ `
        ${ringChunk}
        void main() {
          gl_FragColor = ring();
        }
      `,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.position.y = 0.06;
    this.mesh.renderOrder = 3;

    // over the finished picture: the same ring, where the one in the scene is
    this.overUniforms = {
      ...this.uniforms,
      tDepth: { value: null },
      res: { value: new THREE.Vector2(1, 1) },
      near: { value: 0.1 },
      far: { value: 1000 },
      exposure: { value: 1 },
    };
    const over = new THREE.ShaderMaterial({
      uniforms: this.overUniforms,
      vertexShader,
      fragmentShader: /* glsl */ `
        ${ringChunk}
        uniform sampler2D tDepth;
        uniform vec2 res;
        uniform float near, far, exposure;
        float viewZ(float d) { return near * far / (far - d * (far - near)); }
        vec3 aces(vec3 x) {
          const float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
          return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
        }
        vec3 toSRGB(vec3 c) {
          return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
        }
        void main() {
          // (anything in front of it, the auto above all, hides it as it would in the scene)
          if (viewZ(texture2D(tDepth, gl_FragCoord.xy / res).x) < viewZ(gl_FragCoord.z) - 0.3) discard;
          vec4 h = glow();
          float r = length(vPos);
          vec4 c = r > 1.88 && r < 2.34 ? ring() : vec4(0.0); // (ring() throws away the gap at the front)
          // the segments a touch under the scene's brightness, or the tone curve bleaches them white
          vec3 core = toSRGB(aces(c.rgb * exposure * 0.45));
          vec3 halo = toSRGB(aces(h.rgb * exposure * 0.8));
          float a = c.a + h.a * (1.0 - c.a);
          if (a < 0.002) discard;
          gl_FragColor = vec4((core * c.a + halo * h.a * (1.0 - c.a)) / a, a);
        }
      `,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    // (wider than the ring: room for its glow)
    this.top = new THREE.Mesh(new THREE.RingGeometry(1.55, 2.67, 128, 1), over);
    this.top.matrixAutoUpdate = false;
    this.top.frustumCulled = false;
    this.overlay = new THREE.Scene();
    this.overlay.add(this.top);
    this._res = new THREE.Vector2();
  }

  attach(root) {
    root.add(this.mesh);
  }

  update(dt, speedRatio, boost) {
    const u = this.uniforms;
    u.fill.value += (THREE.MathUtils.clamp(speedRatio, 0, 1) - u.fill.value) * Math.min(1, dt * 10);
    u.boost.value += ((boost ? 1 : 0) - u.boost.value) * Math.min(1, dt * 6);
    u.time.value += dt;
  }

  /**
   * Once the frame's picture is on the screen (PostFX.render): the ring over it,
   * where it lies in the scene. Without PostFX the scene draws it, as before.
   * target: a picture of the screen's size to draw it on instead (Dr. D's portal's,
   * race/PortalView.js: past the window, the auto's ring is on the next world's road).
   */
  draw(renderer, camera, post, target = null) {
    const over = !!post?.enabled && !!post.rtScene?.depthTexture;
    this.mesh.material.visible = !over;
    if (!over || !this.mesh.parent) return;
    // (only over a depth the scene pass has drawn at the screen's size: after a resize three.js
    // frees it, and reading it before the pass sets it up again makes it at the old size, which
    // the pass can't resize: an incomplete framebuffer and a black picture. The browser tests'
    // checkpointRendering skips the pass between their shots.)
    const rt = post.rtScene;
    if (rt.depthTexture.image.width !== rt.width || rt.depthTexture.image.height !== rt.height) return;
    for (let o = this.mesh; o; o = o.parent) if (!o.visible) return; // (hidden, or the auto it's on is)
    this.mesh.updateWorldMatrix(true, false);
    this.top.matrix.copy(this.mesh.matrixWorld);
    this.top.matrixWorldNeedsUpdate = true;
    const u = this.overUniforms;
    u.tDepth.value = post.rtScene.depthTexture;
    if (target) u.res.value.set(target.width, target.height);
    else u.res.value.copy(renderer.getDrawingBufferSize(this._res));
    u.near.value = camera.near;
    u.far.value = camera.far;
    u.exposure.value = post.params?.exposure ?? 1;
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(target);
    renderer.render(this.overlay, camera);
    if (target) renderer.setRenderTarget(null);
    renderer.autoClear = auto;
  }
}
