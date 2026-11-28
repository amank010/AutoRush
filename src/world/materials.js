import * as THREE from 'three';
import {
  roadTexture,
  curbTexture,
  paverTexture,
  grassTexture,
  groundTexture,
  glassFacade,
  concreteFacade,
  shopFacade,
  colonialFacade,
  sandstoneFacade,
  brickFacade,
  decoFacade,
  gothicFacade,
  slabTexture,
  glowTexture,
  blobTexture,
  lampPoolTexture,
  checkerTexture,
  brushTexture,
} from './textures.js';

/** Stepped lighting ramp for the cel-shaded look. */
export function gradientMap(values) {
  const data = new Uint8Array(values.length * 4);
  values.forEach((v, i) => {
    const c = Math.round(v * 255);
    data.set([c, c, c, 255], i * 4);
  });
  const t = new THREE.DataTexture(data, values.length, 1, THREE.RGBAFormat);
  t.minFilter = THREE.NearestFilter;
  t.magFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

export const RAMP_HARD = gradientMap([0.32, 0.62, 1.0]); // vehicles: crisp comic bands

// The world's ramp: five painterly bands, or (by daylight, see
// setWorldLight) a smooth falloff from the shade into full sun. Both live in
// one 20-texel texture so switching never reallocates it; the stepped one is
// each band repeated, which samples exactly like the 5-texel original.
const BANDS = [0.3, 0.42, 0.58, 0.78, 1.0];
const RAMP_RES = 20;
const rampValues = (smooth) =>
  Array.from({ length: RAMP_RES }, (_, i) => {
    if (!smooth) return BANDS[Math.floor((i * BANDS.length) / RAMP_RES)];
    const ndl = ((i + 0.5) / RAMP_RES) * 2 - 1; // the toon lookup is n.l * 0.5 + 0.5
    return 0.3 + 0.7 * Math.pow(Math.min(1, Math.max(0, (ndl + 0.08) / 1.08)), 0.85);
  });
export const RAMP_SOFT = gradientMap(rampValues(false)); // world: painterly

/** Daylight realism on or off: smooth shading on the world, less brush paint. */
export function setWorldLight(smooth, paint = 1) {
  WORLD_FX.uPaintMul.value = paint;
  if (RAMP_SOFT.userData.smooth === smooth) return;
  RAMP_SOFT.userData.smooth = smooth;
  rampValues(smooth).forEach((v, i) => RAMP_SOFT.image.data.fill(Math.round(v * 255), i * 4, i * 4 + 3));
  RAMP_SOFT.minFilter = RAMP_SOFT.magFilter = smooth ? THREE.LinearFilter : THREE.NearestFilter;
  RAMP_SOFT.needsUpdate = true;
}

/**
 * Shadow-map materials for instanced shadow casters (customDepthMaterial).
 * three.js draws every other caster with one shared depth material, and each
 * switch of that material between instanced and plain meshes sends it back
 * through the shader lookup, allocating as it goes, several times a frame.
 * Instance colours count as a switch too, hence two of them.
 */
export const INSTANCED_DEPTH = new THREE.MeshDepthMaterial(); // with instanceColor
export const INSTANCED_DEPTH_PLAIN = new THREE.MeshDepthMaterial(); // without

/**
 * Uniforms shared by every "painted" world material. World updates them
 * (wetness when it rains, the sky colour that wet ground reflects).
 */
export const WORLD_FX = {
  uPaintMul: { value: 1 }, // scales every material's brush paint (daylight realism: less)
  uBrush: { value: null },
  uWet: { value: 0 },
  // fresh snow falling (a snowy track, set to rain: World.setRain): it settles on what faces up
  uSnow: { value: 0 },
  uSea: { value: 0 }, // 1 where the city has a sea (world/mumbai.js): PostFX mirrors it
  uSkyRefl: { value: new THREE.Color('#f7a879') },
  uSkyTex: { value: null }, // the painted dome (world/sky.js), for what reflects it
  uSunDirW: { value: new THREE.Vector3(0, 1, 0) },
  uDaylight: { value: 1 }, // 1 by day, 0 at night: how dim a room looks from the street
  // the city's ambient occlusion (world/cityAmbient.js): black until a city's map is drawn
  uCityAO: { value: new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1) },
  uCityBox: { value: new THREE.Vector4(0, 0, 1, 1) },
};
WORLD_FX.uCityAO.value.needsUpdate = true;

