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
  slabTexture, pressedTileTexture,
  glowTexture,
  blobTexture,
  lampPoolTexture,
  checkerTexture,
  brushTexture,
  asphaltDetail,
} from './textures.js';
import { LAMPS, VEHICLES, LAMP_VERTEX_PARS, lampVertex, lampPars, lampLight, vehicleLight } from './roadLight.js';

/** What lies on another surface (a sign on its board): drawn a few of the depth buffer's own steps nearer. */
export const ON_TOP = { polygonOffset: true, polygonOffsetFactor: -0.25, polygonOffsetUnits: -6 };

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
  // snow lying on the road itself, 0..1 (Park Street's midnight snow: World.setMagicSnow, building
  // up over the last lap): a white crust, the tyre tracks packed dark in it, the footpaths white
  uRoadSnow: { value: 0 },
  uRoadLanes: { value: 3 }, // (the lanes painted across the carriageway: the snow's tyre tracks, two to each)
  uSea: { value: 0 }, // 1 where the city has a sea (world/mumbai.js): PostFX mirrors it
  uSkyRefl: { value: new THREE.Color('#f7a879') },
  uSkyTex: { value: null }, // the painted dome (world/sky.js), for what reflects it
  uSunDirW: { value: new THREE.Vector3(0, 1, 0) },
  uDaylight: { value: 1 }, // 1 by day, 0 at night: how dim a room looks from the street
  // the city's ambient occlusion (world/cityAmbient.js): black until a city's map is drawn
  uCityAO: { value: new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1) },
  uCityBox: { value: new THREE.Vector4(0, 0, 1, 1) },
  uCityAOK: { value: 1 },
  // sky lighting (world/envLight.js, the Sky reflections setting): 0 off, 1 on; and the sky's
  // light by direction, from the painted dome (world/sky.js: rgb what a surface facing that
  // way gets, alpha the whole sky's average)
  uEnv: { value: 0 },
  uEnvIrr: { value: null },
  uEnvMean: { value: null }, // (the whole sky's average colour: one pixel)
  // a real street's HDRI in place of the painted dome for what things reflect and the sky's light
  // (world/hdri.js: Bandung's high-quality build): the panorama, on, its exposure, its turn (0..1)
  uEnvHdri: { value: null },
  uEnvHdriOn: { value: 0 },
  uEnvHdriK: { value: 1 },
  uEnvHdriRot: { value: 0 },
  // the street lamps nearest the camera (World.update): xyz the lamp, w how strongly it shows;
  // their colour times how lit they are (dark by day)
  uEnvLamps: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) },
  uEnvLampCol: { value: new THREE.Color(0, 0, 0) },
  // the same lamps' light on whatever they stand over (world/roadLight.js; black by day), and the
  // nearest vehicles' lamps on the road (World.setVehicleLights)
  uLampLight: { value: new THREE.Color(0, 0, 0) },
  uCityGlow: { value: new THREE.Color(0, 0, 0) },
  uSunLit: { value: new THREE.Color(0, 0, 0) }, // (the sun's light and the sky's now, for water and its spray: world/water.js)
  uHemiLit: { value: new THREE.Color(0, 0, 0) },
  uWind: { value: 1 }, // (how hard it blows in the trees: 1 a breeze, 2 and more in the rain; world/vegetation.js)
  uClock: { value: 0 }, // (seconds, for what lights and goes out by itself: Yaowarat's signs, bangkokNeon.js)
  uVeh: { value: Array.from({ length: 6 }, () => new THREE.Vector4()) },
  uVehDir: { value: Array.from({ length: 6 }, () => new THREE.Vector4()) },
  // where the traffic runs (a look's `tyres`): the asphalt polished dark in each lane's two wheel
  // tracks, oil down the middle of it, dust and grit swept to the edges
  uTyres: { value: 0 },
  // a city drawn for realism (World.applyPreset, the look's puddles / cracks): standing water in
  // the hollows of its roads and cobbles after rain, mirroring the sky even under a clear one;
  // the asphalt's cracks and patches (a world-space detail, textures.js asphaltDetail)
  uPuddle: { value: 0 },
  uCracks: { value: 0 },
  uGrimeMul: { value: 1 }, // (a look's `grime`: how weathered the walls are, their feet and the rain's streaks)
  // the walls' real surfaces (Bandung's, high quality: hqAssets.js, setWallDetail): on (1) or off
  uDetail: { value: 0 },
  uCrackTex: { value: null },
  // the cracks lit from below (a look's crackGlow, Doom City's green; black: none; not on phones)
  uCrackGlow: { value: new THREE.Color(0, 0, 0) },
};
WORLD_FX.uCityAO.value.needsUpdate = true;

/**
 * GLSL for the sky lighting, shared by the world, the people and the vehicles:
 *  - envDome(r): what a world-space direction r sees, sharp: the dome above a
 *    blocky rooftop skyline, the dark street below, the sun's glint;
 *  - envSoft(r): the same, blurred right out (a rough surface's reflection);
 *  - envRatio(n): the sky's light on a surface facing n against the sky's
 *    average: its colour and how much brighter or darker that side is;
 *  - envFresnel(ndv, f0): how much a surface reflects at that angle.
 * (Under their own names: a world shader may declare uSkyTex itself.)
 */
/** The sky's irradiance map (world/sky.js paints it, envEq reads it): its size. */
export const IRR_W = 32, IRR_H = 16;

