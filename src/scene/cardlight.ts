/**
 * Light on the cards. Each card gets a normal map worked out from its own picture, so the sun and the
 * torches find a surface to play over, and it takes the shadows of whatever stands near it. The light is
 * measured against what a flat card in the open would get: in plain daylight the art keeps its own
 * colours, and only relief, shadow, nightfall and firelight move it.
 */
import * as THREE from 'three';
import type { CardDef } from '../engine/types';
import { artPixels } from './textures';

/** 0 in daylight, 1 in the dead of night. */
export const cardNight = { value: 0 };

const SIZE = 192;
const DEPTH = 19; // how far the light and dark of a picture stand out from each other
const maps = new Map<string, THREE.CanvasTexture>();

/** A running-sum box blur, along the rows and then down the columns. */
function blur(height: Float32Array, radius: number) {
  const out = new Float32Array(height.length);
  const line = (from: Float32Array, to: Float32Array, step: number, across: number) => {
    for (let i = 0; i < SIZE; i++) {
      const start = i * across;
      const at = (k: number) => from[start + Math.max(0, Math.min(SIZE - 1, k)) * step];
      let sum = 0;
      for (let k = -radius; k <= radius; k++) sum += at(k);
      for (let k = 0; k < SIZE; k++) {
        to[start + k * step] = sum / (radius * 2 + 1);
        sum += at(k + radius + 1) - at(k - radius);
      }
    }
  };
  const mid = new Float32Array(height.length);
  line(height, mid, 1, SIZE);
  line(mid, out, SIZE, 1);
  return out;
}

function paint(canvas: HTMLCanvasElement, pixels: Uint8ClampedArray | null) {
  const g = canvas.getContext('2d')!;
  const image = g.createImageData(SIZE, SIZE);
  const light = new Float32Array(SIZE * SIZE);
  if (pixels) for (let i = 0; i < light.length; i++) light[i] = (pixels[i * 4] * 0.2126 + pixels[i * 4 + 1] * 0.7152 + pixels[i * 4 + 2] * 0.0722) / 255;
  // broad shapes give a card its body, the finer lines its grain
  const broad = blur(blur(light, 5), 5);
  const fine = blur(light, 1);
  const height = broad.map((v, i) => v * 0.86 + fine[i] * 0.14);
  const at = (x: number, y: number) => height[Math.max(0, Math.min(SIZE - 1, y)) * SIZE + Math.max(0, Math.min(SIZE - 1, x))];
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      // rows run downwards on a canvas and upwards in a normal map, hence the signs
      const nx = (at(x - 1, y) - at(x + 1, y)) * DEPTH;
      const ny = (at(x, y + 1) - at(x, y - 1)) * DEPTH;
      const length = Math.hypot(nx, ny, 1);
      image.data.set([(nx / length) * 127.5 + 127.5, (ny / length) * 127.5 + 127.5, (1 / length) * 127.5 + 127.5, 255], (y * SIZE + x) * 4);
    }
  g.putImageData(image, 0, 0);
}

/** The relief of a card's picture, made once and shared by every copy of that card. */
function reliefOf(card: CardDef) {
  const key = `${card.id} ${card.art.src} ${JSON.stringify(card.art.token)}`;
  let map = maps.get(key);
  if (map) return map;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const pixels = artPixels(card, SIZE);
  paint(canvas, pixels);
  map = new THREE.CanvasTexture(canvas);
  map.anisotropy = 4;
  if (pixels) maps.set(key, map); // a picture still on its way stays flat, and is tried again next time
  return map;
}

const SHADE = /* glsl */ `{
  // what this card would get lying flat in the open
  vec3 open = vec3(0.0);
  #if NUM_DIR_LIGHTS > 0
    for (int i = 0; i < NUM_DIR_LIGHTS; i++) open += directionalLights[i].color * saturate(dot(nonPerturbedNormal, directionalLights[i].direction));
  #endif
  #if NUM_HEMI_LIGHTS > 0
    for (int i = 0; i < NUM_HEMI_LIGHTS; i++) open += getHemisphereLightIrradiance(hemisphereLights[i], nonPerturbedNormal);
  #endif
  open *= RECIPROCAL_PI;
  // and what it does get, relief, shadows and torches included
  vec3 lit = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
  const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
  float got = max(dot(lit, LUMA), 0.001);
  float shade = clamp(pow(got / max(dot(open, LUMA), 0.001), 0.85), 0.42, 1.35);
  vec3 tint = mix(vec3(1.0), clamp(lit / got, 0.4, 1.9), 0.4);
  // a faint sheen where the relief turns to the sun, gone wherever something stands in its way
  vec3 sheen = vec3(0.0);
  #if NUM_DIR_LIGHTS > 0
    vec3 halfway = normalize(directionalLights[0].direction + geometryViewDir);
    float bumps = pow(saturate(dot(normal, halfway)), 18.0) - pow(saturate(dot(nonPerturbedNormal, halfway)), 18.0);
    sheen = directionalLights[0].color * max(bumps, 0.0) * smoothstep(0.55, 1.0, shade) * 0.07;
  #endif
  outgoingLight = art.rgb * shade * tint * mix(1.0, 0.62, uNight) + sheen;
}`;

export function cardMaterial(card: CardDef, art: THREE.Texture) {
  const material = new THREE.MeshLambertMaterial({ map: art, normalMap: reliefOf(card), transparent: true, alphaTest: 0.5, toneMapped: false });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = cardNight;
    shader.fragmentShader = `uniform float uNight;\n${shader.fragmentShader
      // the picture stays aside while the light is worked out on plain white
      .replace('#include <map_fragment>', 'vec4 art = texture2D( map, vMapUv );\n  diffuseColor.a *= art.a;')
      .replace('#include <opaque_fragment>', `${SHADE}\n  #include <opaque_fragment>`)}`;
  };
  return material;
}
