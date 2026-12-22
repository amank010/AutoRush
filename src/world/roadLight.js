/**
 * The street's own lights, on everything (2026-12-22, from the user's NFS
 * references: Racing Game/Realism). No three.js in here, only GLSL and
 * numbers, so materials.js, PostFX and the vehicles can all share it.
 *
 *  - street lamps: the nearest few (World._envLamps) light the road, the
 *    walls, the trees, the people and the vehicles as they pass under, and
 *    streak down a damp road towards you;
 *  - vehicle lamps: each auto's tail lamps throw red on the road behind it
 *    (brighter as it brakes) and run down the wet asphalt in it, its
 *    headlamps a pale pool ahead (World.setVehicleLights);
 *  - the air (PostFX): the glow round and under each lamp, and a low mist.
 *
 * None of these are three.js lights: those are in every lit shader whether
 * near or not, and switching one recompiles them all.
 */

/** How many street lamps light a pixel: the nearest eight on a computer, four on a phone. */
export const LAMPS = { full: 8, lite: 4 };
/** How many vehicles' lamps show on the road: the player's and the nearest. */
export const VEHICLES = { full: 6, lite: 3 };
/** How far a lamp's light reaches (m). */
const REACH = 34;

/** One lamp's light on a surface at p facing n: xyz the lamp, w how much it counts. */
const LAMP_FN = /* glsl */ `
  float lampLit(vec4 L, vec3 p, vec3 n) {
    vec3 ld = L.xyz - p;
    float d2 = dot(ld, ld);
    float win = 1.0 - d2 * ${(1 / (REACH * REACH)).toFixed(7)};
    if (L.w <= 0.0 || win <= 0.0) return 0.0;
    vec3 l = ld * inversesqrt(d2);
    // (a street lamp shines down: what's above its head gets none)
    return L.w * win * win * smoothstep(-0.05, 0.4, l.y) * clamp(dot(n, l) * 0.8 + 0.2, 0.0, 1.0) / (1.0 + d2 * 0.03);
  }
`;

/** Vertex shader: a vehicle's or a person's share of the lamps, one sum a vertex (materials.js, withCityAO). */
export const LAMP_VERTEX_PARS = /* glsl */ `
  uniform vec4 uEnvLamps[8];
  uniform vec3 uLampLight;
  uniform vec3 uCityGlow;
  varying vec3 vLampL;
  ${LAMP_FN}
`;
export const lampVertex = (n) => /* glsl */ `
  vLampL = uCityGlow;
  if (uLampLight.r > 0.001) {
    #ifdef USE_INSTANCING
      vec3 lampP = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
      vec3 lampN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);
    #else
      vec3 lampP = (modelMatrix * vec4(transformed, 1.0)).xyz;
      vec3 lampN = normalize(mat3(modelMatrix) * objectNormal);
    #endif
    float lampSum = 0.0;
    for (int i = 0; i < ${n}; i++) lampSum += lampLit(uEnvLamps[i], lampP, lampN);
    vLampL += uLampLight * lampSum;
  }
`;

/**
 * Fragment shader, an auto's canvas canopy (vehicles/autoModel.js): what the lamps leave on
 * the cloth itself. A lamp's light times a black cloth's colour is still black, so a black
 * canopy never changed under any lamp (the user, 23 Dec: "the roof of auto look plain black
 * even when the lamp light is hitting on roof"). Real ones are oiled or vinyl cloth, whatever
 * the dye: its weave scatters a little of any light, and its skin has a dull sheen, broad
 * over the curve of the roof, sliding along it as the auto goes under the lamp, brighter wet.
 * p: the point, n: its normal, v: towards the eye (all in the world's space).
 */
export const canopyPars = (n) => /* glsl */ `
  uniform vec4 uEnvLamps[8];
  uniform vec3 uLampLight;
  uniform vec3 uCityGlow;
  uniform float uWet;
  vec3 canopyLit(vec3 p, vec3 n, vec3 v) {
    // the city's glow in the sky, on what faces up: its shape against the road, lamps or none
    vec3 c = uCityGlow * (0.06 + 0.22 * max(n.y, 0.0));
    if (uLampLight.r <= 0.001) return c;
    float weave = 0.0, sheen = 0.0;
    for (int i = 0; i < ${n}; i++) {
      vec4 L = uEnvLamps[i];
      if (L.w <= 0.0) continue;
      vec3 l = L.xyz - p;
      float d2 = dot(l, l);
      l *= inversesqrt(d2);
      float nl = dot(n, l);
      if (nl <= 0.0) continue;
      float k = L.w / (1.0 + d2 * 0.022);
      float nh = max(dot(n, normalize(l + v)), 0.0);
      weave += k * nl;
      sheen += k * smoothstep(0.0, 0.25, nl) * (pow(nh, 9.0) * 0.32 + pow(nh, 44.0) * (0.95 + 1.6 * uWet));
    }
    return c + uLampLight * (weave * 0.022 + sheen * 0.25);
  }
`;

