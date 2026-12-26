/**
 * Subtle painted textures for the scenery. Each is a small grey tile drawn here in code, laid on from
 * three directions by world position (so the models need no UVs) and used to lighten and darken
 * the colour the model already has.
 */
import * as THREE from 'three';

export type Surface = 'grass' | 'stone' | 'earth' | 'leaves' | 'bark' | 'fabric';

const SIZE = 256;

/** Scale: how many times the tile repeats per world unit. Strength: how far it shifts the colour. */
const LOOK: Record<Surface, { scale: number; strength: number }> = {
  grass: { scale: 0.55, strength: 0.55 },
  stone: { scale: 0.7, strength: 0.42 },
  earth: { scale: 0.45, strength: 0.6 },
  leaves: { scale: 1.5, strength: 0.5 },
  bark: { scale: 1.6, strength: 0.55 },
  fabric: { scale: 2.6, strength: 0.3 },
};

function random(seed: number) {
  let n = seed;
  return () => (n = (n * 16807) % 2147483647) / 2147483647;
}

/** Smooth noise that wraps at the edges, so the tile repeats without seams. */
function noise(g: CanvasRenderingContext2D, rand: () => number, octaves: [cells: number, amount: number][], stretch = 1) {
  const image = g.getImageData(0, 0, SIZE, SIZE);
  for (const [cells, amount] of octaves) {
    const rows = Math.max(1, Math.round(cells * stretch));
    const lattice = Array.from({ length: cells * rows }, () => rand() * 2 - 1);
    const at = (x: number, y: number) => lattice[(y % rows) * cells + (x % cells)];
    const ease = (t: number) => t * t * (3 - 2 * t);
    for (let y = 0; y < SIZE; y++)
      for (let x = 0; x < SIZE; x++) {
        const fx = (x / SIZE) * cells;
        const fy = (y / SIZE) * rows;
        const x0 = Math.floor(fx);
        const y0 = Math.floor(fy);
        const tx = ease(fx - x0);
        const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * tx;
        const low = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * tx;
        const v = (top + (low - top) * ease(fy - y0)) * amount * 127;
        const i = (y * SIZE + x) * 4;
        image.data[i] += v;
        image.data[i + 1] += v;
        image.data[i + 2] += v;
      }
  }
  g.putImageData(image, 0, 0);
}

/** Many small dabs of light and shade, repeated across the edges. */
function dabs(g: CanvasRenderingContext2D, rand: () => number, count: number, draw: (size: number) => void) {
  for (let i = 0; i < count; i++) {
    const x = rand() * SIZE;
    const y = rand() * SIZE;
    const size = rand();
    const angle = (rand() - 0.5) * Math.PI;
    g.fillStyle = g.strokeStyle = rand() < 0.5 ? 'rgba(255,255,255,.28)' : 'rgba(0,0,0,.24)';
    for (const dx of [-SIZE, 0, SIZE])
      for (const dy of [-SIZE, 0, SIZE]) {
        g.save();
        g.translate(x + dx, y + dy);
        g.rotate(angle);
        draw(size);
        g.restore();
      }
  }
}

const PAINT: Record<Surface, (g: CanvasRenderingContext2D, rand: () => number) => void> = {
  grass(g, rand) {
    noise(g, rand, [[4, 0.34], [11, 0.2], [40, 0.12]]);
    g.lineCap = 'round';
    dabs(g, rand, 420, (size) => {
      g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(0, -4 - size * 7);
      g.stroke();
    });
  },
  stone(g, rand) {
    noise(g, rand, [[3, 0.3], [9, 0.18], [64, 0.16]]);
    dabs(g, rand, 260, (size) => g.fillRect(0, 0, 1 + size * 2.5, 1 + size * 2));
  },
  earth(g, rand) {
    noise(g, rand, [[3, 0.4], [8, 0.22], [40, 0.18]], 3); // stretched into strata
    dabs(g, rand, 130, (size) => {
      g.beginPath();
      g.ellipse(0, 0, 2 + size * 6, 1.5 + size * 3, 0, 0, Math.PI * 2);
      g.fill();
    });
  },
  leaves(g, rand) {
    noise(g, rand, [[5, 0.25], [16, 0.14]]);
    dabs(g, rand, 300, (size) => {
      g.beginPath();
      g.ellipse(0, 0, 4 + size * 7, 2 + size * 3.5, 0, 0, Math.PI * 2);
      g.fill();
    });
  },
  bark(g, rand) {
    noise(g, rand, [[14, 0.42], [40, 0.24]], 0.18); // long vertical grain
  },
  fabric(g, rand) {
    noise(g, rand, [[5, 0.14]]);
    for (let i = 0; i < SIZE; i += 4) {
      g.fillStyle = 'rgba(255,255,255,.2)';
      g.fillRect(i, 0, 1.5, SIZE);
      g.fillStyle = 'rgba(0,0,0,.18)';
      g.fillRect(0, i, SIZE, 1.5);
    }
  },
};

/** How deeply each surface's normal map bites, and how many times it repeats per world unit. */
const RELIEF: Record<Surface, { scale: number; depth: number }> = {
  grass: { scale: 0.75, depth: 0.9 },
  stone: { scale: 0.6, depth: 0.55 },
  earth: { scale: 0.45, depth: 1 },
  leaves: { scale: 1.6, depth: 0.7 },
  bark: { scale: 1.8, depth: 0.9 },
  fabric: { scale: 3, depth: 0.5 },
};

/** One switch for every fancy extra in the shaders: 1 on, 0 off. */
export const quality = { value: 1 };