/** How much ambient light gets to height y at (x, z): r, g the shade, b how tall what casts it. */
const CITY_AO = /* glsl */ `
  uniform sampler2D uCityAO;
  uniform vec4 uCityBox;
  float cityAO(vec3 p) {
    vec3 m = textureLod(uCityAO, (p.xz - uCityBox.xy) * uCityBox.zw, 0.0).rgb;
    float fall = 1.0 - smoothstep(0.0, clamp(m.b * 58.0, 2.5, 14.0), p.y);
    return 1.0 - max(m.r * 0.62, m.g * 0.5) * fall;
  }
`;

/**
 * A vehicle or a person takes the city's ambient occlusion where it stands: one
 * look-up a vertex, so an auto dims going under a flyover as the road does.
 */
export function withCityAO(mat) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, r) => {
    prev.call(mat, shader, r);
    shader.uniforms.uCityAO = WORLD_FX.uCityAO;
    shader.uniforms.uCityBox = WORLD_FX.uCityBox;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${CITY_AO}\nvarying float vCityAO;`)
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vCityAO = cityAO((modelMatrix * instanceMatrix[3]).xyz);
        #else
          vCityAO = cityAO(modelMatrix[3].xyz);
        #endif`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vCityAO;')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectDiffuse *= vCityAO;');
  };
  return mat;
}

/**
 * Facades, built in layers the way real ones are: the wall's surface; the
 * window set back behind it, with a reveal that catches light and drops a
 * shadow on the glass; and behind the glass an actual room, every one different,
 * seen in true perspective from wherever the camera is. All of it worked out per
 * pixel from where the view ray goes, so a flat wall has real depth at no cost in
 * triangles.
 *  cols, rows: windows per texture tile;
 *  x0..x1, y0..y1: the opening in its cell (v up), x2..x3: a second one in the same cell;
 *  depth: how far back the glass sits (m); rooms: show a room behind it (else the painted glass, reflecting);
 *  reveal: the reveal's colour; frame: the window frame's; tint: the glass takes the building's tint;
 *  minRow: rows below this have no windows (the shop floor).
 */
const RELIEF = {
  glass: { cols: 4, rows: 4, x0: 0.03, x1: 0.97, y0: 0.2, y1: 0.975, depth: 0.2, rooms: 1, reveal: '#b7bcc4', frame: '#2b2f38', tint: 1 },
  concrete: { cols: 4, rows: 4, x0: 0.18, x1: 0.82, y0: 0.28, y1: 0.8, depth: 0.32, rooms: 1, reveal: '#c9c0b0', frame: '#e9e6df', tint: 0 },
  shop: { cols: 2, rows: 3, x0: 0.12, x1: 0.44, x2: 0.58, x3: 0.9, y0: 0.32, y1: 0.78, depth: 0.28, rooms: 1, reveal: '#b9ad9c', frame: '#d6cfc2', minRow: 1, tint: 0 },
  colonial: { cols: 4, rows: 3, x0: 0.28, x1: 0.72, y0: 0.2, y1: 0.8, depth: 0.42, rooms: 0, reveal: '#d9d4c6', frame: '#efece4', tint: 0 },
  sandstone: { cols: 4, rows: 4, x0: 0.24, x1: 0.76, y0: 0.22, y1: 0.84, depth: 0.45, rooms: 0, reveal: '#c9a97c', frame: '#7a5a3a', tint: 0 },
  // Marine Drive's Art Deco: wide steel-framed windows set well back
  deco: { cols: 4, rows: 3, x0: 0.1, x1: 0.9, y0: 0.16, y1: 0.82, depth: 0.5, rooms: 1, reveal: '#d9d0bf', frame: '#2c3035', tint: 0 },
  // Bombay Gothic: the paired lancets under their arch, deep in the stone
  gothic: { cols: 4, rows: 3, x0: 0.2, x1: 0.8, y0: 0.06, y1: 0.66, depth: 0.42, rooms: 0, reveal: '#8f8470', frame: '#4f453a', tint: 0 },
};

