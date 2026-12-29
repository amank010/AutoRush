import { makeCanvas, canvasTexture, mulberry32 } from './textures.js';
import { WORLD_FX } from './materials.js';

/**
 * Gurugram after dark (world/gurugramMats.js).
 *
 * rooms: what is lit behind the glass is the shader's own choice, floor by floor and room by room,
 * so nothing repeats along a street: whole floors of offices at work, single rooms in others, some
 * floors dark; a floor shares its light (a cool white, a neutral, a warm one). It is told from the
 * wall's uv, which counts panes and floors in whole repeats of its picture (cols by rows of them),
 * every building's moved on by its own amount (ownRooms, gurugramKit.js); u under 64 has no room
 * behind it (rails, windscreens). u from 192: one row of panes to a floor, not two.
 *  - deep: (the full build) the ceiling with its rows of lights, the back wall, the desks, where the
 *    eye's ray meets them, so that they move behind the panes as you pass;
 *  - else a picture of a lit room in every pane (the emissive map), as phones and the town behind have it.
 * office: how many of its floors are lit from end to end, how many room by room; the rest are dark.
 */
export function rooms(mat, { cols = 8, rows = 3, bay = 6, whole = 0.36, some = 0.82, of = 0.28, deep = false, warm = 0.18, key = '' } = {}) {
  const base = mat.onBeforeCompile, f = (n) => n.toFixed(3);
  mat.onBeforeCompile = (shader, r) => {
    base(shader, r);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        float rmH(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }`)
      .replace('#include <emissivemap_fragment>', `{
          vec3 room = vec3(0.0);
          vec2 rU = vMapUv;
          if (rU.x >= 64.0 && totalEmissiveRadiance.r > 0.1) {
            bool one = rU.x >= 192.0;
            if (one) rU.y *= 2.0;
            vec2 rc = rU * vec2(${f(cols)}, ${f(rows)}), id = floor(rc), rf = rc - id;
            float hf = rmH(vec2(id.y, 3.0));
            float bay = floor((id.x + floor(hf * 13.0)) / ${f(bay)});
            float hr = rmH(vec2(bay + 17.0, id.y));
            float lit = hf < ${f(whole)} ? step(0.09, hr) : hf < ${f(some)} ? step(${f(1 - of)}, hr) : step(0.95, hr);
            float ht = rmH(vec2(hf < ${f(whole)} ? 1.0 : bay, id.y + 0.5));
            vec3 hue = ht < ${f(0.5 - warm)} ? vec3(0.84, 0.94, 1.0) : ht < ${f(1 - warm)} ? vec3(1.0, 0.94, 0.82) : vec3(1.0, 0.77, 0.5);
            // (a dark one still has the light of a passage in it)
            float level = (0.6 + 0.6 * fract(ht * 7.31)) * (lit > 0.5 ? 1.0 : 0.05);
            ${deep ? DEEP : FLAT}
          }
          totalEmissiveRadiance *= room;
        }`);
  };
  const k = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => k() + 'Rooms' + key + (deep ? 'D' : '');
  return mat;
}
/** The picture of a lit room (the emissive map), in the floor's light. */
const FLAT = /* glsl */ 'room = hue * level * texture2D(emissiveMap, rU).rgb;';
/** The room itself: x along the wall, y up from its floor, z in from the glass, in metres. */
const DEEP = /* glsl */ `
  float hp = rmH(id + 5.0), px = distance(cameraPosition, vWPos) * 0.0013;
  vec3 Vr = normalize(cameraPosition - vWPos), Nr = normalize(vWNorm), Tr = normalize(vec3(Nr.z + 1e-4, 0.0, -Nr.x));
  vec3 rd = vec3(-dot(Vr, Tr), -Vr.y, max(dot(Vr, Nr), 0.05));
  rd.y = abs(rd.y) < 0.002 ? 0.002 : rd.y;
  float y = one ? 0.95 + rf.y * 2.05 : rf.y * 4.0;
  vec3 ro = vec3(rc.x * 1.35, y, 0.0);
  float ty = ((rd.y > 0.0 ? 3.0 : 0.0) - y) / rd.y, tz = (5.0 + 5.0 * hr) / rd.z, c;
  if (ty < tz) {
    vec3 h = ro + rd * max(ty, 0.0);
    if (rd.y > 0.0) {
      // the ceiling: rows of light panels (their pattern let go before it is finer than a pixel)
      vec2 g = vec2(h.x / 2.7, h.z / 2.4 + hr), w = px * vec2(0.37, 0.42 * rd.z / max(rd.y, 0.03)), q = abs(fract(g) - 0.5);
      float on = (1.0 - smoothstep(0.23 - w.x, 0.25 + w.x, q.x)) * (1.0 - smoothstep(0.06 - w.y, 0.08 + w.y, q.y));
      c = 0.42 + mix(on, 0.067, clamp(max(w.x, w.y) * 2.0 - 0.3, 0.0, 1.0)) * 3.0;
    } else c = 0.12 + 0.14 * rmH(floor(h.xz / vec2(1.7, 1.2)) + 3.0);
    c *= exp(-h.z * 0.06);
  } else {
    // the back wall: doors, glazed rooms, cupboards
    vec3 h = ro + rd * tz;
    float k = rmH(vec2(floor(h.x / 1.7), id.y + 9.0));
    c = (0.26 + 0.05 * h.y) * (k < 0.18 && h.y < 2.2 ? 0.4 : k > 0.8 ? 1.3 : 1.0);
  }
  // cupboards and desk backs along the glass; a blind down
  if (hp < 0.42 && y < 0.55 + hp * 1.3) c *= 0.34;
  if (hp > 0.88 && y > 3.0 - (hp - 0.88) * 22.0) c = 0.4;
  if (!one) c *= 1.0 - smoothstep(2.95, 3.05, y); // (the spandrel before the slab)
  room = hue * level * c * glassK;`;

/** Lit from the street at night: brightest at its foot, gone a few floors up, where the sky's own light falls off too (above the lamps a wall is a dim thing between lit windows); hardly any on what faces up. */
export function uplit(mat) {
  const base = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, r) => {
    base(shader, r);
    shader.uniforms.uDayUp = WORLD_FX.uDaylight;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uDayUp;')
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
      {
        float up = 1.0 - 0.6 * (1.0 - smoothstep(0.0, 0.4, uDayUp)) * smoothstep(2.0, 17.0, vWPos.y);
        reflectedLight.directDiffuse *= up;
        reflectedLight.indirectDiffuse *= up;
      }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance *= diffuseColor.rgb * vec3(1.12, 0.93, 0.7) * mix(1.0, 0.12, smoothstep(-0.1, 0.8, normalize(vWNorm).y)) * (0.15 + 0.85 * exp(-max(vWPos.y - 1.5, 0.0) * 0.13));`);
  };
  const key = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => key() + 'Uplit';
  return mat;
}

