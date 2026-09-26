import * as THREE from 'three';

/**
 * Segmented speed gauge drawn on the road around the player's auto
 * (inspired by the ring in the design reference). The arc opens toward the
 * front; it fills from the front-left, around the back, to the front-right.
 */
export class SpeedRing {
  constructor() {
    this.uniforms = {
      fill: { value: 0 },
      boost: { value: 0 },
      time: { value: 0 },
      opacity: { value: 1 },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        varying vec2 vPos;
        void main() {
          vPos = position.xy;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float fill, boost, time, opacity;
        varying vec2 vPos;
        const float PI = 3.14159265;
        void main() {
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
          gl_FragColor = vec4(outc, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    this.mesh = new THREE.Mesh(new THREE.RingGeometry(1.85, 2.35, 128, 1), mat);
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.position.y = 0.06;
    this.mesh.renderOrder = 3;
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
}