const RELIEF_PARS = /* glsl */ `
  uniform vec4 uRCell;  // cols, rows, depth, rooms
  uniform vec4 uRWin;   // x0, x1, y0, y1
  uniform vec3 uRWin2;  // x2, x3, the lowest row with windows
  uniform vec3 uRReveal;
  uniform vec3 uRFrame;
  uniform float uRTint;
  uniform sampler2D uSkyTex;
  uniform vec3 uSunDirW;
  uniform float uDaylight;
  vec3 reliefEmit = vec3(0.0);
  float reliefOn = 0.0;
  float rHash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
  vec3 domeLookup(vec3 r) {
    float alt = asin(clamp(r.y, -1.0, 1.0));
    vec2 uv = vec2(atan(r.x, r.z) / 6.2831853 + 0.5, pow(clamp((alt + 0.12) / 1.6908, 0.0, 1.0), 0.625));
    return textureLod(uSkyTex, uv, 0.0).rgb;
  }
  void reliefWindow(inout vec3 col, vec3 tint) {
    vec3 N = normalize(vWNorm);
    if (abs(N.y) > 0.5) return;
    // the wall's own axes, and how the painting's uv lies along them (from its derivatives,
    // so every wall of every building, whatever way it faces or stretches, gets it right)
    vec3 T = normalize(cross(vec3(0.0, 1.0, 0.0), N));
    vec3 dpx = dFdx(vWPos), dpy = dFdy(vWPos);
    vec2 dux = dFdx(vMapUv), duy = dFdy(vMapUv);
    float a = dot(dpx, T), c = dot(dpy, T), b = dpx.y, d = dpy.y;
    float ku = (dux.x * a + duy.x * c) / max(a * a + c * c, 1e-8); // u per metre along T
    float kv = (dux.y * b + duy.y * d) / max(b * b + d * d, 1e-8); // v per metre up
    if (abs(ku) < 1e-5 || abs(kv) < 1e-5) return;
    vec2 cc = vMapUv * uRCell.xy;
    vec2 id = floor(cc);
    vec2 f = cc - id;
    if (mod(id.y, uRCell.y) < uRWin2.z) return;
    float x0 = uRWin.x, x1 = uRWin.y;
    float which = 0.0;
    if (uRWin2.y > 0.0 && f.x > 0.51) { x0 = uRWin2.x; x1 = uRWin2.y; which = 1.0; }
    // a cell's size in metres
    vec2 M = abs(vec2(1.0 / (uRCell.x * ku), 1.0 / (uRCell.y * kv)));
    vec3 Vw = normalize(cameraPosition - vWPos);
    // the view in the wall's frame: x, y in metres along the cell's own axes, z out of the wall
    vec3 V = vec3(dot(Vw, T) * sign(ku), Vw.y, max(dot(Vw, N), 0.05));
    vec3 S = vec3(dot(uSunDirW, T) * sign(ku), uSunDirW.y, dot(uSunDirW, N));
    vec2 p = (f - vec2(x0, uRWin.z)) * M;
    vec2 sz = vec2(x1 - x0, uRWin.w - uRWin.z) * M;
    if (p.x < 0.0 || p.y < 0.0 || p.x > sz.x || p.y > sz.y) return;
    float D = uRCell.z;
    // where the ray meets the glass, or the side of the opening on its way there
    vec2 q = p - V.xy / V.z * D;
    float seed = rHash(id + which * 17.0);
    reliefOn = 1.0;
    if (q.x < 0.0 || q.y < 0.0 || q.x > sz.x || q.y > sz.y) {
      // the reveal: which face of it, and how the sun finds it
      vec2 over = max(-q, q - sz) / max(abs(V.xy) / V.z, vec2(1e-3));
      vec3 nr = over.y > over.x ? (q.y < 0.0 ? vec3(0.0, 1.0, 0.0) : vec3(0.0, -1.0, 0.0)) : (q.x < 0.0 ? T * sign(ku) : -T * sign(ku));
      float sun = max(0.0, dot(nr, uSunDirW)) * step(0.0, S.z);
      col = uRReveal * tint * (0.5 + 0.75 * sun);
      return;
    }
    float edge = min(min(q.x, sz.x - q.x), min(q.y, sz.y - q.y));
    // the sun over the lintel and past the sides, on the glass
    float sh = 0.0;
    if (S.z > 0.02) {
      vec2 s = q + S.xy / S.z * D;
      vec2 o = max(-s, s - sz);
      sh = 1.0 - smoothstep(-0.04, 0.05, max(o.x, o.y));
    }
    float contact = smoothstep(0.0, 0.28, edge);
    // frames: round the pane, the middle post, a transom
    float bar = max(max(1.0 - smoothstep(0.03, 0.05, edge), 1.0 - smoothstep(0.018, 0.034, abs(q.x - sz.x * 0.5))), 1.0 - smoothstep(0.016, 0.03, abs(q.y - sz.y * 0.72)));
    vec3 glass;
    float refl;
    vec3 R = reflect(-Vw, N);
    float cosV = max(dot(Vw, N), 0.0);
    float F = 0.05 + 0.95 * pow(1.0 - cosV, 5.0);
    vec3 skyC = R.y > -0.02 ? domeLookup(R) : mix(uSkyRefl * 0.55, vec3(0.12, 0.11, 0.1), smoothstep(0.0, 0.5, -R.y));
    if (uRCell.w > 0.5) {
      // the room behind: walk the ray to whichever surface it reaches first
      float roomW = M.x;
      float sill = uRWin.z * M.y;
      float ceilY = (1.0 - uRWin.z) * M.y;
      vec3 rd = vec3(-V.xy, V.z);
      vec3 ro = vec3(q.x - sz.x * 0.5, q.y, 0.0);
      float depth = 3.5 + seed * 3.5;
      // (kept from being zero, with their sign: eye level looks dead level along a wall)
      float dx = rd.x >= 0.0 ? max(rd.x, 1e-4) : min(rd.x, -1e-4);
      float dy = rd.y >= 0.0 ? max(rd.y, 1e-4) : min(rd.y, -1e-4);
      float tx = ((dx > 0.0 ? roomW : -roomW) * 0.5 - ro.x) / dx;
      float ty = ((dy > 0.0 ? ceilY : -sill) - ro.y) / dy;
      float tz = depth / rd.z;
      float t = max(0.0, min(tx, min(ty, tz)));
      vec3 h = ro + rd * t;
      vec3 wall = mix(vec3(0.72, 0.68, 0.6), vec3(0.62, 0.68, 0.72), rHash(id * 1.7 + 3.1));
      vec3 rc;
      float lamp = 0.0;
      if (ty <= tx && ty <= tz) {
        if (dy > 0.0) {
          rc = vec3(0.82);
          // strip lights in the ceiling
          lamp = step(0.72, fract(h.z * 0.62 + seed)) * step(0.22, abs(fract(h.x * 0.8) - 0.5));
          rc += lamp * 0.4;
        } else rc = vec3(0.34, 0.31, 0.28) * (0.8 + 0.4 * seed);
      } else if (tz <= tx) {
        rc = wall;
        // something against the back wall: a cupboard, a door
        float piece = rHash(id + 5.5);
        float hx = h.x + roomW * 0.5;
        if (piece < 0.4) { if (h.y < 0.9 - sill && fract(hx * 0.33 + seed) < 0.55) rc *= 0.45; }
        else if (piece < 0.7) { if (abs(h.x + (seed - 0.5) * roomW * 0.5) < 0.5 && h.y < 2.05 - sill) rc = vec3(0.32, 0.22, 0.16); }
        rc *= 0.85;
      } else rc = wall * 0.75;
      // the deeper the room the dimmer, by day; a little sky reaches in near the glass
      rc *= exp(-t * 0.16);
      // lit or not: the painted emissive map says, cell by cell
      vec3 lit = texture2D(emissiveMap, (id + vec2(0.5)) / uRCell.xy).rgb;
      glass = rc * mix(0.1, 0.34, uDaylight) * (0.55 + 0.45 * sh);
      reliefEmit += rc * lit * emissive * (1.2 + lamp * 2.0);
      // blinds, drawn part way down, each window its own
      float blind = rHash(id * 3.1 + 0.7);
      if (blind > 0.5) {
        float yb = sz.y * (1.0 - (blind - 0.5) * 1.6);
        if (q.y > yb) {
          float slat = 0.82 + 0.18 * sin(q.y * 90.0);
          glass = mix(vec3(0.72, 0.68, 0.58), vec3(0.5, 0.56, 0.6), seed) * slat * (0.3 + 0.55 * sh);
        }
      }
      refl = 0.12 + uRTint * 0.16;
    } else {
      // punched windows: the painted glass, deep in its opening
      glass = texture2D(map, (id + vec2(x0, uRWin.z) + q / M) / uRCell.xy).rgb * 0.62 * (0.55 + 0.45 * sh);
      refl = 0.1;
    }
    vec3 tintG = mix(vec3(1.0), tint * 1.05, uRTint);
    glass *= tintG;
    reliefEmit += skyC * (refl + F) * mix(vec3(1.0), tint, uRTint * 0.6) * (1.0 - bar) * 0.75 * contact;
    col = mix(glass * contact, uRFrame * (0.6 + 0.5 * sh), bar);
  }
`;