export const ENV_PARS = /* glsl */ `
  uniform sampler2D uEnvSky;
  uniform sampler2D uEnvIrr;
  uniform sampler2D uEnvMean;
  uniform sampler2D uEnvHdri;
  uniform float uEnv, uEnvHdriOn, uEnvHdriK, uEnvHdriRot;
  uniform vec3 uEnvSun;
  uniform float uEnvDay;
  // (the irradiance map's top and bottom rows lie exactly on straight up and straight down, the
  // same all the way round: a flat surface's 'which way round' is only rounding (atan of two
  // near-zeros), and with the rows half a texel off the poles it picked the sunny or the shady
  // side as the camera moved, the median's grass flashing light and dark: the user, 2026-12-10)
  vec2 envEq(vec3 n) { return vec2(atan(n.x, n.z) / 6.2831853 + 0.5, (clamp(n.y * 0.5 + 0.5, 0.0, 1.0) * ${IRR_H - 1}.0 + 0.5) / ${IRR_H}.0); }
  // a real street's panorama (equirectangular), turned so its sun is ours, exposed to our sky
  vec3 envHdri(vec3 r) {
    vec2 uv = vec2(atan(r.x, r.z) / 6.2831853 + 0.5 + uEnvHdriRot, 0.5 + asin(clamp(r.y, -1.0, 1.0)) / 3.14159265);
    return min(textureLod(uEnvHdri, uv, 0.0).rgb * uEnvHdriK, vec3(5.0));
  }
  vec3 envPainted(vec3 r);
  // what a direction sees: the real panorama if there is one (vehicles, glass), else the painted sky
  vec3 envDome(vec3 r) {
    if (uEnvHdriOn > 0.5) return envHdri(r);
    return envPainted(r);
  }
  // the painted sky over the rooftop line (what the road's water mirrors: the sky overhead, our own)
  vec3 envPainted(vec3 r) {
    float u = atan(r.x, r.z) / 6.2831853 + 0.5;
    float alt = asin(clamp(r.y, -1.0, 1.0));
    vec3 sky = textureLod(uEnvSky, vec2(u, pow(clamp((alt + 0.12) / 1.6908, 0.0, 1.0), 0.625)), 0.0).rgb;
    vec3 horizon = textureLod(uEnvSky, vec2(u, 0.27), 0.0).rgb;
    // the street: the asphalt below, then the buildings either side up to their rooftops
    // (a blocky skyline, a roof every few degrees round), the sky only above them: on a
    // door or a bonnet that is the line a city's cars carry along their paint
    vec3 road = horizon * 0.16 + vec3(0.012);
    float bay = floor(u * 72.0);
    float roofs = 0.13 + 0.2 * fract(sin(bay * 12.9898) * 43758.5453) + 0.06 * fract(sin(floor(u * 19.0) * 78.233) * 4375.85);
    float lit = 0.5 + 0.5 * fract(sin(bay * 4.1414) * 9631.7);
    vec3 walls = horizon * (0.26 + 0.14 * lit);
    vec3 c = mix(road, walls, smoothstep(-0.035, 0.0, r.y));
    c = mix(c, sky, smoothstep(roofs - 0.008, roofs + 0.008, r.y));
    // the sun, a hard glint (by day; it has set at night)
    float sd = max(dot(r, normalize(uEnvSun)), 0.0);
    c += vec3(1.0, 0.93, 0.8) * (pow(sd, 900.0) * 6.0 + pow(sd, 60.0) * 0.25) * smoothstep(-0.02, 0.06, uEnvSun.y) * uEnvDay;
    return c;
  }
  vec3 envSoft(vec3 r) { return textureLod(uEnvIrr, envEq(r), 0.0).rgb; }
  // (white-balanced against the whole sky: 1 on average; the differences, side to side, are
  // what show: warmer towards the sun's glow, cooler from overhead, darker from below)
  // (white-balanced, but not all the way: a little of the sky's own cast stays (a quarter), blue in the
  // shade under a clear sky, rose at sunset; and the brightness side to side made a touch
  // steeper, for the depth a real sky gives: tops lit, sides less, undersides dark)
  vec3 envRatio(vec3 n) {
    vec3 m = textureLod(uEnvMean, vec2(0.5), 0.0).rgb;
    m = mix(vec3(dot(m, vec3(0.2126, 0.7152, 0.0722))), m, 0.74);
    vec3 t = textureLod(uEnvIrr, envEq(n), 0.0).rgb / max(m, vec3(1e-4));
    t *= pow(max(dot(t, vec3(0.2126, 0.7152, 0.0722)), 1e-3), 0.5);
    float l = dot(t, vec3(0.2126, 0.7152, 0.0722));
    return clamp(mix(vec3(l), t, 0.85), 0.0, 4.0);
  }
  // Schlick's Fresnel: how much a surface reflects at this angle (f0 head on)
  float envFresnel(float ndv, float f0) {
    float k = 1.0 - ndv;
    float k2 = k * k;
    return f0 + (1.0 - f0) * k2 * k2 * k;
  }
`;

/**
 * GLSL, at the end of a lit shader's lights: the sky lighting's ambient. The
 * hemisphere light's even wash is re-lit by the painted sky as the surface
 * faces it (warm on the sunset's side, blue from overhead, the
 * street's bounce from below), at the time of day's own overall level, so
 * the scene is no brighter or darker, only lit the way the sky lights it.
 */
