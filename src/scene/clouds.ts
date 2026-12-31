/**
 * The shapes of the cloud sea under the island, made here rather than photographed: a photograph of a sky
 * shows clouds from the side, and laid flat it reads as a wall. Red is soft drifts (where there is cloud),
 * green is round billows (what a cloud top looks like from above). It repeats without a seam.
 */
import * as THREE from 'three';

const SIZE = 512;

const rand = (x: number, y: number, salt: number) => {
  const n = Math.sin(x * 127.1 + y * 311.7 + salt * 74.7) * 43758.5453;
  return n - Math.floor(n);
};
const wrap = (i: number, n: number) => ((i % n) + n) % n;

/** Smooth noise over `cells` squares a side. */
function soft(x: number, y: number, cells: number): number {
  const fx = x * cells;
  const fy = y * cells;
  const i = Math.floor(fx);
  const j = Math.floor(fy);
  const ease = (t: number) => t * t * (3 - 2 * t);
  const u = ease(fx - i);
  const v = ease(fy - j);
  const at = (a: number, b: number) => rand(wrap(a, cells), wrap(b, cells), cells);
  return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
}

/** A round bump round one point in each of `cells` squares a side. */
function billow(x: number, y: number, cells: number): number {
  const fx = x * cells;
  const fy = y * cells;
  const i = Math.floor(fx);
  const j = Math.floor(fy);
  let near = 1;
  for (let a = i - 1; a <= i + 1; a++) {
    for (let b = j - 1; b <= j + 1; b++) {
      const p = wrap(a, cells);
      const q = wrap(b, cells);
      near = Math.min(near, Math.hypot(a + rand(p, q, 1) - fx, b + rand(p, q, 2) - fy));
    }
  }
  return 1 - near * near;
}

export function cloudNoise(): THREE.DataTexture {
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const u = x / SIZE;
      const v = y / SIZE;
      const drifts = soft(u, v, 4) * 0.5 + soft(u, v, 8) * 0.27 + soft(u, v, 16) * 0.15 + soft(u, v, 32) * 0.08;
      const billows = billow(u, v, 6) * 0.55 + billow(u, v, 14) * 0.3 + billow(u, v, 32) * 0.15;
      const i = (y * SIZE + x) * 4;
      data[i] = drifts * 255;
      data[i + 1] = billows * 255;
      data[i + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, SIZE, SIZE);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
