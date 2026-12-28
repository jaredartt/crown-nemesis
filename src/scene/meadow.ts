/** The living part of the white map: pale grass in the wind, and a few leaves adrift on it. */
import * as THREE from 'three';
import { porcelain } from './porcelain';
import type { Dice } from './random';
import { windTime } from './wind';

/** A tuft one unit tall: a few thin blades, each narrowing to a point and leaning its own way. */
function tuft(rand: Dice) {
  const points: number[] = [];
  for (let i = 0; i < 6; i++) {
    const turn = (i / 6) * Math.PI * 2 + rand.range(-0.4, 0.4);
    const root = new THREE.Vector2(Math.cos(turn), Math.sin(turn)).multiplyScalar(rand.range(0.02, 0.16));
    const side = new THREE.Vector2(-Math.sin(turn), Math.cos(turn)).multiplyScalar(0.095);
    const tall = rand.range(0.55, 1);
    const lean = rand.range(0.05, 0.3);
    const mid = root.clone().add(new THREE.Vector2(Math.cos(turn), Math.sin(turn)).multiplyScalar(lean * 0.4));
    const tip = root.clone().add(new THREE.Vector2(Math.cos(turn), Math.sin(turn)).multiplyScalar(lean));
    const a = [root.x - side.x, 0, root.y - side.y];
    const b = [root.x + side.x, 0, root.y + side.y];
    const c = [mid.x + side.x * 0.6, tall * 0.55, mid.y + side.y * 0.6];
    const d = [mid.x - side.x * 0.6, tall * 0.55, mid.y - side.y * 0.6];
    const e = [tip.x, tall, tip.y];
    points.push(...a, ...b, ...c, ...a, ...c, ...d, ...d, ...c, ...e);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  // lit like the ground it stands on, from either side
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(points.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return geometry;
}

/** The tips travel, the roots stay; each tuft a little behind its neighbour. */
function sway(shader: THREE.WebGLProgramParametersWithUniforms) {
  shader.uniforms.uWindTime = windTime;
  shader.vertexShader = `uniform float uWindTime;\n${shader.vertexShader.replace(
    '#include <begin_vertex>',
    `#include <begin_vertex>
    {
      vec3 at = instanceMatrix[3].xyz;
      float h = max(0.0, position.y);
      float gust = sin(uWindTime * 1.7 - at.x * 1.3 - at.z * 0.7) + 0.45 * sin(uWindTime * 3.3 + at.x * 2.9 + at.z * 2.1);
      transformed.x += gust * 0.2 * h * h;
      transformed.z += gust * 0.07 * h * h;
    }`,
  )}`;
}

export function grass(spots: { x: number; y: number; z: number; tall: number; turn: number }[], rand: Dice) {
  const material = porcelain({ side: THREE.DoubleSide });
  const lit = material.onBeforeCompile.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    lit(shader, renderer);
    sway(shader);
    // the back of a blade faces the same sky as its front: without this it is lit from underneath and goes grey
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal *= faceDirection;');
  };
  material.customProgramCacheKey = () => 'porcelain-grass';
  // its shadow has to sway with it
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depth.onBeforeCompile = sway;
  depth.customProgramCacheKey = () => 'porcelain-grass-depth';
  const mesh = new THREE.InstancedMesh(tuft(rand), material, spots.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  spots.forEach((s, i) => mesh.setMatrixAt(i, m.compose(new THREE.Vector3(s.x, s.y, s.z), q.setFromAxisAngle(up, s.turn), new THREE.Vector3(s.tall, s.tall, s.tall))));
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.customDepthMaterial = depth;
  return mesh;
}

/** A leaf: a small pointed shape, folded a little along its spine. */
function leafShape() {
  const geometry = new THREE.BufferGeometry();
  const tip = [0, 0, -1];
  const stem = [0, 0, 1];
  const left = [-0.55, 0.22, 0.1];
  const right = [0.55, 0.22, 0.1];
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([...tip, ...left, ...stem, ...tip, ...stem, ...right], 3));
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Leaves crossing the island on the wind, each on its own slow fall, over and over. They are small
 * and pale, and smaller still over the board, so that they never get between you and a card.
 */
export function leaves(count: number, hw: number, hd: number, floor: number, board: { w: number; h: number }, rand: Dice) {
  const material = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.7, side: THREE.DoubleSide, emissive: '#5a5f86', emissiveIntensity: 0.18 });
  const mesh = new THREE.InstancedMesh(leafShape(), material, count);
  mesh.frustumCulled = false;
  const tints = ['#b9c4f4', '#d9d6ee', '#9fb0ee', '#eadce6'].map((c) => new THREE.Color(c));
  const each = Array.from({ length: count }, (_, i) => {
    mesh.setColorAt(i, tints[i % tints.length]);
    return {
      from: rand.range(-hw * 1.1, hw * 0.7),
      z: rand.range(-hd, hd),
      high: rand.range(1.1, 2.6),
      size: rand.range(0.05, 0.085),
      period: rand.range(9, 16),
      shift: rand.next(),
      sway: rand.range(0, 6),
    };
  });
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  const update = (time: number) => {
    each.forEach((l, i) => {
      const k = (time / l.period + l.shift) % 1;
      p.set(l.from + k * 3.2 + Math.sin(time * 1.1 + l.sway) * 0.18, floor + l.high * (1 - k) + Math.sin(time * 1.9 + l.sway) * 0.07, l.z + Math.sin(time * 0.8 + l.sway * 2) * 0.3);
      e.set(Math.sin(time * 2.2 + l.sway) * 0.9, time * 0.9 + l.sway, Math.cos(time * 1.6 + l.sway) * 0.7);
      // grows out of nothing and goes back into it at the ends of its fall
      const over = Math.abs(p.x) < board.w && Math.abs(p.z) < board.h ? 0.6 : 1;
      const size = l.size * over * Math.min(1, k * 8, (1 - k) * 8);
      mesh.setMatrixAt(i, m.compose(p, q.setFromEuler(e), s.setScalar(size)));
    });
    mesh.instanceMatrix.needsUpdate = true;
  };
  update(0);
  return { mesh, update };
}
