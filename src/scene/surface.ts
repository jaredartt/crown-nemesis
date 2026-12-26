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
  return { uDetail: { value: texture(kind) }, uDetailScale: { value: look.scale }, uDetailStrength: { value: look.strength } };
}

/** Add the lookup to a built-in three.js material's shader. Positions are taken before any swaying. */
export function addDetail(vertex: string, fragment: string) {
  return {
    vertex: `varying vec3 vDetailPos;\nvarying vec3 vDetailNormal;\n${vertex.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
  vDetailPos = (modelMatrix * vec4(position, 1.0)).xyz;
  vDetailNormal = mat3(modelMatrix) * normal;`,
    )}`,
    fragment: `uniform sampler2D uDetail;\nuniform float uDetailScale;\nuniform float uDetailStrength;\nvarying vec3 vDetailPos;\nvarying vec3 vDetailNormal;\n${fragment.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
  {
    vec3 w = pow(abs(normalize(vDetailNormal)), vec3(4.0));
    w /= w.x + w.y + w.z;
    vec3 p = vDetailPos * uDetailScale;
    float near = texture2D(uDetail, p.zy).r * w.x + texture2D(uDetail, p.xz).r * w.y + texture2D(uDetail, p.xy).r * w.z;
    // a second, much larger copy hides the repeat
    float far = texture2D(uDetail, p.xz * 0.17 + 0.31).r;
    diffuseColor.rgb *= 1.0 + ((near - 0.5) + (far - 0.5) * 0.7) * uDetailStrength;
  }`,
    )}`,
  };
}
