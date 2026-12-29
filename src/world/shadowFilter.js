import * as THREE from 'three';

/**
 * Shadow edges without noise. three.js's own filter takes five samples on a disc turned by a
 * different angle at every pixel: fine dots along every shadow's edge, and a dotted pattern
 * over any wall the sun only grazes, crawling as the auto drives past (seen on Yaowarat's beams
 * and boards at dusk, 2026-12-26; it was in every city). Here the samples stand on the shadow
 * map's own grid, each a hardware 2x2 average placed and weighted so that together they make an
 * exact tent: the same softness, the same number for the same point in every frame.
 *
 * Computers: 9 samples, a tent 5 texels wide. Phones: 4, 3 texels of a map half as fine, so as
 * wide on the ground, and one sample less than before.
 *
 * The point looked up also moves off the wall by what the tent reaches sideways where the sun
 * runs along it (nothing where it stands square to it): the wall no longer shades itself.
 */
const TENT5 = /* glsl */ `
	vec3 wx = vec3( 4.0 - 3.0 * f.x, 7.0, 1.0 + 3.0 * f.x );
	vec3 wy = vec3( 4.0 - 3.0 * f.y, 7.0, 1.0 + 3.0 * f.y );
	vec3 ox = vec3( ( 3.0 - 2.0 * f.x ) / wx.x - 2.0, ( 3.0 + f.x ) / 7.0, f.x / wx.z + 2.0 ) * texel.x + base.x;
	vec3 oy = vec3( ( 3.0 - 2.0 * f.y ) / wy.x - 2.0, ( 3.0 + f.y ) / 7.0, f.y / wy.z + 2.0 ) * texel.y + base.y;
	shadow = (
		wy.x * ( wx.x * texture( shadowMap, vec3( ox.x, oy.x, shadowCoord.z ) ) + wx.y * texture( shadowMap, vec3( ox.y, oy.x, shadowCoord.z ) ) + wx.z * texture( shadowMap, vec3( ox.z, oy.x, shadowCoord.z ) ) ) +
		wy.y * ( wx.x * texture( shadowMap, vec3( ox.x, oy.y, shadowCoord.z ) ) + wx.y * texture( shadowMap, vec3( ox.y, oy.y, shadowCoord.z ) ) + wx.z * texture( shadowMap, vec3( ox.z, oy.y, shadowCoord.z ) ) ) +
		wy.z * ( wx.x * texture( shadowMap, vec3( ox.x, oy.z, shadowCoord.z ) ) + wx.y * texture( shadowMap, vec3( ox.y, oy.z, shadowCoord.z ) ) + wx.z * texture( shadowMap, vec3( ox.z, oy.z, shadowCoord.z ) ) )
	) / 144.0;`;
const TENT3 = /* glsl */ `
	vec2 wx = vec2( 3.0 - 2.0 * f.x, 1.0 + 2.0 * f.x );
	vec2 wy = vec2( 3.0 - 2.0 * f.y, 1.0 + 2.0 * f.y );
	vec2 ox = vec2( ( 2.0 - f.x ) / wx.x - 1.0, f.x / wx.y + 1.0 ) * texel.x + base.x;
	vec2 oy = vec2( ( 2.0 - f.y ) / wy.x - 1.0, f.y / wy.y + 1.0 ) * texel.y + base.y;
	shadow = (
		wy.x * ( wx.x * texture( shadowMap, vec3( ox.x, oy.x, shadowCoord.z ) ) + wx.y * texture( shadowMap, vec3( ox.y, oy.x, shadowCoord.z ) ) ) +
		wy.y * ( wx.x * texture( shadowMap, vec3( ox.x, oy.y, shadowCoord.z ) ) + wx.y * texture( shadowMap, vec3( ox.y, oy.y, shadowCoord.z ) ) )
	) / 16.0;`;

const GRID = /* glsl */ `
	vec2 texel = 1.0 / shadowMapSize;
	vec2 at = shadowCoord.xy * shadowMapSize;
	vec2 base = floor( at + 0.5 );
	vec2 f = at + 0.5 - base;
	base = ( base - 0.5 ) * texel;`;

/**
 * The map covers only so far round the auto (75-105 m each way). It used to end in a straight
 * line across the road and up every front it crossed, and that line swept over the buildings
 * ahead as the auto drove: whole fronts switching from shade to sun, one after another (the
 * user, 2026-12-27: "flickering on the buildings structures in all cities"). The last fifth of
 * it now lets the sun in little by little.
 */
const FADE = /* glsl */ `
	vec2 toEdge = abs( shadowCoord.xy - 0.5 );
	shadow = mix( shadow, 1.0, smoothstep( 0.385, 0.495, max( toEdge.x, toEdge.y ) ) );`;

/** (what reaches each vertex: the wall's lean to the light, in metres off the wall) */
const OFFSET = /* glsl */ `{
			vec3 shDepth = vec3( directionalShadowMatrix[ i ][ 0 ][ 2 ], directionalShadowMatrix[ i ][ 1 ][ 2 ], directionalShadowMatrix[ i ][ 2 ][ 2 ] );
			vec3 shAcross = vec3( directionalShadowMatrix[ i ][ 0 ][ 0 ], directionalShadowMatrix[ i ][ 1 ][ 0 ], directionalShadowMatrix[ i ][ 2 ][ 0 ] );
			float shCos = min( 1.0, abs( dot( shadowWorldNormal, shDepth ) ) / length( shDepth ) );
			float shReach = REACH / ( length( shAcross ) * directionalLightShadows[ i ].shadowMapSize.x );
			float shOff = max( directionalLightShadows[ i ].shadowNormalBias, shReach * sqrt( 1.0 - shCos * shCos ) + directionalLightShadows[ i ].shadowBias / length( shDepth ) * shCos );
			shadowWorldPosition = worldPosition + vec4( shadowWorldNormal * shOff, 0 );
			}`;

let done = false;
/** Once, before anything is compiled (Game.init). */
export function smoothShadows(lite) {
  if (done) return;
  done = true;
  const C = THREE.ShaderChunk;
  const swap = (chunk, re, text) => {
    const was = C[chunk];
    const now = was.replace(re, () => text);
    if (now === was) return console.warn('shadowFilter: three.js changed its ' + chunk), false;
    C[chunk] = now;
    return true;
  };
  // (from the texel's size to the end of its five samples: the first such function, a flat map's)
  if (!swap('shadowmap_pars_fragment', /vec2 texelSize = vec2\( 1\.0 \) \/ shadowMapSize;[\s\S]*?\) \* 0\.2;/, GRID + (lite ? TENT3 : TENT5) + FADE)) return;
  swap(
    'shadowmap_vertex',
    /shadowWorldPosition = worldPosition \+ vec4\( shadowWorldNormal \* directionalLightShadows\[ i \]\.shadowNormalBias, 0 \);/,
    OFFSET.replace('REACH', lite ? '1.6' : '2.4'),
  );
}
