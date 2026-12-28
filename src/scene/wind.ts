/** Shader patches for the scenery: a light breeze for the banners, and surface texture. */
import * as THREE from 'three';
import { addDetail, detailUniforms, quality, type Surface } from './surface';

export type WindKind = 'flags';

/** Seconds, shared by every swaying material. */
export const windTime = { value: 0 };

// banner cloth hangs from y = 1.16 and is 0.82 long (see island.ts)
const FLAG = `
  float hang = clamp((1.16 - position.y) / 0.82, 0.0, 1.0);
  float phase = uWindTime * 3.0 - hang * 4.2 + position.x * 5.5 + position.z * 2.3;`;

const BEND: Record<WindKind, string> = {
  flags: `${FLAG}
    transformed.z += sin(phase) * 0.048 * hang;
    transformed.x += sin(uWindTime * 1.7 + position.x) * 0.02 * hang;`,
};

// without this the cloth moves but its shading doesn't, and the ripple is invisible
const FLAG_NORMAL = `{${FLAG}
  float fx = cos(phase) * 5.5 * 0.048 * hang;
  float fy = -0.048 / 0.82 * (sin(phase) - 4.2 * hang * cos(phase));
  objectNormal = normalize(vec3(-fx, -fy, 1.0)) * sign(objectNormal.z);
}`;

/** The sun as the shaders see it, refreshed every frame by the stage. */
export const sunLight = { direction: { value: new THREE.Vector3(0, 1, 0) }, colour: { value: new THREE.Color() } };

/** How much light comes through each thin surface. */
const THIN: Partial<Record<Surface, number>> = { fabric: 0.3 };

// shade carried in the vertex colours, where a shape has any
const OCCLUSION = `#if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )
  diffuseColor.rgb *= mix(vec3(1.0), vColor.rgb, uQuality);
#endif`;

// cheap subsurface scattering: banners glow when the sun is behind them
const TRANSLUCENT = `
  if (uQuality > 0.5) {
    vec3 towardsSun = normalize((viewMatrix * vec4(uSunDirection, 0.0)).xyz);
    float behind = pow(saturate(dot(geometryViewDir, -towardsSun) * 0.5 + 0.5), 2.0);
    float wrap = saturate(dot(-geometryNormal, towardsSun) * 0.6 + 0.4);
    reflectedLight.directDiffuse += diffuseColor.rgb * uSunColour * behind * wrap * uThin;
  }`;

/** Patch a material so that it sways, wears its surface maps, or both. */
export function dress<T extends THREE.Material>(material: T, wind?: WindKind, surface?: Surface): T {
  // ask for the maps now, so loading can wait for them
  const detail = surface ? detailUniforms(surface) : null;
  const thin = (surface && THIN[surface]) || 0;
  material.onBeforeCompile = (shader) => {
    let vertex = shader.vertexShader;
    shader.uniforms.uQuality = quality;
    if (detail) {
      Object.assign(shader.uniforms, detail);
      const detailed = addDetail(vertex, shader.fragmentShader);
      vertex = detailed.vertex;
      shader.fragmentShader = detailed.fragment.replace('#include <color_fragment>', OCCLUSION);
    } else if (shader.fragmentShader.includes('#include <color_fragment>')) {
      shader.fragmentShader = `uniform float uQuality;\n${shader.fragmentShader.replace('#include <color_fragment>', OCCLUSION)}`;
    }
    if (thin) {
      Object.assign(shader.uniforms, { uThin: { value: thin }, uSunDirection: sunLight.direction, uSunColour: sunLight.colour });
      shader.fragmentShader = `uniform float uThin;\nuniform vec3 uSunDirection;\nuniform vec3 uSunColour;\n${shader.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>${TRANSLUCENT}`)}`;
    }
    if (wind) {
      shader.uniforms.uWindTime = windTime;
      vertex = `uniform float uWindTime;\n${vertex}`;
      vertex = vertex.replace('#include <begin_vertex>', `#include <begin_vertex>\n{${BEND[wind]}\n}`);
      if (wind === 'flags') vertex = vertex.replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${FLAG_NORMAL}`);
    }
    shader.vertexShader = vertex;
  };
  // the textures and strengths are uniforms, so one program serves every surface
  material.customProgramCacheKey = () => `dress-${wind ?? 'still'}-${surface ? 'detail' : 'plain'}-${thin ? 'thin' : 'solid'}-${material.type}`;
  return material;
}
