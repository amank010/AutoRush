import * as THREE from 'three';
import { WORLD_FX } from './materials.js';

/**
 * The way down into a metro station, as deep as the real ones. The ground the city stands on is solid,
 * so nothing can be built under it: a painted wall stood at the foot of the first steps, and read as
 * just that ("the metro entrances looks like plain image than proper depth", the user, 29 Dec 2026).
 * Now what is seen through the way in is worked out for every pixel (as the rooms behind the glass
 * are, gurugramNight.js): the line of sight goes on down past the real steps, along the walls and
 * under the ceiling, to the stairs and escalators running down 7 m, the hall at their foot and its
 * ticket gates, so all of it shifts and turns as one drives by.
 *
 * On what bounds it (delhiMetro.js: the shaft's walls, its ceiling, the opening at the foot of the real
 * steps; at Connaught Place the opening in the ground itself), corner by corner:
 *   uv: metres to the right of its middle, and up;  normal: the way it faces (out, towards the street);
 *   color: [z, half its width, zs]: metres in from the opening, and from the stairs' head to it.
 * A narrow one (under 2.2 m either side) is a Connaught Place stair, without escalators.
 */
export const SLOPE = 0.5526; // (the stairs' fall: the real steps', 1.05 m in 1.9)

const VERT = /* glsl */ `
  varying vec3 vWell, vWorld, vOut;
  varying vec2 vAt;
  #include <fog_pars_vertex>
  void main() {
    vWell = color;
    vAt = uv;
    vOut = normal;
    vWorld = position;
    vec4 mvPosition = viewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const FRAG = /* glsl */ `
  uniform float uDaylight;
  uniform vec3 uSunLit, uHemiLit;
  uniform sampler2D uSheet;
  uniform vec4 uTiles; // the tiled wall and its adverts on the painted sheet: x0, y0, width, height
  varying vec3 vWell, vWorld, vOut;
  varying vec2 vAt;
  #include <fog_pars_fragment>

  #define M ${SLOPE}
  #define PXL 0.0013 // (a pixel's width a metre off)

  // a stripe of half width h round 0, its edges as soft as a pixel (w)
  float bar(float d, float h, float w) { return 1.0 - smoothstep(h - w, h + w, abs(d)); }
  // the same, repeated: d counted in repeats; let go to its average before it is finer than a pixel
  float bars(float d, float h, float w) { float q = abs(fract(d) - 0.5); return mix(1.0 - smoothstep(h - w, h + w, q), 2.0 * h, clamp(w * 2.4 - 0.2, 0.0, 1.0)); }

  void main() {
    vec3 n = normalize(vOut), see = vWorld - cameraPosition;
    float far = length(see);
    see /= far;
    vec3 rd = vec3(see.x * n.z - see.z * n.x, see.y, -dot(see, n));
    vec3 ro = vec3(vAt, vWell.x) - rd * 0.02;
    float hw = vWell.y, zs = -vWell.z, wide = step(2.2, hw);
    float P = mix(0.13, 1.05, wide), H = mix(2.26, 4.72, wide);
    float ze = zs + mix(10.8, 13.6, wide), yH = P - M * (ze - zs); // the stairs' foot
    float zb = mix(1.1, 4.0, wide), yb = mix(1.5, 3.5, wide); // where the ceiling drops, and to what height
    float zc = zb + (yb - yH - 3.5) / M, zf = ze + 17.0;

    // ---- what the line of sight meets first
    float t = 1e4, id = 0.0;
    #define HIT(T, OK, ID) { float q = T; if (q > 0.0 && q < t && (OK)) { t = q; id = ID; } }
    HIT((sign(rd.x) * hw - ro.x) / rd.x, true, 1.0)
    HIT((zf - ro.z) / rd.z, true, 6.0)
    { float a = ro.y - P + M * (ro.z - zs), b = rd.y + M * rd.z; HIT(-a / b, b < 0.0 && ro.z + rd.z * q < ze && ro.z + rd.z * q > zs - 0.4, 2.0) }
    HIT((yH - ro.y) / rd.y, rd.y < 0.0 && ro.z + rd.z * q >= ze - 0.02, 3.0)
    HIT((H - ro.y) / rd.y, rd.y > 0.0 && ro.z + rd.z * q < zb, 4.0)
    HIT((zb - ro.z) / rd.z, ro.y + rd.y * q > yb, 5.0)
    { float a = ro.y - yb + M * (ro.z - zb), b = rd.y + M * rd.z; HIT(-a / b, b > 0.0 && ro.z + rd.z * q > zb && ro.z + rd.z * q < zc, 4.5) }
    HIT((yH + 3.5 - ro.y) / rd.y, rd.y > 0.0 && ro.z + rd.z * q >= zc, 4.7)
    // (the ticket gates across the hall)
    { float q = (ze + 4.0 - ro.z) / rd.z; vec3 h = ro + rd * q; if (q > 0.0 && q < t && h.y - yH < 1.05 && abs(fract(h.x / 0.95) - 0.5) < 0.17) { t = q; id = 7.0; } }

    vec3 h = ro + rd * t;
    float px = (far + t) * PXL, floorY = P - M * clamp(h.z - zs, 0.0, ze - zs), up = h.y - floorY;
    vec3 col = vec3(0.8), glow = vec3(0.0);
    float shade = 1.0;

    if (id < 1.5) {
      // the walls: big pale tiles, a terracotta dado, lit adverts, all running down with the stairs
      float w = px / max(abs(rd.x), 0.06), s = sign(h.x);
      vec2 uv = vec2(fract(-s * h.z / 6.3), up / 3.5);
      col = vec3(0.77, 0.72, 0.6) * (1.0 - 0.22 * max(bars(h.z / 0.9, 0.012, w / 0.9), bars(up / 0.68, 0.014, w / 0.68)));
      if (uv.y < 0.985 && h.z < ze) {
        vec2 g = vec2(w / 6.3, w / 3.5) * uTiles.zw;
        col = textureGrad(uSheet, uTiles.xy + clamp(uv, 0.012, 0.985) * uTiles.zw, vec2(g.x, 0.0), vec2(0.0, g.y)).rgb;
        // (the adverts are light boxes)
        float ad = step(0.34, uv.y) * step(uv.y, 0.8) * max(step(0.1, uv.x) * step(uv.x, 0.43), step(0.56, uv.x) * step(uv.x, 0.89));
        glow = col * ad * 0.42;
      } else if (h.z >= ze) col *= mix(1.0, 0.5, bar(up - 0.5, 0.5, w));
      // a steel handrail along it, and the dark it throws under itself
      col = mix(col, vec3(0.5, 0.52, 0.53), bar(up - 0.9, 0.028, w));
      col *= 1.0 - 0.3 * bar(up - 0.8, 0.05, w + 0.03);
      shade = 0.86 * (0.62 + 0.38 * smoothstep(0.0, 0.7, up));
      if (h.z < zb) shade *= 0.8 + 0.2 * smoothstep(0.0, 0.8, H - h.y);
    } else if (id < 2.5) {
      // the stairs, from above: each tread, darker into the corner under the last, a yellow edge
      float s = (h.z - zs) / 0.2714, w = px / max(-(rd.y + M * rd.z), 0.05) / 0.2714, f = fract(s);
      float keep = 1.0 - clamp(w * 1.6 - 0.3, 0.0, 1.0);
      col = vec3(0.4, 0.4, 0.385) * mix(0.86, 0.62 + 0.5 * f, keep);
      float yel = mix(0.17, smoothstep(0.83 - w, 0.83 + w, f), keep);
      if (wide > 0.5 && abs(h.x) < 1.66) {
        // (the escalators' own, grooved steel between black skirts)
        float e = abs(abs(h.x) - 0.83);
        col = e < 0.52 ? vec3(0.17, 0.18, 0.185) * mix(0.9, 0.55 + 0.6 * f, keep) : vec3(0.07);
        yel *= e < 0.52 ? 0.62 : 0.0;
      }
      col = mix(col, vec3(0.72, 0.47, 0.03), yel);
      shade = 0.8 * (0.6 + 0.4 * smoothstep(0.0, 0.8, hw - abs(h.x)));
    } else if (id < 3.5) {
      // the hall's floor: polished granite, the yellow strip for a blind person's cane
      float w = px / max(-rd.y, 0.04);
      col = vec3(0.46, 0.43, 0.38) * (1.0 - 0.16 * max(bars(h.x / 1.2, 0.012, w / 1.2), bars(h.z / 1.2, 0.012, w / 1.2)));
      col = mix(col, vec3(0.72, 0.47, 0.03), bar(h.x, 0.16, w));
      glow = vec3(0.03);
    } else if (id < 4.9) {
      // the ceiling: white panels, strips of light in it one after another down the shaft
      float slope = step(4.4, id) * step(id, 4.6), w = px / max(abs(rd.y + slope * M * rd.z), 0.05);
      float row = wide > 0.5 ? min(abs(h.x), abs(abs(h.x) - hw * 0.62)) : h.x;
      col = vec3(0.8, 0.79, 0.74) * (1.0 - 0.14 * max(bars(h.x / 1.2, 0.012, w / 1.2), bars(h.z / 1.05, 0.012, w / 1.05)));
      float lamp = bar(row, 0.12, w) * bars(h.z / 2.1, 0.36, w / 2.1);
      glow = vec3(1.0, 0.96, 0.86) * lamp * 2.1;
      shade = 0.92;
      // (coming down with the stairs, a beam across it between the lamps)
      if (slope > 0.5) shade *= 1.0 - 0.38 * bars((h.z - 1.05) / 2.1, 0.07, w / 2.1);
    } else if (id < 5.5) {
      // the wall over the drop, and the board on it: blue, the roundel's red, an arrow down
      float w = px / max(abs(rd.z), 0.1), k = wide > 0.5 ? 1.0 : 0.42;
      col = vec3(0.7, 0.66, 0.56);
      vec2 b = vec2(h.x, h.y - yb - mix(0.36, 0.62, wide)) / k;
      float on = bar(b.x, 2.7, w / k) * bar(b.y, 0.4, w / k);
      vec3 sign = vec3(0.012, 0.05, 0.24);
      sign = mix(sign, vec3(0.9), bar(b.x, 1.15, w / k) * max(bar(b.y - 0.12, 0.07, w / k), bar(b.y + 0.14, 0.045, w / k)));
      vec2 r = b - vec2(-2.1, 0.0);
      sign = mix(sign, vec3(0.9), 1.0 - smoothstep(0.29 - w, 0.29 + w, length(r)));
      sign = mix(sign, vec3(0.62, 0.02, 0.03), 1.0 - smoothstep(0.23 - w, 0.23 + w, length(r)));
      vec2 a = b - vec2(2.1, 0.0);
      sign = mix(sign, vec3(0.9), max(bar(a.x, 0.05, w / k) * bar(a.y - 0.03, 0.2, w / k), a.y < -0.02 && a.y > -0.27 ? bar(a.x, max(0.0, (a.y + 0.27) * 0.85), w / k) : 0.0));
      col = mix(col, sign, on);
      glow = sign * on * 0.7;
      shade = 0.6 + 0.3 * smoothstep(0.0, 0.8, H - h.y);
    } else if (id < 6.5) {
      // the hall's far wall: a train standing beyond it, its windows lit
      float w = px / max(rd.z, 0.1), y = h.y - yH;
      col = mix(vec3(0.62, 0.6, 0.54), vec3(0.5, 0.54, 0.56), bar(y - 1.55, 1.05, w));
      col = mix(col, vec3(0.75, 0.5, 0.03), bar(y - 0.86, 0.13, w));
      glow = vec3(0.95, 0.86, 0.62) * bar(y - 1.65, 0.38, w) * bars(h.x / 2.2, 0.27, w / 2.2) * 0.9;
    } else {
      float y = h.y - yH;
      col = vec3(0.32, 0.34, 0.36);
      glow = vec3(0.02, 0.8, 0.16) * bar(y - 0.84, 0.09, px) * bar((fract(h.x / 0.95) - 0.5) * 0.95, 0.08, px);
    }

    // ---- the lights: strips along the ceiling, falling off down the shaft to the bright hall; the day a few metres in
    float in_ = max(h.z - zs, 0.0), hall = smoothstep(ze - 3.0, ze + 1.5, h.z);
    float lit = (0.5 + 0.05 * cos(h.z * 2.992)) * mix(mix(1.0, 0.36, smoothstep(1.0, 11.0, in_)), 0.95, hall);
    vec3 day = (uHemiLit * 0.3 + uSunLit * 0.1) * exp(-in_ / 2.6);
    vec3 light = vec3(1.0, 0.94, 0.82) * lit + day;
    vec3 c = col * light * shade + glow * mix(0.86, 1.0, hall);

    // ---- what stands in the way of it: the escalators' glass and black handrails, a rail down the middle; people going down
    #ifndef LITE
    if (wide > 0.5) {
      for (int i = 0; i < 4; i++) {
        float x0 = i == 0 ? -1.52 : i == 1 ? -0.14 : i == 2 ? 0.14 : 1.52, q = (x0 - ro.x) / rd.x;
        if (!(q > 0.0) || q > t) continue;
        vec3 r = ro + rd * q;
        if (r.z < 0.0 || r.z > ze + 0.8) continue;
        float y = r.y - (P - M * clamp(r.z - zs, 0.0, ze - zs)), w = (far + q) * PXL / max(abs(rd.x), 0.05);
        c = mix(c, vec3(0.3, 0.33, 0.34) * light, 0.3 * step(0.0, y) * step(y, 0.88));
        c = mix(c, vec3(0.016), max(bar(y - 0.92, 0.05, w), 0.85 * bar(y - 0.1, 0.1, w)));
      }
    }
    for (int i = 0; i < 5; i++) {
      vec4 who = i == 0 ? vec4(-0.83, 1.6, 0.0, 0.0) : i == 1 ? vec4(0.83, 3.3, 1.0, 0.0) : i == 2 ? vec4(-hw * 0.66, 2.6, 2.0, 0.0) : i == 3 ? vec4(hw * 0.62, 5.0, 3.0, 0.0) : vec4(-0.83, 5.4, 4.0, 0.0);
      if (wide < 0.5) who.x *= i == 2 ? -0.5 : 0.45;
      float q = (who.y - ro.z) / rd.z;
      if (!(q > 0.0) || q > t) continue;
      vec3 r = ro + rd * q;
      float y = r.y - (P - M * clamp(who.y - zs, 0.0, ze - zs)) + 0.06, x = abs(r.x - who.x), w = (far + q) * PXL + 0.012;
      float girth = y < 0.8 ? 0.13 + 0.03 * y : y < 1.36 ? 0.235 : max(0.0, 0.235 - (y - 1.36) * 1.6);
      float body = y < 0.0 ? 0.0 : max(y > 1.5 ? 0.0 : 1.0 - smoothstep(girth - w, girth + w, x), 1.0 - smoothstep(0.105 - w, 0.105 + w, length(vec2(x, y - 1.6))));
      vec3 cloth = y > 1.46 ? vec3(0.035, 0.025, 0.02) : y < 0.8 ? vec3(0.06, 0.065, 0.09) : who.z < 0.5 ? vec3(0.42, 0.09, 0.06) : who.z < 1.5 ? vec3(0.5, 0.5, 0.46) : who.z < 2.5 ? vec3(0.08, 0.2, 0.36) : who.z < 3.5 ? vec3(0.5, 0.33, 0.06) : vec3(0.12, 0.26, 0.17);
      c = mix(c, cloth * light * (0.85 + 0.3 * smoothstep(0.9, 1.4, y)), body);
    }
    #endif

    gl_FragColor = vec4(c * WELL_K, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

/** The material of what bounds the shaft. sheet: the painted sheet's texture; tiles: its metro_wall cell. */
export function wellMaterial(sheet, tiles, lite) {
  const [x0, y0, x1, y1] = tiles.uv;
  return Object.assign(new THREE.ShaderMaterial({
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uDaylight: WORLD_FX.uDaylight, uSunLit: WORLD_FX.uSunLit, uHemiLit: WORLD_FX.uHemiLit,
      uSheet: { value: sheet }, uTiles: { value: new THREE.Vector4(x0, y0, x1 - x0, y1 - y0) },
    },
    defines: { WELL_K: '1.0', ...(lite ? { LITE: 1 } : {}) },
    vertexShader: VERT, fragmentShader: FRAG, fog: true, vertexColors: true, side: THREE.DoubleSide,
  }), { name: 'metroWell' });
}

/**
 * One face of it, on a Stand (bangkokShapes.js): its corners [u, y, o] in the gate's own frame. foot: the
 * opening's o; hw: half its width; run: metres from the stairs' head to it.
 */
export function wellFace(S, corners, { foot, hw, run }) {
  const B = S.B('well'), n = S.n(0, 0, 1), i = B.count;
  B.note();
  for (const [u, y, o] of corners) {
    B.pos.push(...S.p(u, y, o));
    B.nor.push(...n);
    B.uv.push(u, y);
    B.col.push(foot - o, hw, run);
  }
  B.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
}