export const ENV_AMBIENT = /* glsl */ `
  #if NUM_HEMI_LIGHTS > 0
    if (uEnv > 0.001) {
      // (as a factor on the hemisphere's light, so whatever has already darkened it, the city's
      // occlusion, a tunnel, stays: the sky's light over the hemisphere's, for this side)
      vec3 eN = inverseTransformDirection(normal, viewMatrix);
      vec3 eSky = hemisphereLights[0].skyColor, eGnd = hemisphereLights[0].groundColor;
      vec3 eHemi = mix(eGnd, eSky, eN.y * 0.5 + 0.5) + ambientLightColor;
      vec3 eIrr = (eSky + eGnd) * 0.5 * envRatio(eN) + ambientLightColor;
      reflectedLight.indirectDiffuse *= mix(vec3(1.0), clamp(eIrr / max(eHemi, vec3(1e-3)), 0.0, 4.0), uEnv);
    }
  #endif
`;

/** Hand the sky lighting's uniforms to a shader (in onBeforeCompile), under ENV_PARS's names. */
export function envUniforms(shader) {
  shader.uniforms.uEnvSky = WORLD_FX.uSkyTex;
  shader.uniforms.uEnvIrr = WORLD_FX.uEnvIrr;
  shader.uniforms.uEnvMean = WORLD_FX.uEnvMean;
  shader.uniforms.uEnvHdri = WORLD_FX.uEnvHdri;
  shader.uniforms.uEnvHdriOn = WORLD_FX.uEnvHdriOn;
  shader.uniforms.uEnvHdriK = WORLD_FX.uEnvHdriK;
  shader.uniforms.uEnvHdriRot = WORLD_FX.uEnvHdriRot;
  shader.uniforms.uEnv = WORLD_FX.uEnv;
  shader.uniforms.uEnvSun = WORLD_FX.uSunDirW;
  shader.uniforms.uEnvDay = WORLD_FX.uDaylight;
}

/** How much ambient light gets to height y at (x, z): r, g the shade, b how tall what casts it. */
const CITY_AO = /* glsl */ `
  uniform sampler2D uCityAO;
  uniform vec4 uCityBox;
  uniform float uCityAOK;
  float cityAO(vec3 p) {
    vec3 m = textureLod(uCityAO, (p.xz - uCityBox.xy) * uCityBox.zw, 0.0).rgb;
    float fall = 1.0 - smoothstep(0.0, clamp(m.b * 58.0, 2.5, 14.0), p.y);
    // (uCityAOK: a look's aoK, how deep the streets' shade between the buildings goes)
    // (never the last quarter of the light: at 0.9 a street under rain trees, or a narrow one at night,
    // sank to plain black with the kerbs and the shop fronts lost in it, 22 Dec)
    float sh = max(m.r * 0.62, m.g * 0.5) * fall * uCityAOK;
    return 1.0 - 0.76 * (1.0 - exp(-sh * 1.25 / 0.76));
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
    shader.uniforms.uCityAOK = WORLD_FX.uCityAOK;
    shader.uniforms.uEnvLamps = WORLD_FX.uEnvLamps;
    shader.uniforms.uLampLight = WORLD_FX.uLampLight;
    shader.uniforms.uCityGlow = WORLD_FX.uCityGlow;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${CITY_AO}\nvarying float vCityAO;\n${LAMP_VERTEX_PARS}`)
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vCityAO = cityAO((modelMatrix * instanceMatrix[3]).xyz);
        #else
          vCityAO = cityAO(modelMatrix[3].xyz);
        #endif
        ${lampVertex(PAINT.lite ? LAMPS.lite : LAMPS.full)}`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vCityAO;\nvarying vec3 vLampL;')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectDiffuse *= vCityAO;\nreflectedLight.indirectDiffuse += vLampL * diffuseColor.rgb;');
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
    // (the blades only where a pixel is smaller than they are: further off, at a glance, they were
    // finer than the screen and shimmered as the camera moved, worse under the sky lighting, the
    // user's flickering median, 2026-12-06; each layer fades to its own average)
    float gpx = max(fwidth(vWPos.x), fwidth(vWPos.z));
    float k1 = 1.0 - smoothstep(0.03, 0.09, gpx);
    float k3 = 1.0 - smoothstep(0.012, 0.04, gpx);
    float blades = mix(0.5, b1, k1) * 0.42 + mix(0.5, b2, k1) * 0.38 + mix(0.5, b3, k3) * 0.2;
    diffuseColor.rgb *= 0.7 + 0.62 * blades;
  }
`;

/** GRASS_COLOR from two reads (phones): the patches, and one layer of blades. */
const GRASS_COLOR_LITE = /* glsl */ `
  {
    float mac = texture2D(uBrush, vWPos.xz * 0.012).r;
    vec3 patchC = mix(vec3(0.17, 0.29, 0.09), vec3(0.42, 0.39, 0.2), smoothstep(0.38, 0.66, mac));
    diffuseColor.rgb = mix(diffuseColor.rgb, patchC, GRASS_MIX);
    float b1 = texture2D(uBrush, vWPos.xz * vec2(1.7, 5.3)).r;
    // (only where a pixel is smaller than the blades: see GRASS_COLOR)
    float gpx = max(fwidth(vWPos.x), fwidth(vWPos.z));
    diffuseColor.rgb *= 0.7 + 0.62 * mix(0.5, b1, 1.0 - smoothstep(0.03, 0.09, gpx));
  }
`;

/** LEAF_COLOR from one read (phones). */
const LEAF_COLOR_LITE = /* glsl */ `
  {
    leafMask = smoothstep(0.0, 0.06, vColor.g - vColor.r);
    if (leafMask > 0.0) {
      vec3 lp = vWPos * 0.42;
      float clump = texture2D(uBrush, lp.xz + lp.y * 0.6).r;
      vec3 shade = mix(vec3(0.62, 0.72, 0.68), vec3(1.2, 1.16, 0.78), smoothstep(0.32, 0.68, clump));
      float gap = smoothstep(0.42, 0.25, clump);
      diffuseColor.rgb *= mix(vec3(1.0), shade * (1.0 - gap * 0.34), leafMask);
    }
  }
`;

