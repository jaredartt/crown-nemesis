/**
 * Streams that run to the island's edge and pour off it, in the flat blues of Kenney's Nature Kit
 * waterfall (CC0), with the movement painted by a shader.
 */
import * as THREE from 'three';

export const waterTime = { value: 0 };
export const waterNight = { value: 0 };

const vertex = /* glsl */ `
uniform float uTime;
uniform float uGround;
varying vec2 vUv;
varying float vDrop;
void main() {
  vUv = uv;
  vec3 p = (modelMatrix * vec4(position, 1.0)).xyz;
  vDrop = max(0.0, uGround - p.y);
  // falling water sways a little, more the further it has fallen
  p.x += sin(uTime * 2.3 + p.y * 3.1 + p.z) * 0.012 * vDrop;
  p.z += cos(uTime * 1.9 + p.y * 2.7 + p.x) * 0.012 * vDrop;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const fragment = /* glsl */ `
uniform float uTime;
uniform float uNight;
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform vec3 uFoam;
varying vec2 vUv;
varying float vDrop;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  float broad = noise(vec2(vUv.x * 4.0, vUv.y * 1.7 - uTime * 1.35));
  float fine = noise(vec2(vUv.x * 11.0, vUv.y * 3.6 - uTime * 2.4));
  float bank = min(vUv.x, 1.0 - vUv.x);
  float falling = smoothstep(0.02, 0.5, vDrop);
  // streaks, more of them where the water is falling, and a lace of foam along the banks
  float foam = smoothstep(0.66 - falling * 0.14, 0.82 - falling * 0.1, broad * 0.55 + fine * 0.45);
  foam = max(foam, smoothstep(0.2, 0.02, bank - (fine - 0.5) * 0.16));
  vec3 colour = mix(uDeep, uShallow, smoothstep(0.2, 0.8, broad));
  colour = mix(colour, uFoam, foam);
  // white water where it breaks over the lip
  colour = mix(colour, uFoam, smoothstep(0.0, 0.1, vDrop) * (1.0 - smoothstep(0.1, 0.5, vDrop)) * 0.7);
  colour *= mix(vec3(1.0), vec3(0.34, 0.42, 0.66), uNight);
  float alpha = (0.86 + foam * 0.14) * smoothstep(0.0, 0.07, bank) * (1.0 - smoothstep(2.3, 4.3, vDrop + (fine - 0.5) * 1.2));
  // springs rise out of the ground rather than start at a hard line
  alpha *= smoothstep(0.0, 0.35, vUv.y);
  gl_FragColor = vec4(colour, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const material = (ground: number) =>
  new THREE.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    uniforms: {
      uTime: waterTime,
      uNight: waterNight,
      uGround: { value: ground },
      uDeep: { value: new THREE.Color('#4f93bd') },
      uShallow: { value: new THREE.Color('#8fc6da') },
      uFoam: { value: new THREE.Color('#eef8fb') },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });

/**
 * A stream along the ground from `spring` to the edge point, then over it and down.
 * `out` points away from the island.
 */
export function waterfall(edge: THREE.Vector2, out: THREE.Vector2, stream: number, width: number, ground: number, bend: number) {
  const side = new THREE.Vector2(-out.y, out.x);
  const path: { p: THREE.Vector3; w: number; fall: boolean }[] = [];
  const at = (along: number, across: number, y: number) =>
    new THREE.Vector3(edge.x + out.x * along + side.x * across, y, edge.y + out.y * along + side.y * across);
  const steps = 10;
  for (let i = 0; i <= steps; i++) {
    const k = i / steps;
    // a lazy S between the spring and the lip, straight again where it reaches the edge
    const wander = Math.sin(k * Math.PI * 2) * bend * (1 - k);
    path.push({ p: at(-stream * (1 - k) - 0.03, wander, ground + 0.012), w: width * (0.55 + 0.45 * k), fall: false });
  }
  for (const [along, drop, grow] of [[0.07, 0.015, 1], [0.14, 0.09, 1.02], [0.17, 0.24, 1.04], [0.2, 0.7, 1.1], [0.23, 1.4, 1.18], [0.26, 2.3, 1.26], [0.29, 3.3, 1.34], [0.31, 4.4, 1.42]])
    path.push({ p: at(along, 0, ground - drop), w: width * grow, fall: true });

  const columns = 4;
  const positions: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  let run = 0;
  path.forEach((point, row) => {
    // the pattern is squeezed along the fall, so it reads as stretched and fast
    if (row) run += point.p.distanceTo(path[row - 1].p) * (point.fall ? 0.45 : 1);
    for (let c = 0; c <= columns; c++) {
      const u = c / columns;
      const off = (u - 0.5) * point.w;
      positions.push(point.p.x + side.x * off, point.p.y, point.p.z + side.y * off);
      uvs.push(u, run);
    }
  });
  for (let row = 0; row < path.length - 1; row++)
    for (let c = 0; c < columns; c++) {
      const a = row * (columns + 1) + c;
      const b = a + columns + 1;
      index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  const mesh = new THREE.Mesh(geometry, material(ground));
  mesh.renderOrder = 2;
  return { mesh, spring: at(-stream - 0.03, Math.sin(0) * bend, ground), foot: at(0.27, 0, ground - 3.1), path: path.map((p) => p.p) };
}

/** Soft white puffs where a fall breaks into spray. */
export function mist(at: THREE.Vector3, width: number, map: THREE.Texture) {
  const puffs = Array.from({ length: 4 }, (_, i) => {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: '#dff1f8', transparent: true, depthWrite: false, opacity: 0 }));
    sprite.userData = { phase: i / 4, x: (i - 1.5) * width * 0.24 };
    return sprite;
  });
  const group = new THREE.Group();
  group.add(...puffs);
  group.position.copy(at);
  const update = (time: number) => {
    for (const sprite of puffs) {
      const k = (time * 0.33 + sprite.userData.phase) % 1;
      sprite.position.set(sprite.userData.x * (1 + k), 0.45 - k * 0.9, 0.05);
      sprite.scale.setScalar(width * (0.7 + k * 1.5));
      sprite.material.opacity = Math.sin(Math.PI * k) * 0.34 * (1 - waterNight.value * 0.5);
    }
  };
  return { group, update };
}