/** Fragment shader, the world's materials (paintWorld): the declarations. */
export const lampPars = (vehicles) => /* glsl */ `
  uniform vec3 uLampLight;
  uniform vec3 uCityGlow; // (a city's night sky, lit from below: what no lamp reaches is dim, not black)
  ${LAMP_FN}
  ${vehicles ? `uniform vec4 uVeh[6];   // each vehicle's tail lamps: xyz between them, w how bright
  uniform vec4 uVehDir[6]; // its heading (x, z), how bright its headlamps, its length (m)` : ''}
`;

/**
 * The street lamps' light, added after the ambient's own (it isn't dimmed by
 * the city's shade map: a lamp is what lights a street the sky doesn't).
 * road: they also streak down it, long and soft on a dry road, bright and
 * sharp on a damp one. Needs vWPos, diffuseColor, normal, wetK, flatG, aoK.
 */
export const lampLight = (n, road) => /* glsl */ `
  reflectedLight.indirectDiffuse += uCityGlow * diffuseColor.rgb * mix(0.55, 1.0, aoK);
  if (uLampLight.r > 0.001) {
    vec3 lnW = inverseTransformDirection(normal, viewMatrix);
    float lampSum = 0.0;
    for (int i = 0; i < ${n}; i++) lampSum += lampLit(uEnvLamps[i], vWPos, lnW);
    reflectedLight.indirectDiffuse += uLampLight * lampSum * diffuseColor.rgb * mix(0.6, 1.0, aoK);
    ${road ? `vec3 lvd = normalize(cameraPosition - vWPos);
    vec3 lnG = normalize(lnW + envMicroW * 0.4);
    float lpw = mix(22.0, 240.0, wetK * flatG);
    float lampStreak = 0.0;
    for (int i = 0; i < ${n}; i++) {
      vec4 L = uEnvLamps[i];
      if (L.w <= 0.0) continue;
      vec3 ld = L.xyz - vWPos;
      float d2 = dot(ld, ld);
      ld *= inversesqrt(d2);
      vec3 h = normalize(ld + lvd);
      float F = envFresnel(saturate(dot(lvd, h)), 0.04);
      lampStreak += L.w * pow(saturate(dot(lnG, h)), lpw) * (lpw + 2.0) * 0.125 * F / (1.0 + d2 * 0.02);
    }
    // (broken up by the asphalt's grain, or it hangs on the road like a pane of light)
    lampStreak *= 0.35 + 1.3 * texture2D(uBrush, vWPos.xz * 0.9 + 0.43).r;
    reflectedLight.indirectDiffuse += uEnvLampCol * lampStreak * (0.35 + 0.9 * wetK * flatG);` : ''}
  }
`;

/**
 * The vehicles' lamps on the road (and the footpaths): behind each auto its
 * tail lamps' red, a pool that spreads and fades over a dozen metres and,
 * on a damp road, a long streak of each lamp running towards you; ahead of
 * it the headlamps' pale fan. The player's own beam is fx/HeadlightPool's.
 */
export const vehicleLight = (n) => /* glsl */ `
  for (int i = 0; i < ${n}; i++) {
    vec4 T = uVeh[i];
    vec4 D = uVehDir[i];
    if (T.w + D.z <= 0.0) continue;
    vec2 rel = vWPos.xz - T.xz;
    if (dot(rel, rel) > 900.0) continue;
    // (only the road it is on: not the one under its flyover)
    float level = (1.0 - smoothstep(1.0, 2.2, abs(vWPos.y + 0.7 - T.y))) * flatG;
    if (level <= 0.0) continue;
    float along = dot(rel, D.xy);
    float lat = dot(rel, vec2(-D.y, D.x));
    vec3 red = vec3(1.0, 0.055, 0.03);
    if (T.w > 0.0) {
      float back = max(-along, 0.0);
      float w = 0.62 + back * 0.3;
      float pool = exp(-lat * lat / (w * w)) * smoothstep(0.25, -0.5, along) / (1.0 + back * back * 0.16);
      reflectedLight.indirectDiffuse += red * T.w * level * pool * (diffuseColor.rgb * 2.6 + 0.012);
      // each lamp mirrored in the road: a streak, longer and duller the drier it is
      vec3 vvd = normalize(cameraPosition - vWPos);
      vec3 vn = normalize(vec3(0.0, 1.0, 0.0) + envMicroW * 0.6);
      float vpw = mix(60.0, 420.0, wetK);
      float st = 0.0;
      for (int k = 0; k < 2; k++) {
        vec3 vl = vec3(T.x - D.y * (float(k) - 0.5) * 1.02, T.y, T.z + D.x * (float(k) - 0.5) * 1.02) - vWPos;
        float d2 = dot(vl, vl);
        vl *= inversesqrt(d2);
        st += pow(saturate(dot(vn, normalize(vl + vvd))), vpw) * (0.05 + pow(1.0 - saturate(dot(vvd, vn)), 3.0)) / (1.0 + d2 * 0.02);
      }
      reflectedLight.indirectDiffuse += red * T.w * level * st * mix(0.35, 3.4, wetK);
    }
    if (D.z > 0.0) {
      float f = along - D.w;
      if (f > 0.0 && f < 24.0) {
        float w = 0.8 + f * 0.27;
        float k = 1.0 - f / 24.0;
        reflectedLight.indirectDiffuse += vec3(1.0, 0.93, 0.78) * D.z * level * exp(-lat * lat / (w * w)) * smoothstep(0.0, 2.5, f) * k * k * diffuseColor.rgb;
      }
    }
  }