/** The same one read (phones), finer and in the crown's own plane: tufts of leaves with dark between them, not strokes drawn down it (leaf: 'fine', Gurugram's). */
const LEAF_COLOR_FINE = /* glsl */ `
  {
    leafMask = smoothstep(0.0, 0.06, vColor.g - vColor.r);
    if (leafMask > 0.0) {
      vec3 lp = vWPos * 0.8, la = abs(wn);
      float tuft = texture2D(uBrush, la.y > 0.62 ? lp.xz : (la.x > la.z ? lp.zy : lp.xy)).r;
      vec3 shade = mix(vec3(0.46, 0.52, 0.46), vec3(1.26, 1.2, 0.96), smoothstep(0.36, 0.64, tuft));
      diffuseColor.rgb *= mix(vec3(1.0), shade, leafMask);
    }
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
export function paintWorld(mat, { paint = 1, grime = 1, road = false, rim = 1, relief = null, grass = 0, leaf = false, asphalt = false } = {}) {
  WORLD_FX.uBrush.value ||= brushTexture();
  if (asphalt) WORLD_FX.uCrackTex.value ||= asphaltDetail();
  // a wall's or the ground's real surface (setWallDetail): what concrete, plaster, asphalt or paving
  // it is, how strongly it shows, metres to a tile, and (flat) the painted map's own pattern taken out
  const walls = !leaf && !grass;
  if (walls) mat.userData.detail ||= { map: { value: null }, nrm: { value: null }, k: { value: 0 }, mean: { value: new THREE.Vector3(0.5, 0.5, 0.5) }, s: { value: 0.4 }, flat: { value: 0 }, base: { value: new THREE.Vector3(0.5, 0.5, 0.5) }, nk: { value: 2.2 } };
  const D = mat.userData.detail;
  // sky lighting: how much of the sky a surface shows at a glance (asphalt and stone most,
  // walls a little, grass and leaves hardly), and how the sun glares off it
  const sheen = road ? (grass ? 0.05 : 0.3) : grass || leaf ? 0.04 : 0.12;
  mat.onBeforeCompile = (shader) => {
    // (phones: the same paint from two texture reads a pixel instead of six, see PAINT)
    const lite = PAINT.lite;
    Object.assign(shader.uniforms, WORLD_FX);
    envUniforms(shader);
    shader.uniforms.uEnvSheen = { value: sheen };
    // (phones: only with High detail on, Game._applyDetail)
    const detail = walls && (!lite || PAINT.detail);
    if (detail) {
      shader.uniforms.uDetailMap = D.map;
      shader.uniforms.uDetailNrm = D.nrm;
      shader.uniforms.uDetailK = D.k;
      shader.uniforms.uDetailMean = D.mean;
      shader.uniforms.uDetailS = D.s;
      shader.uniforms.uDetailFlat = D.flat;
      shader.uniforms.uDetailBase = D.base;
      shader.uniforms.uDetailNK = D.nk;
    }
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
        uniform float uWet, uPaint, uGrime, uRim, uPaintMul, uSnow, uPuddle, uCracks, uGrimeMul, uDetail, uRoadSnow, uRoadLanes;
        ${detail ? `uniform sampler2D uDetailMap;
        uniform sampler2D uDetailNrm;
        uniform float uDetailK;
        uniform vec3 uDetailMean;
        uniform float uDetailS, uDetailFlat;
        uniform vec3 uDetailBase;
        uniform float uDetailNK;
        // (the wall's surface: how strongly here, its uv in metres across the face, and the face's own axes)
        float dK = 0.0;
        vec2 dUv = vec2(0.0);
        vec3 dT = vec3(1.0, 0.0, 0.0), dB = vec3(0.0, 1.0, 0.0);` : ''}
        uniform sampler2D uCrackTex;
        uniform vec3 uCrackGlow;
        uniform vec3 uSkyRefl;
        uniform float uEnvSheen;
        uniform vec4 uEnvLamps[8];
        uniform vec3 uEnvLampCol;
        ${ENV_PARS}
        ${lampPars(road && !grass)}
        ${asphalt ? 'uniform float uTyres;' : ''}
        // (the sun's, and a lamp's, glare off the surface: set per fragment, used in RE_Direct;
        // envMicro: a road's or a footpath's grain, tilting its glare and sheen spot to spot)
        float envGlare = 0.0;
        float envGlarePow = 10.0;
        float snowLie = 0.0; // (how deep the road's snow lies here, uRoadSnow: the cracks under it out of sight)
        vec3 envMicroW = vec3(0.0);
        vec3 envMicroV = vec3(0.0);
        ${CITY_AO}
        ${leaf ? 'uniform vec3 uSunDirW; uniform float uDaylight; float leafMask = 0.0;\n#define uDaylightTree uDaylight' : ''}`
      )
      .replace('void main() {', `${relief ? RELIEF_PARS : ''}\nvoid main() {`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        ${relief ? 'reliefWindow(diffuseColor.rgb, vColor.rgb);' : ''}
        vec3 wn = normalize(vWNorm);
        vec3 bp = vWPos * 0.14;
        ${lite ? `// (phones) the brush in the surface's own plane only, one read; the hue from a second
        vec3 aw = abs(wn);
        vec2 fp = aw.y > 0.6 ? bp.xz : (aw.x > aw.z ? bp.zy : bp.xy);
        float brush = texture2D(uBrush, fp).r;
        diffuseColor.rgb *= 1.0 + clamp((brush - 0.5) * 0.8, -0.3, 0.3) * uPaint * uPaintMul${relief ? ' * (1.0 - reliefOn)' : ''};` : `vec3 bw = pow(abs(wn), vec3(4.0));
        bw /= (bw.x + bw.y + bw.z);
        float brush = texture2D(uBrush, bp.zy).r * bw.x + texture2D(uBrush, bp.xz).r * bw.y + texture2D(uBrush, bp.xy).r * bw.z;
        // fine grain in the surface's own plane, slightly blurred so it
        // reads as paint texture rather than long grain lines
        vec2 fp = bw.y > 0.5 ? bp.xz : (bw.x > bw.z ? bp.zy : bp.xy);
        float fine = texture2D(uBrush, fp * 2.9 + 0.37, 1.0).r;
        diffuseColor.rgb *= 1.0 + clamp((brush - 0.5) * 0.7 + (fine - 0.5) * 0.2, -0.3, 0.3) * uPaint * uPaintMul${relief ? ' * (1.0 - reliefOn)' : ''};`}
        // painters shift hue as well as value: warm and cool strokes
        float hueN = texture2D(uBrush, bp.zx * 0.37 + bp.y * 0.21 + 0.5).r;
        vec3 tint = mix(vec3(1.07, 0.98, 0.9), vec3(0.9, 0.97, 1.09), smoothstep(0.35, 0.65, hueN));
        diffuseColor.rgb *= mix(vec3(1.0), tint, 0.75 * uPaint * uPaintMul${relief ? ' * (1.0 - reliefOn)' : ''});
        ${detail ? `// the wall's real surface (concrete, plaster): mapped on the face it is by world position,
        // 2.5 m to a tile; its tone measured against its own average so the paint's colour stays
        dK = uDetail * uDetailK${relief ? ' * (1.0 - reliefOn)' : ''};
        if (dK > 0.001) {
          vec3 an = abs(wn);
          if (an.y > max(an.x, an.z)) { dUv = vec2(vWPos.x, -vWPos.z); dT = vec3(1.0, 0.0, 0.0); dB = vec3(0.0, 0.0, -1.0); }
          else if (an.x > an.z) { float sx = sign(wn.x); dUv = vec2(-sx * vWPos.z, vWPos.y); dT = vec3(0.0, 0.0, -sx); dB = vec3(0.0, 1.0, 0.0); }
          else { float sz = sign(wn.z); dUv = vec2(sz * vWPos.x, vWPos.y); dT = vec3(sz, 0.0, 0.0); dB = vec3(0.0, 1.0, 0.0); }
          dUv *= uDetailS;
          #ifdef USE_MAP
            // (the ground's painted pattern out, its colour kept: the real surface's pattern instead)
            if (uDetailFlat > 0.5) diffuseColor.rgb *= mix(vec3(1.0), clamp(uDetailBase / max(texture2D(map, vMapUv).rgb, vec3(0.03)), 0.3, 3.0), dK);
          #endif
          vec3 rel = texture2D(uDetailMap, dUv).rgb / max(uDetailMean, vec3(0.03));
          float rl = dot(rel, vec3(0.2126, 0.7152, 0.0722));
          // (its stains, pores and seams made plainer than the photograph has them: seen from a moving
          // car, at a distance, they would otherwise vanish into the paint)
          rel = mix(vec3(rl), rel, 0.45);
          rel = 1.0 + (rel - 1.0) * 1.7;
          diffuseColor.rgb *= mix(vec3(1.0), clamp(rel, 0.2, 2.4), dK);
        }` : ''}
        float vert = 1.0 - smoothstep(0.35, 0.7, abs(wn.y));
        // grime at the foot of walls, and rain stains running down them
        float g0 = (1.0 - smoothstep(0.0, 2.6, vWPos.y + (brush - 0.5) * 1.6)) * vert;
        ${lite ? `// (phones: no stains, a read saved)
        float stains = 0.0;` : `// rain stains: broad soft washes running down the walls (a blurred
        // mip keeps them from turning into thin plank-like lines)
        float streak = texture2D(uBrush, vec2((vWPos.x + vWPos.z) * 0.08, vWPos.y * 0.01), 2.5).r;
        float stains = smoothstep(0.5, 0.66, streak) * vert * 0.26;`}
        diffuseColor.rgb *= 1.0 - min(0.7, (g0 * 0.32 + stains) * uGrime * uGrimeMul);
        ${grass ? (lite ? GRASS_COLOR_LITE : GRASS_COLOR).replace('GRASS_MIX', grass.toFixed(2)) : ''}
        ${leaf ? (!lite ? LEAF_COLOR : leaf === 'fine' ? LEAF_COLOR_FINE : LEAF_COLOR_LITE) : ''}
        // monsoon: everything a little darker, flat ground much darker
        float flatG = smoothstep(0.55, 0.9, wn.y);
        // how wet this spot is: the weather's, or (a road, the cobbles, a footpath) the water standing in its
        // hollows after rain (uPuddle): ragged patches, a couple of metres across, mirrors under a clear sky
        float wetK = uWet;
        // (only with the sky lighting on, which gives the water the real sky to mirror: without it
        // they were flat pale blotches, rough splashes on a dry road, the user said, 2026-12-04)
        ${road && !grass ? `if (uPuddle * uEnv > 0.001) {
          float pz = texture2D(uBrush, vWPos.xz * 0.05 + 0.13).r * 0.62 + texture2D(uBrush, vWPos.xz * 0.23 + 0.57).r * 0.48;
          wetK = max(uWet, smoothstep(0.6, 0.65, pz) * uPuddle * uEnv);
        }` : ''}
        ${asphalt ? `// the asphalt's cracks, patches and stains (a darker, polished line where the tyres run is in its own map)
        if (uCracks > 0.001) diffuseColor.rgb *= mix(1.0, texture2D(uCrackTex, vWPos.xz * (1.0 / 8.0)).r * 1.3, uCracks);
        #ifdef USE_MAP
        if (uTyres > 0.001 && vMapUv.x > 0.0 && vMapUv.x < 1.0) {
          // (across the carriageway its uv runs 0..1; wandering a little, as wheels do, and patchy)
          float tn = texture2D(uBrush, vWPos.xz * 0.021 + 0.17).r;
          float lane = fract((vMapUv.x + (tn - 0.5) * 0.05) * uRoadLanes);
          float run = max(1.0 - smoothstep(0.05, 0.17, abs(lane - 0.3)), 1.0 - smoothstep(0.05, 0.17, abs(lane - 0.7)));
          float oil = (1.0 - smoothstep(0.02, 0.13, abs(lane - 0.5))) * smoothstep(0.42, 0.62, texture2D(uBrush, vWPos.xz * 0.06 + 0.6).r);
          float edge = smoothstep(0.06, 0.0, min(vMapUv.x, 1.0 - vMapUv.x));
          diffuseColor.rgb *= 1.0 - uTyres * (run * (0.12 + 0.2 * tn) + oil * 0.24);
          // (the grit the traffic sweeps into the gutters: paler, warmer)
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.3, 0.26, 0.2), edge * uTyres * 0.45 * smoothstep(0.35, 0.6, texture2D(uBrush, vWPos.xz * 0.31).r));
        }
        #endif` : ''}
        ${road ? `// snow lying on the road (uRoadSnow, Park Street's midnight): first in patches, then a crust
        // over the lane lines, the kerbs, the footpaths and the bare ground; on the asphalt the tyre
        // tracks, two to a lane, stay dark and wet in it
        if (uRoadSnow > 0.001) {
          float rs = texture2D(uBrush, vWPos.xz * 0.11 + 0.71).r * 0.7 + texture2D(uBrush, vWPos.xz * 0.53 + 0.29).r * 0.3;
          float cover = smoothstep(0.2, 0.55, rs + uRoadSnow * 0.75 - 0.45) * min(1.0, uRoadSnow * 1.6);
          ${asphalt ? `#ifdef USE_MAP
          // (across the carriageway its uv runs 0..1; a junction's fill is mapped by the metre: no tracks there)
          // (wandering a little, as wheels do; a second, fainter pair where others went a bit wide;
          // slush in them, not bare black)
          float wob = (texture2D(uBrush, vWPos.xz * 0.035).r - 0.5) * 0.09 + (texture2D(uBrush, vWPos.xz * 0.13 + 0.4).r - 0.5) * 0.025;
          float ru = vMapUv.x + wob / uRoadLanes;
          if (ru > 0.0 && ru < 1.0) {
            float f = fract(ru * uRoadLanes);
            float rut = 1.0 - smoothstep(0.018, 0.05, min(abs(f - 0.3), abs(f - 0.7)));
            rut = max(rut, (1.0 - smoothstep(0.012, 0.035, min(abs(f - 0.36), abs(f - 0.76)))) * 0.55);
            float slush = texture2D(uBrush, vWPos.xz * 0.9 + 0.2).r;
            cover *= 1.0 - rut * (0.62 + 0.3 * slush);
            diffuseColor.rgb *= 1.0 - rut * min(1.0, uRoadSnow * 1.6) * 0.2;
          }
          #endif` : ''}
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.87, 0.9), cover * 0.92 * flatG);
          wetK *= 1.0 - cover * 0.9;
          snowLie = cover * flatG;
        }` : ''}
        diffuseColor.rgb *= 1.0 - wetK * (0.16 + 0.3 * flatG);
        // (sky lighting: the road's sheen goes glassy when it's wet)
        envGlare = uEnv * ${road && !grass ? 'mix(0.32, 1.1, wetK * flatG)' : grass || leaf ? '0.0' : '0.07'};
        envGlarePow = ${road && !grass ? 'mix(14.0, 110.0, wetK * flatG)' : '10.0'};
        ${road && !grass ? `if (uEnv > 0.001) {
          // the grain: fine, so it sparkles close up and averages out (the mip) far off; less in a puddle
          // (two sizes, turned from each other: at one size its 27 cm repeat showed as a weave down every
          // lamp's streak on a damp road)
          vec2 mg = vec2(texture2D(uBrush, vWPos.xz * 3.7).r, texture2D(uBrush, mat2(0.8, 0.6, -0.6, 0.8) * vWPos.xz * 2.23 + 0.31).r) - 0.5;
          envMicroW = vec3(mg.x, 0.0, mg.y) * 0.5 * (1.0 - 0.8 * wetK * flatG) * uEnv;
          envMicroV = (viewMatrix * vec4(envMicroW, 0.0)).xyz;
        }` : ''}
        ${road ? '' : `// fresh snow (snowing on a mountain track): a white crust on whatever faces up
        if (uSnow > 0.001) {
          float sn = texture2D(uBrush, vWPos.xz * 0.37 + 0.13).r;
          float lie = smoothstep(0.62, 0.9, wn.y) * smoothstep(0.25, 0.55, sn + uSnow * 0.35);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.95, 0.99), lie * uSnow * 0.9);
        }`}`
      )
      .replace(
        '#include <lights_toon_pars_fragment>',
        `#include <lights_toon_pars_fragment>
        // the toon light, and (sky lighting) a glare of each light off the surface, shadows and all
        void RE_Direct_World(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in ToonMaterial material, inout ReflectedLight reflectedLight) {
          RE_Direct_Toon(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
          if (envGlare > 0.0) {
            vec3 h = normalize(directLight.direction + geometryViewDir);
            float nh = saturate(dot(normalize(geometryNormal + envMicroV), h));
            float F = envFresnel(saturate(dot(geometryViewDir, h)), 0.04);
            float D = RECIPROCAL_PI * (envGlarePow * 0.5 + 1.0) * pow(nh, envGlarePow);
            reflectedLight.directDiffuse += directLight.color * saturate(dot(geometryNormal, directLight.direction)) * D * F * envGlare;
          }
        }
        #undef RE_Direct
        #define RE_Direct RE_Direct_World`
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        ${ENV_AMBIENT}
        float aoK = cityAO(vWPos);
        reflectedLight.indirectDiffuse *= aoK;
        {
          vec3 vdir = normalize(vViewPosition);
          float ndv = saturate(dot(normal, vdir));
          float fres = pow(1.0 - ndv, 3.0);
          #if NUM_HEMI_LIGHTS > 0
            reflectedLight.indirectDiffuse += hemisphereLights[0].skyColor * diffuseColor.rgb * smoothstep(0.5, 0.85, 1.0 - ndv) * 0.25 * uRim;
          #endif
          // wet sheen: flat ground mirrors the sky, strongest in puddles (read only when it's wet)
          float pud = wetK > 0.001 ? smoothstep(0.42, 0.62, texture2D(uBrush, vWPos.xz * 0.045).r) : 0.0;
          vec3 wetC = uSkyRefl;
          if (uEnv > 0.001) {
            vec3 eNw = normalize(inverseTransformDirection(normal, viewMatrix) + envMicroW);
            vec3 eR = reflect(-normalize(cameraPosition - vWPos), eNw);
            // a glance of the sky, blurred, in every surface (stone, asphalt and paint the most), more the flatter you look
            vec3 eSoft = envSoft(eR);
            eSoft = mix(vec3(dot(eSoft, vec3(0.2126, 0.7152, 0.0722))), eSoft, 0.4);
            reflectedLight.indirectDiffuse += eSoft * envFresnel(ndv, 0.02) * uEnvSheen * (1.0 - wetK * flatG) * uEnv * aoK;
            // wet: the real sky and the rooftops in it, sharp
            if (wetK > 0.001) wetC = mix(uSkyRefl, envPainted(eR) * 0.9, uEnv);
          }
          // (with the sky lighting, water's own Fresnel: dark looked down into, a mirror at a glance;
          // the painted look keeps its old, flatter sheen)
          float wetF = uEnv > 0.001 ? mix(0.05 + 0.5 * fres, 0.025 + 0.65 * fres * fres, uEnv) : 0.05 + 0.5 * fres;
          reflectedLight.indirectDiffuse += wetC * wetF * (0.45 + 0.8 * pud) * flatG * wetK;
        }
        // the street lamps on it, and the vehicles' lamps on the road (world/roadLight.js)
        ${lampLight(lite ? LAMPS.lite : LAMPS.full, road && !grass)}
        ${road && !grass ? vehicleLight(lite ? VEHICLES.lite : VEHICLES.full) : ''}`
      );
    if (detail) {
      // the wall's relief from its surface's normal map, in the face's own axes
      shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (dK > 0.001) {
          vec3 dn = texture2D(uDetailNrm, dUv).xyz * 2.0 - 1.0;
          vec3 nW = normalize(dT * dn.x * uDetailNK + dB * dn.y * uDetailNK + normalize(vWNorm) * dn.z);
          normal = normalize(mix(normal, (viewMatrix * vec4(nW, 0.0)).xyz, dK));
        }`);
    }
    if (asphalt) {
      // the cracks catch the light: a groove's sides tilted (from the detail map's normal), smoothed over under standing water
      shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (uCracks > 0.001) {
          vec2 cn = (texture2D(uCrackTex, vWPos.xz * (1.0 / 8.0)).gb - 0.5) * 2.0 * uCracks * (1.0 - wetK) * (1.0 - snowLie);
          normal = normalize(normal + (viewMatrix * vec4(cn.x, 0.0, cn.y, 0.0)).xyz * 0.5);
        }`);
    }
    if (leaf && !lite) {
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
    if (asphalt && !lite) {
      // the cracks lit from below (World.applyPreset: a look's crackGlow; the user's reference for
      // Doom City, 12 Dec, "a wet cracked road with green cracks"): where the asphalt map is both
      // dark and grooved (a crack, not a stain nor a patch), read a little blurred so the groove's
      // floor glows with its edges, and in patches (a large mask), not one 8 m tile over and over
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        if (uCrackGlow.r + uCrackGlow.g + uCrackGlow.b > 0.001) {
          vec3 ct = texture2D(uCrackTex, vWPos.xz * (1.0 / 8.0), 1.0).rgb;
          float crackK = smoothstep(0.6, 0.38, ct.r * 1.3) * smoothstep(0.07, 0.2, length(ct.gb - 0.5));
          crackK *= smoothstep(0.4, 0.62, texture2D(uBrush, vWPos.xz * 0.011 + 0.37).r);
          totalEmissiveRadiance += uCrackGlow * crackK;
        }`
      );
    }
    if (road) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `#include <opaque_fragment>
        float wetMask = wetK > 0.001 ? wetK * flatG * (0.45 + 0.55 * smoothstep(0.4, 0.6, texture2D(uBrush, vWPos.xz * 0.045).r)) : 0.0;
        gl_FragColor.a = 1.0 - wetMask;`
      );
    }
  };
  mat.customProgramCacheKey = () => `paintWorld${road ? 'Road' : ''}${asphalt ? 'Asphalt' : ''}${walls && (!PAINT.lite || PAINT.detail) ? 'Detail' : ''}${relief ? 'Relief' : ''}${grass ? 'Grass' + grass : ''}${leaf ? 'Leaf' + (leaf === 'fine' && PAINT.lite ? 'Fine' : '') : ''}${PAINT.lite ? 'Lite' : ''}`;
  if (typeof WeakRef !== 'undefined') PAINTED.push(new WeakRef(mat));
  return mat;
}