/**
 * Grass from a little way off and up close: broad patches, lush here and dried out
 * there, so no two stretches match (the texture's tile would otherwise show); and
 * up close, the blades, in streaks at every angle.
 */
const GRASS_COLOR = /* glsl */ `
  {
    float mac = texture2D(uBrush, vWPos.xz * 0.009).r * 0.55 + texture2D(uBrush, vWPos.xz * 0.031 + 0.3).r * 0.45;
    vec3 patchC = mix(vec3(0.17, 0.29, 0.09), vec3(0.42, 0.39, 0.2), smoothstep(0.38, 0.66, mac));
    diffuseColor.rgb = mix(diffuseColor.rgb, patchC * (0.8 + 0.4 * texture2D(uBrush, vWPos.xz * 0.11).r), GRASS_MIX);
    float b1 = texture2D(uBrush, vWPos.xz * vec2(1.7, 5.3)).r;
    float b2 = texture2D(uBrush, vWPos.zx * vec2(2.3, 7.1) + 0.21).r;
    float b3 = texture2D(uBrush, vWPos.xz * 11.0 + 0.5).r;
    diffuseColor.rgb *= 0.7 + 0.62 * (b1 * 0.42 + b2 * 0.38 + b3 * 0.2);
  }
`;

/** A tree's crown (green in its vertex colour; bark isn't): clumps of leaves in light and shade, warm and cool. */
const LEAF_COLOR = /* glsl */ `
  {
    leafMask = smoothstep(0.0, 0.06, vColor.g - vColor.r);
    if (leafMask > 0.0) {
      vec3 lp = vWPos * 0.42;
      float c1 = texture2D(uBrush, lp.xz + lp.y * 0.6).r;
      float c2 = texture2D(uBrush, lp.zy * 2.6 + 0.4).r;
      float c3 = texture2D(uBrush, lp.xy * 6.1 + 0.8).r;
      float clump = c1 * 0.5 + c2 * 0.32 + c3 * 0.18;
      vec3 shade = mix(vec3(0.62, 0.72, 0.68), vec3(1.2, 1.16, 0.78), smoothstep(0.32, 0.68, clump));
      // gaps in the leaves, dark
      float gap = smoothstep(0.62, 0.4, c2 * 0.55 + c3 * 0.45);
      diffuseColor.rgb *= mix(vec3(1.0), shade * (1.0 - gap * 0.34), leafMask);
    }
  }
`;

