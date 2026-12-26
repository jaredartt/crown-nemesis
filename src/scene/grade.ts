/**
 * The colour grade, done where three.js tone maps so it costs no extra pass: a soft shoulder for bright
 * light, a touch more contrast and colour, shadows leaning blue and highlights warm. Cards and effects
 * opt out (toneMapped: false) so the art keeps its own colours.
 */
import * as THREE from 'three';

const GRADE = /* glsl */ `vec3 CustomToneMapping( vec3 color ) {
  color *= toneMappingExposure;
  vec3 over = max( color - 0.72, 0.0 );
  color = min( color, vec3( 0.72 ) ) + over / ( 1.0 + over * 2.6 );
  float light = dot( color, vec3( 0.2126, 0.7152, 0.0722 ) );
  color = mix( vec3( light ), color, 1.14 );
  color *= mix( vec3( 0.93, 0.95, 1.09 ), vec3( 1.07, 1.01, 0.93 ), smoothstep( 0.04, 0.55, light ) );
  color = pow( max( color, 0.0 ) / 0.22, vec3( 1.09 ) ) * 0.22;
  return saturate( color );
}`;

THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', GRADE);

export const setGrade = (renderer: THREE.WebGLRenderer, on: boolean) => {
  renderer.toneMapping = on ? THREE.CustomToneMapping : THREE.NoToneMapping;
};