/**
 * How the painted world is shaded on this device: createMaterials({ lite })
 * sets it before anything is drawn, and every paintWorld material (the
 * city's own and the ones each track builds) compiles to match.
 *
 * lite (phones and tablets): the brush grain is read once, in the surface's
 * own plane, instead of three times across it plus a fine layer; no rain
 * stains down the walls; grass and leaves from one read each, and leaves
 * without their per-cluster normals. Six texture reads a pixel were the
 * biggest single cost of a phone's frame (2026-12-04: the painted layer was
 * ~60% of the scene's drawing work); at a phone's size the difference hardly
 * shows.
 */
export const PAINT = { lite: false, detail: false };

// (every material paintWorld made, held loosely: a phone's High detail switched on or off changes its
// shader, so each is told to build it again: repaintWorld)
const PAINTED = [];
/** A phone's High detail (Game._applyDetail): the walls' and the ground's real surfaces in the light paint too. */
export function setPaintDetail(on) {
  if (PAINT.detail === on) return false;
  PAINT.detail = on;
  for (let i = PAINTED.length - 1; i >= 0; i--) {
    const m = PAINTED[i].deref();
    if (m) m.needsUpdate = true;
    else PAINTED.splice(i, 1);
  }
  return true;
}
/** For a material whose own program key replaces paintWorld's (the terrain, the snow): the paint's variant. */
export function paintKey() {
  return (PAINT.lite ? 'Lite' : '') + (PAINT.lite && PAINT.detail ? 'Detail' : '');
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
  PAINT.lite = lite;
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
    road: toon({ map: tex.road }, { ...ROAD, asphalt: true }),
    roadOld: toon({ map: tex.roadOld }, { ...ROAD, asphalt: true }),
    curb: toon({ map: tex.curb }, { paint: 0.5, grime: 0.4, road: true }),
    paver: toon({ map: tex.paver }, ROAD),
    grass: toon({ map: tex.grass }, { paint: 0.5, grime: 0, grass: 0.8 }),
    ground: toon({ map: tex.ground }, { paint: 0.5, grime: 0, road: true, grass: 0.5 }),
    checker: toon({ map: tex.checker }, ROAD),
    // vertex-coloured, untextured (trim, roofs, concrete, props, metro, flyover)
    plain: toon({ vertexColors: true }, { paint: 1.1, grime: 1 }),
    // (the bars, rails and posts builders put on 'plain': painted steel, GeoBuilder's registerMetal)
    metal: toon({ vertexColors: true }, { paint: 0.5, grime: 0.55 }),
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
      polygonOffsetFactor: -4, // (over the paint on the road too, itself at -3: they crossed, and the light on it flickered)
      polygonOffsetUnits: -4,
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
  // (Bangkok's: its own pressed tiles, painted only where that track is raced)
  Object.defineProperty(tex.pavers, 'yaowarat', { configurable: true, get: () => (tex.paverYaowarat ||= pressedTileTexture(lite ? 512 : 1024)) });
  return m;
}


