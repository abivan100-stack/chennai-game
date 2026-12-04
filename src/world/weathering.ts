import * as THREE from 'three';

/**
 * Chennai walls are never clean: black monsoon streaks run down them, damp and road splash creep
 * up the foot, sun fades the paint in patches. Done in world space in the fragment shader, so it
 * spans whole buildings (the facade tile repeats every 6 m; this doesn't) and costs no geometry,
 * textures or draw calls. Some walls come out much dirtier than others (DIRT_SCALE noise).
 */
const STREAK = 0.5; // how dark the darkest streak gets (share of the wall colour)
const DAMP = 0.6; // rising damp at the foot of the wall
const DAMP_H = 0.75; // metres, average height of the damp line
const FADE = 0.35; // sun-faded patches: share pulled towards grey-yellow
const PATCHES = 0.05; // +- brightness of large uneven-paint patches
const DIRT_SCALE = 0.035; // 1 / metres: how big the dirty / clean regions are

/** Rain soaks the plaster: walls darken (most at the foot and in the streaks). */
const WET_DARK = 0.25;
const wet = { value: 0 };
/** 0 = dry, 1 = heavy rain (weather.rain). */
export function setWallWet(f: number) {
  wet.value = f;
}

const f = (x: number) => x.toFixed(4);

const GLSL = /* glsl */ `
float wxHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float wxNoise( vec2 p ) {
  vec2 i = floor( p ), u = fract( p );
  u = u * u * ( 3.0 - 2.0 * u );
  return mix( mix( wxHash( i ), wxHash( i + vec2( 1.0, 0.0 ) ), u.x ),
              mix( wxHash( i + vec2( 0.0, 1.0 ) ), wxHash( i + vec2( 1.0, 1.0 ) ), u.x ), u.y );
}
uniform float uWallWet;
vec3 wxApply( vec3 c, vec3 p, vec3 n, float amount ) {
  float vert = 1.0 - smoothstep( 0.3, 0.7, abs( n.y ) );
  bool sideX = abs( n.x ) > abs( n.z );
  float along = sideX ? p.z : p.x; // horizontal position along the wall
  float across = sideX ? p.x : p.z; // which wall (parallel walls differ)
  float dirty = wxNoise( vec2( along, p.y * 0.6 + across ) * ${f(DIRT_SCALE)} + vec2( 3.1, 7.7 ) );
  dirty = smoothstep( 0.3, 0.85, dirty );
  // Streaks: thin columns stretched tall, each with its own start height.
  float col = floor( along * 2.5 );
  float s = wxNoise( vec2( along * 2.5, p.y * 0.18 + wxHash( vec2( col, across ) ) * 9.0 ) );
  float streak = smoothstep( 0.5, 0.92, s ) * dirty * vert;
  // Damp line: wavy, higher on dirty walls.
  float line = ${f(DAMP_H)} * ( 0.6 + 0.6 * wxNoise( vec2( along * 0.9, across ) ) ) * ( 0.6 + 0.6 * dirty );
  float damp = ( 1.0 - smoothstep( line * 0.35, line, p.y ) ) * step( -0.3, p.y ) * vert;
  float patchN = wxNoise( vec2( along + across, p.y ) * 0.3 ) - 0.5;
  float fadeN = smoothstep( 0.55, 0.8, wxNoise( vec2( along + across * 0.7, p.y ) * 0.12 + 11.0 ) );
  float lum = dot( c, vec3( 0.3, 0.59, 0.11 ) );
  vec3 o = mix( c, vec3( lum ) * vec3( 1.05, 1.0, 0.88 ), fadeN * ${f(FADE)} );
  o *= 1.0 + patchN * ${f(PATCHES)} * 2.0;
  o *= mix( vec3( 1.0 ), vec3( 0.55, 0.55, 0.5 ), streak * ${f(STREAK)} * 2.0 );
  o *= mix( vec3( 1.0 ), vec3( 0.6, 0.53, 0.42 ), damp * ${f(DAMP)} );
  o *= 1.0 - uWallWet * vert * ${f(WET_DARK)} * ( 0.6 + 0.4 * max( streak, damp ) );
  return mix( c, o, amount );
}
`;

/**
 * Chain weathering onto a material's shader (after any other onBeforeCompile). Static meshes only:
 * the position is read in model space through modelMatrix. glass: the material is a facade
 * patched by windowDepth.ts, whose window glass (winGlass) stays clean.
 */
export function addWeathering(m: THREE.MeshStandardMaterial, glass = false) {
  const prev = m.onBeforeCompile;
  const prevKey = m.customProgramCacheKey;
  m.onBeforeCompile = (shader, renderer) => {
    prev.call(m, shader, renderer);
    shader.uniforms.uWallWet = wet;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWxPos;\nvarying vec3 vWxNrm;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvWxPos = ( modelMatrix * vec4( position, 1.0 ) ).xyz;\nvWxNrm = mat3( modelMatrix ) * normal;',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWxPos;\nvarying vec3 vWxNrm;\n${GLSL}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>\ndiffuseColor.rgb = wxApply( diffuseColor.rgb, vWxPos, normalize( vWxNrm ), ${glass ? '1.0 - winGlass' : '1.0'} );`,
      );
  };
  const base = prevKey === THREE.Material.prototype.customProgramCacheKey ? prev.toString() : prevKey.call(m);
  m.customProgramCacheKey = () => `${base}|weather${glass ? 'G' : ''}`;
  m.needsUpdate = true;
}