`;

/**
 * The air, for PostFX's finished picture: col as the eye gets it from `dist`
 * metres along dir.
 *
 *  - lampAir: the light each street lamp scatters towards you from the haze
 *    along the whole ray, in closed form (the integral of 1/distance² along
 *    a line: Sun et al., "A Practical Analytic Single Scattering Model",
 *    SIGGRAPH 2005, the uniform, unabsorbed case), and only where the ray
 *    passes under the lamp's shade, so each hangs a soft cone of light;
 *  - mist: a layer lying on the ground, thinning out with height (its depth
 *    along the ray in closed form too), in slow patches on the wind.
 */
export const AIR_PARS = /* glsl */ `
  uniform vec4 uLamps[8];
  uniform vec3 lampAir;  // the lamps' colour times how thick the air is (black: none)
  uniform vec4 mist;     // how thick at the ground, 1 / how high it goes, the ground's height, the wind's drift
  uniform vec3 mistColor;
  uniform vec3 mistSun;
  uniform vec3 mistSunDir;
  uniform sampler2D tAirNoise;
  vec3 airOver(vec3 col, vec3 ro, vec3 dir, float dist) {
    if (mist.x > 0.0) {
      float D = min(dist, 900.0);
      float k = mist.y;
      float up = abs(dir.y) < 1e-4 ? 1e-4 : dir.y;
      float od = mist.x * exp(-max(ro.y - mist.z, 0.0) * k) * (1.0 - exp(-clamp(up * k * D, -14.0, 40.0))) / (up * k);
      // (patches, from where along the ray the layer is seen through)
      vec2 at = (ro + dir * min(D, 70.0 + 0.25 * D)).xz;
      float n = textureLod(tAirNoise, at * 0.0045 + vec2(mist.w, mist.w * 0.6), 2.0).r * 0.65 + textureLod(tAirNoise, at * 0.013 - vec2(mist.w * 1.7, mist.w), 2.0).r * 0.35;
      // (patches low down only: looking up through the layer they'd hang in the sky like curtains)
      od *= mix(1.0, mix(0.25, 1.9, smoothstep(0.34, 0.66, n)), 1.0 - smoothstep(0.0, 0.07, dir.y));
      // (none at the bonnet: the road round the auto stays clear)
      float a = (1.0 - exp(-max(od, 0.0))) * smoothstep(8.0, 60.0, dist);
      col = mix(col, mix(mistColor, mistSun, pow(max(dot(dir, mistSunDir), 0.0), 6.0)), min(a, 0.86));
    }
    if (lampAir.r > 0.0) {
      float D = min(dist, 160.0);
      float glow = 0.0;
      for (int i = 0; i < LAMPS_N; i++) {
        vec4 L = uLamps[i];
        if (L.w <= 0.0) continue;
        vec3 q = ro - L.xyz;
        float b = dot(dir, q);
        float s = inversesqrt(max(dot(q, q) - b * b, 0.05));
        float along = s * (atan((D + b) * s) - atan(b * s));
        // where the ray comes nearest the lamp: under it, inside its cone of light, or not
        vec3 near = q + dir * clamp(-b, 0.0, D);
        float cone = smoothstep(1.9, 0.5, length(near.xz) / max(-near.y, 0.12)) * step(near.y, 0.0);
        glow += L.w * along * (0.22 + 0.78 * cone);
      }
      col += lampAir * glow;
    }
    return col;
  }
`;