/**
 * Give a world material a real wall surface (hqAssets.js: a concrete or
 * plaster texture and its normal map), shown where WORLD_FX.uDetail is on
 * (Bandung's high-quality build). k: how strongly (0..1).
 */
export function setWallDetail(mat, wall, k = 1, { tile = 2.5, flat = false, relief = 2.2 } = {}) {
  const D = mat?.userData?.detail;
  if (!D || !wall) return;
  D.nk.value = relief; // (how strongly its normal map's relief shows: a pole wants the iron's wear, not its ribs)
  D.map.value = wall.diff;
  D.nrm.value = wall.nor;
  D.mean.value.copy(wall.mean);
  D.k.value = k;
  D.s.value = 1 / tile;
  // (flat: the material's own painted map evened out to its average colour under the real surface)
  D.flat.value = flat && mat.map?.image ? 1 : 0;
  if (D.flat.value) D.base.value.copy(meanOf(mat.map.image));
}

/** An image's or a canvas's average colour, linear (worked out once an image: a read back from the GPU's canvas). */
const MEANS = new WeakMap();
export function meanOf(image) {
  let m = MEANS.get(image);
  if (!m) MEANS.set(image, (m = meanNow(image)));
  return m.clone();
}

function meanNow(image) {
  const c = document.createElement('canvas');
  c.width = c.height = 16;
  const g = c.getContext('2d');
  g.drawImage(image, 0, 0, 16, 16);
  const d = g.getImageData(0, 0, 16, 16).data;
  const lin = (v) => Math.pow(v / 255, 2.2);
  const m = new THREE.Vector3();
  for (let i = 0; i < d.length; i += 4) m.x += lin(d[i]), m.y += lin(d[i + 1]), m.z += lin(d[i + 2]);
  return m.multiplyScalar(4 / d.length);
}