const loader = new THREE.TextureLoader();
const maps = new Map<string, THREE.Texture>();
const pending: Promise<unknown>[] = [];

/** CC0 maps from Poly Haven: `nor_gl` is the normal map, `arm` packs occlusion and roughness. */
function map(kind: Surface, part: 'nor_gl' | 'arm') {
  const key = `${kind}_${part}`;
  let tex = maps.get(key);
  if (!tex) {
    pending.push(new Promise((done) => (tex = loader.load(`surface/${key}.webp`, done, undefined, done))));
    tex!.wrapS = tex!.wrapT = THREE.RepeatWrapping;
    tex!.anisotropy = 4;
    maps.set(key, tex!);
  }
  return tex!;
}

export const surfacesReady = () => Promise.all(pending);

const textures = new Map<Surface, THREE.Texture>();

function texture(kind: Surface) {
  let tex = textures.get(kind);
  if (!tex) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    const g = canvas.getContext('2d', { willReadFrequently: true })!;
    g.fillStyle = 'rgb(128,128,128)';
    g.fillRect(0, 0, SIZE, SIZE);
    PAINT[kind](g, random(7 + kind.length * 31));
    tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 8;
    textures.set(kind, tex);
  }
  return tex;
}

/** Which texture a scenery material wears, by the names build_environment.py gives them. */
export function surfaceOf(material: string): Surface | undefined {
  if (material.startsWith('kit_leafs')) return 'leaves';
  if (material.startsWith('kit_wood')) return 'bark';
  if (/^kit_(stone|dirt|_defaultMat)/.test(material)) return 'stone';
  if (material.startsWith('#93a886')) return 'grass';
  if (/^#(8c6d66|6f555a|54424d)/.test(material)) return 'earth';
  if (/^#(8f8795|cfc7c4|b6aeb8|bdb3b4)/.test(material)) return 'stone';
  if (/^#(a94f5c|3f6fc4|f4efe8)/.test(material)) return 'fabric';
}

export function detailUniforms(kind: Surface) {
  const look = LOOK[kind];
  const relief = RELIEF[kind];
  return {
    uDetail: { value: texture(kind) },
    uDetailScale: { value: look.scale },
    uDetailStrength: { value: look.strength },
    uNormalMap: { value: map(kind, 'nor_gl') },
    uArm: { value: map(kind, 'arm') },
    uReliefScale: { value: relief.scale },
    uReliefDepth: { value: relief.depth },
    uQuality: quality,
  };
}

const HEADER = /* glsl */ `
uniform sampler2D uDetail;
uniform float uDetailScale;
uniform float uDetailStrength;
uniform sampler2D uNormalMap;
uniform sampler2D uArm;
uniform float uReliefScale;
uniform float uReliefDepth;
uniform float uQuality;
varying vec3 vDetailPos;
varying vec3 vDetailNormal;
vec3 triWeights() {
  vec3 w = pow(abs(normalize(vDetailNormal)), vec3(4.0));
  return w / (w.x + w.y + w.z);
}
vec3 triSample(sampler2D tex, float scale) {
  vec3 w = triWeights();
  vec3 p = vDetailPos * scale;
  return texture2D(tex, p.zy).rgb * w.x + texture2D(tex, p.xz).rgb * w.y + texture2D(tex, p.xy).rgb * w.z;
}
`;

/** Add the lookups to a built-in three.js material's shader. Positions are taken before any swaying. */
export function addDetail(vertex: string, fragment: string) {
  return {
    vertex: `varying vec3 vDetailPos;\nvarying vec3 vDetailNormal;\n${vertex.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
  vDetailPos = (modelMatrix * vec4(position, 1.0)).xyz;
  vDetailNormal = mat3(modelMatrix) * normal;`,
    )}`,
    fragment:
      HEADER +
      fragment
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
  {
    float near = triSample(uDetail, uDetailScale).r;
    // a second, much larger copy hides the repeat
    float far = texture2D(uDetail, vDetailPos.xz * uDetailScale * 0.17 + 0.31).r;
    diffuseColor.rgb *= 1.0 + ((near - 0.5) + (far - 0.5) * 0.7) * uDetailStrength;
  }`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
  vec3 arm = vec3(1.0);
  if (uQuality > 0.5) {
    arm = triSample(uArm, uReliefScale);
    roughnessFactor = clamp(arm.g * 0.9 + 0.05, 0.0, 1.0);
  }`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
  if (uQuality > 0.5) {
    // three-way projection, each side's map bent onto the surface's own normal
    vec3 wn = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
    vec3 w = triWeights();
    vec3 p = vDetailPos * uReliefScale;
    vec3 tx = texture2D(uNormalMap, p.zy).xyz * 2.0 - 1.0;
    vec3 ty = texture2D(uNormalMap, p.xz).xyz * 2.0 - 1.0;
    vec3 tz = texture2D(uNormalMap, p.xy).xyz * 2.0 - 1.0;
    tx = vec3(tx.xy * uReliefDepth + wn.zy, abs(tx.z) * wn.x);
    ty = vec3(ty.xy * uReliefDepth + wn.xz, abs(ty.z) * wn.y);
    tz = vec3(tz.xy * uReliefDepth + wn.xy, abs(tz.z) * wn.z);
    vec3 bent = normalize(tx.zyx * w.x + ty.xzy * w.y + tz.xyz * w.z);
    normal = normalize((viewMatrix * vec4(bent, 0.0)).xyz);
  }`,
        )
        .replace(
          '#include <aomap_fragment>',
          `#include <aomap_fragment>
  reflectedLight.indirectDiffuse *= mix(1.0, arm.r, uQuality * 0.85);`,
        ),
  };
}