let LIT = null;
/** Every pane of the curtain wall (8 by 6, two rows to a floor) with the lights on behind it, in greys: for phones. */
export function litPanes() {
  if (LIT) return LIT;
  const S = 512, c = makeCanvas(S, S), g = c.getContext('2d'), r = mulberry32(404), w = S / 8, H = S / 3;
  const grey = (v) => `rgb(${v},${v},${v})`;
  for (let j = 0; j < 3; j++) {
    const y = j * H;
    // (from the top: the spandrel, the ceiling and its lights, the back wall, the desks)
    g.fillStyle = '#000';
    g.fillRect(0, y, S, H);
    const l = g.createLinearGradient(0, y + H * 0.25, 0, y + H);
    l.addColorStop(0, grey(178));
    l.addColorStop(0.42, grey(150));
    l.addColorStop(0.46, grey(104));
    l.addColorStop(1, grey(74));
    g.fillStyle = l;
    g.fillRect(0, y + H * 0.25, S, H * 0.75);
    for (let k = 0; k < 8; k++) for (const [a, b] of [[0.29, 5], [0.36, 4], [0.42, 3]]) {
      g.fillStyle = grey(255);
      g.fillRect(k * w + 10 + j * 5, y + H * a, w * 0.55, b);
    }
    for (let k = 0; k < 8; k++) {
      const q = r();
      if (q < 0.45) {
        g.fillStyle = grey(30);
        g.fillRect(k * w, y + H * (0.8 + r() * 0.08), w, H);
      } else if (q > 0.86) {
        g.fillStyle = grey(112);
        g.fillRect(k * w, y + H * 0.25, w, H * (0.3 + r() * 0.4));
      }
    }
  }
  g.fillStyle = '#000';
  for (let i = 0; i <= 8; i++) g.fillRect(i * w - 2, 0, 4, S);
  for (let j = 0; j <= 6; j++) g.fillRect(0, (j * S) / 6 - 2, S, 4);
  return (LIT = canvasTexture(c, { repeat: true, aniso: 4 }));
}