/**
 * Turn a toon material into a hand-painted one (GameDesignStyle backdrops):
 * world-space brush grain, grime creeping up from the pavement, rain-stain
 * streaks down walls, a sky-tinted rim light, and wet darkening + sky sheen
 * on flat ground when it rains.
 *   paint:  strength of the brush grain (0..1)
 *   grime:  strength of base grime / wall streaks (0..1)
 *   road:   ground surface; also writes a wetness mask to alpha for the
 *           screen-space light streak reflections in PostFX
 */
export function paintWorld(mat, { paint = 1, grime = 1, road = false, rim = 1, relief = null, grass = 0, leaf = false } = {}) {
  WORLD_FX.uBrush.value ||= brushTexture();
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, WORLD_FX);
    shader.uniforms.uPaint = { value: paint };
    shader.uniforms.uGrime = { value: grime };
    shader.uniforms.uRim = { value: rim };
    if (relief) {
      shader.uniforms.uRCell = { value: new THREE.Vector4(relief.cols, relief.rows, relief.depth, relief.rooms) };
      shader.uniforms.uRWin = { value: new THREE.Vector4(relief.x0, relief.x1, relief.y0, relief.y1) };
      shader.uniforms.uRWin2 = { value: new THREE.Vector3(relief.x2 ?? 0, relief.x3 ?? 0, relief.minRow ?? 0) };
      shader.uniforms.uRReveal = { value: new THREE.Color(relief.reveal) };
      shader.uniforms.uRFrame = { value: new THREE.Color(relief.frame) };
      shader.uniforms.uRTint = { value: relief.tint };
    }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNorm;')
      .replace(
        '#include <fog_vertex>',
        `#include <fog_vertex>
        vec4 wp4 = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wp4 = instanceMatrix * wp4;
        #endif
        wp4 = modelMatrix * wp4;
        vWPos = wp4.xyz;
        vWNorm = normalize((vec4(transformedNormal, 0.0) * viewMatrix).xyz);`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWPos;
        varying vec3 vWNorm;
        uniform sampler2D uBrush;
        uniform float uWet, uPaint, uGrime, uRim, uPaintMul, uSnow;
        uniform vec3 uSkyRefl;
        ${CITY_AO}
        ${leaf ? 'uniform vec3 uSunDirW; uniform float uDaylight; float leafMask = 0.0;\n#define uDaylightTree uDaylight' : ''}`
      )
      .replace('void main() {', `${relief ? RELIEF_PARS : ''}\nvoid main() {`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        ${relief ? 'reliefWindow(diffuseColor.rgb, vColor.rgb);' : ''}
        vec3 wn = normalize(vWNorm);
        vec3 bw = pow(abs(wn), vec3(4.0));
        bw /= (bw.x + bw.y + bw.z);
        vec3 bp = vWPos * 0.14;
        float brush = texture2D(uBrush, bp.zy).r * bw.x + texture2D(uBrush, bp.xz).r * bw.y + texture2D(uBrush, bp.xy).r * bw.z;
        // fine grain in the surface's own plane, slightly blurred so it
        // reads as paint texture rather than long grain lines
        vec2 fp = bw.y > 0.5 ? bp.xz : (bw.x > bw.z ? bp.zy : bp.xy);
        float fine = texture2D(uBrush, fp * 2.9 + 0.37, 1.0).r;
        diffuseColor.rgb *= 1.0 + clamp((brush - 0.5) * 0.7 + (fine - 0.5) * 0.2, -0.3, 0.3) * uPaint * uPaintMul${relief ? ' * (1.0 - reliefOn)' : ''};
        // painters shift hue as well as value: warm and cool strokes
        float hueN = texture2D(uBrush, bp.zx * 0.37 + bp.y * 0.21 + 0.5).r;
        vec3 tint = mix(vec3(1.07, 0.98, 0.9), vec3(0.9, 0.97, 1.09), smoothstep(0.35, 0.65, hueN));
        diffuseColor.rgb *= mix(vec3(1.0), tint, 0.75 * uPaint * uPaintMul${relief ? ' * (1.0 - reliefOn)' : ''});
        float vert = 1.0 - smoothstep(0.35, 0.7, abs(wn.y));
        // grime at the foot of walls, and rain stains running down them
        float g0 = (1.0 - smoothstep(0.0, 2.6, vWPos.y + (brush - 0.5) * 1.6)) * vert;
        // rain stains: broad soft washes running down the walls (a blurred
        // mip keeps them from turning into thin plank-like lines)
        float streak = texture2D(uBrush, vec2((vWPos.x + vWPos.z) * 0.08, vWPos.y * 0.01), 2.5).r;
        float stains = smoothstep(0.5, 0.66, streak) * vert * 0.26;
        diffuseColor.rgb *= 1.0 - (g0 * 0.32 + stains) * uGrime;
        ${grass ? GRASS_COLOR.replace('GRASS_MIX', grass.toFixed(2)) : ''}
        ${leaf ? LEAF_COLOR : ''}
        // monsoon: everything a little darker, flat ground much darker
        float flatG = smoothstep(0.55, 0.9, wn.y);
        diffuseColor.rgb *= 1.0 - uWet * (0.16 + 0.3 * flatG);
        ${road ? '' : `// fresh snow (snowing on a mountain track): a white crust on whatever faces up
        if (uSnow > 0.001) {
          float sn = texture2D(uBrush, vWPos.xz * 0.37 + 0.13).r;
          float lie = smoothstep(0.62, 0.9, wn.y) * smoothstep(0.25, 0.55, sn + uSnow * 0.35);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.95, 0.99), lie * uSnow * 0.9);
        }`}`
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        reflectedLight.indirectDiffuse *= cityAO(vWPos);
        {
          vec3 vdir = normalize(vViewPosition);
          float fres = pow(1.0 - saturate(dot(normal, vdir)), 3.0);
          #if NUM_HEMI_LIGHTS > 0
            reflectedLight.indirectDiffuse += hemisphereLights[0].skyColor * diffuseColor.rgb * smoothstep(0.5, 0.85, 1.0 - saturate(dot(normal, vdir))) * 0.25 * uRim;
          #endif
          // wet sheen: flat ground mirrors the sky, strongest in puddles
          float pud = smoothstep(0.42, 0.62, texture2D(uBrush, vWPos.xz * 0.045).r);
          reflectedLight.indirectDiffuse += uSkyRefl * (0.05 + 0.5 * fres) * (0.45 + 0.8 * pud) * flatG * uWet;
        }`
      );
    if (leaf) {
      // the crown's surface broken up: every leaf cluster catches the light its own way
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (leafMask > 0.01) {
          vec3 lp = vWPos * 0.6;
          vec3 ln = vec3(texture2D(uBrush, lp.zy).r, texture2D(uBrush, lp.xz + 0.37).r, texture2D(uBrush, lp.xy + 0.71).r) - 0.5;
          normal = normalize(normal + (viewMatrix * vec4(ln * 1.5, 0.0)).xyz * leafMask);
        }`)
        // low sun through the outer leaves, looking towards it
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        if (leafMask > 0.01) {
          vec3 lv = normalize(cameraPosition - vWPos);
          float through = pow(max(dot(-lv, uSunDirW), 0.0), 4.0) * (1.0 - max(dot(normalize(vWNorm), lv), 0.0));
          reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(1.3, 1.25, 0.65) * through * 0.9 * leafMask * uDaylightTree;
        }`);
    }
    if (relief) {
      // what the glass reflects and the room gives out aren't lit by the sun on the wall
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        if (reliefOn > 0.5) totalEmissiveRadiance = reliefEmit;`
      );
    }
    if (road) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `#include <opaque_fragment>
        float wetMask = uWet * flatG * (0.45 + 0.55 * smoothstep(0.4, 0.6, texture2D(uBrush, vWPos.xz * 0.045).r));
        gl_FragColor.a = 1.0 - wetMask;`
      );
    }
  };
  mat.customProgramCacheKey = () => `paintWorld${road ? 'Road' : ''}${relief ? 'Relief' : ''}${grass ? 'Grass' + grass : ''}${leaf ? 'Leaf' : ''}`;
  return mat;
}

/** Glass with the sky in it: diffuse only a little, the sky by its angle. */
function glassSky(mat) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSkyTex = WORLD_FX.uSkyTex;
    shader.uniforms.uSkyRefl = WORLD_FX.uSkyRefl;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNorm;')
      .replace('#include <fog_vertex>', `#include <fog_vertex>
        vec4 wp4 = modelMatrix * vec4(transformed, 1.0);
        vWPos = wp4.xyz;
        vWNorm = normalize((vec4(transformedNormal, 0.0) * viewMatrix).xyz);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWPos;
        varying vec3 vWNorm;
        uniform sampler2D uSkyTex;
        uniform vec3 uSkyRefl;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        // the layer behind the glass: mostly dim rooms, blinds drawn in some, floor by floor and bay by bay
        vec3 wn0 = normalize(vWNorm);
        vec2 pane = vec2(floor(vWPos.y / 2.55), floor((abs(wn0.x) > abs(wn0.z) ? vWPos.z : vWPos.x) / 3.2));
        float ph = fract(sin(dot(pane, vec2(41.3, 289.1))) * 43758.5453);
        float ph2 = fract(ph * 7.31);
        diffuseColor.rgb = ph > 0.68 ? mix(vec3(0.3, 0.29, 0.25), vec3(0.2, 0.23, 0.26), ph2) : vec3(0.05, 0.07, 0.09) + ph * 0.05;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          vec3 Vw = normalize(cameraPosition - vWPos);
          vec3 N = normalize(vWNorm);
          vec3 R = reflect(-Vw, N);
          float F = 0.08 + 0.92 * pow(1.0 - max(dot(Vw, N), 0.0), 5.0);
          float alt = asin(clamp(R.y, -1.0, 1.0));
          vec2 uv = vec2(atan(R.x, R.z) / 6.2831853 + 0.5, pow(clamp((alt + 0.12) / 1.6908, 0.0, 1.0), 0.625));
          vec3 sky = R.y > -0.02 ? textureLod(uSkyTex, uv, 0.0).rgb : uSkyRefl * 0.5;
          totalEmissiveRadiance += sky * (0.13 + F * 0.87);
        }`);
  };
  mat.customProgramCacheKey = () => 'heroGlass';
  return mat;
}

/**
 * Shared material library. Everything that changes with time of day is kept
 * here so World.applyPreset() can retune it in one place.
 */
export function createMaterials({ lite = false } = {}) {
  // (phones: the painted windows as they are, flat)
  const relief = (key) => (lite ? null : RELIEF[key]);
  const tex = {
    road: roadTexture({ lanes: true, seed: 1 }),
    roadOld: roadTexture({ lanes: false, worn: true, seed: 4 }),
    curb: curbTexture(),
    paver: paverTexture(),
    grass: grassTexture(),
    ground: groundTexture(),
    glow: glowTexture(),
    blob: blobTexture(),
    lampPool: lampPoolTexture(),
    checker: checkerTexture(),
  };
  const glass = glassFacade();
  const concrete = concreteFacade();
  const shop = shopFacade();
  const colonial = colonialFacade();
  const sandstone = sandstoneFacade();
  const brick = brickFacade();
  const deco = decoFacade();
  const gothic = gothicFacade();

  const toon = (params, fx) => paintWorld(new THREE.MeshToonMaterial({ gradientMap: RAMP_SOFT, ...params }), fx);
  const ROAD = { paint: 0.45, grime: 0, road: true };

  const m = {
    tex,
    road: toon({ map: tex.road }, ROAD),
    roadOld: toon({ map: tex.roadOld }, ROAD),
    curb: toon({ map: tex.curb }, { paint: 0.5, grime: 0.4, road: true }),
    paver: toon({ map: tex.paver }, ROAD),
    grass: toon({ map: tex.grass }, { paint: 0.5, grime: 0, grass: 0.8 }),
    ground: toon({ map: tex.ground }, { paint: 0.5, grime: 0, road: true, grass: 0.5 }),
    checker: toon({ map: tex.checker }, ROAD),
    // vertex-coloured, untextured (trim, roofs, concrete, props, metro, flyover)
    plain: toon({ vertexColors: true }, { paint: 1.1, grime: 1 }),
    // Connaught Place's whitewash: kept up, so little of the rain-streaked grime
    stucco: toon({ vertexColors: true }, { paint: 0.7, grime: 0.22 }),
    // facades: map tinted by vertex colour + lit windows
    glass: toon({ map: glass.map, emissiveMap: glass.emissiveMap, emissive: 0xffffff, vertexColors: true }, { paint: 0.55, grime: 0.6, relief: relief('glass') }),
    concrete: toon({ map: concrete.map, emissiveMap: concrete.emissiveMap, emissive: 0xffffff, vertexColors: true }, { paint: 0.8, grime: 1, relief: relief('concrete') }),
    shop: toon({ map: shop.map, emissiveMap: shop.emissiveMap, emissive: 0xffffff, vertexColors: true }, { paint: 0.8, grime: 1, relief: relief('shop') }),
    // Delhi's walls (and Mahipalpur's brick)
    colonial: toon({ map: colonial.map, emissiveMap: colonial.emissiveMap, emissive: 0xffffff, vertexColors: true }, { paint: 0.7, grime: 0.9, relief: relief('colonial') }),
    sandstone: toon({ map: sandstone.map, emissiveMap: sandstone.emissiveMap, emissive: 0xffffff, vertexColors: true }, { paint: 0.7, grime: 0.8, relief: relief('sandstone') }),
    brick: toon({ map: brick.map, emissiveMap: brick.emissiveMap, emissive: 0xffffff, vertexColors: true }, { paint: 0.7, grime: 1 }),
    // Marine Drive's Art Deco row: kept painted, a little salt-stained
    deco: toon({ map: deco.map, emissiveMap: deco.emissiveMap, emissive: 0xffffff, vertexColors: true }, { paint: 0.55, grime: 0.5, relief: relief('deco') }),
    // Mumbai's Fort: Gothic stone, its monsoon streaks
    gothic: toon({ map: gothic.map, emissiveMap: gothic.emissiveMap, emissive: 0xffffff, vertexColors: true }, { paint: 0.6, grime: 0.8, relief: relief('gothic') }),
    // the glass of a converted tower: dark, tinted, mirroring the sky
    heroGlass: glassSky(new THREE.MeshToonMaterial({ gradientMap: RAMP_SOFT, vertexColors: true })),
    // self-lit: lamp bulbs, neon tubes (colour > 1 feeds the bloom)
    lamp: new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.85, 0.55).multiplyScalar(3) }),
    neonPink: new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff3fae').multiplyScalar(2.2) }),
    emissiveVC: new THREE.MeshBasicMaterial({ vertexColors: true }),
    // road studs: dull by day, bright at night (World.applyPreset)
    stud: new THREE.MeshBasicMaterial({ vertexColors: true }),
    glowSprite: new THREE.SpriteMaterial({ map: tex.glow, color: 0xffd9a0, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }),
    // Lamplight on the ground. It multiplies what is already drawn there
    // (out = dst * (1 + light)) the way real light scales a surface's own
    // colour: asphalt keeps its grain and the lane paint glows, instead of an
    // additive orange haze painted over the road. Strength: World.applyPreset.
    lightPool: new THREE.MeshBasicMaterial({
      map: tex.lampPool,
      vertexColors: true, // pools fade to black where there is nothing to light
      color: new THREE.Color(1, 0.84, 0.6),
      transparent: true,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.DstColorFactor,
      blendDst: THREE.OneFactor,
      depthWrite: false,
      fog: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
    shadowBlob: new THREE.MeshBasicMaterial({
      map: tex.blob,
      color: 0x000000,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  };
  m.facades = [m.glass, m.concrete, m.shop, m.colonial, m.sandstone, m.brick, m.deco, m.gothic];
  // pavement stone per track (World.buildTrack swaps the paver material's map)
  tex.pavers = { interlock: tex.paver, sandstone: slabTexture('sandstone'), granite: slabTexture('granite') };
  return m;
}
