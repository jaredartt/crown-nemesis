/**
 * The floating island, built to fit whatever board is being played: plain white shapes, falling water,
 * a banner at each corner, grass and drifting leaves, and a scatter that differs every match.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { glowTexture } from './atmosphere';
import { contactShade } from './contact';
import { glowing, shading } from './glow';
import { grass, leaves } from './meadow';
import { TILE } from './meshes';
import { boulder, porcelain } from './porcelain';
import { dice, type Dice } from './random';
import type { Surface } from './surface';
import { banks, mist, pool, spout, waterfall, waterNight, waterTime } from './water';
import { trees } from './trees';
import { dress } from './wind';

const GROUND = -0.3;
const NEAR = '#86a8ff';
const FAR = '#ff93a3';

const solid = (colour: string, surface?: Surface, extra: THREE.MeshStandardMaterialParameters = {}) =>
  dress(new THREE.MeshStandardMaterial({ color: colour, roughness: 0.9, ...extra }), undefined, surface);

function mesh(geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  return m;
}

/** The island's irregular edge: a squarish loop with a few lumps in it. */
export function outline(hw: number, hd: number, rand: Dice, points = 56, square = 0.56, lumpy = 1) {
  const phase = [rand.range(0, 6), rand.range(0, 6)];
  return Array.from({ length: points }, (_, i) => {
    const a = (i / points) * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const lump = 1 + (Math.sin(a * 5 + phase[0]) * 0.025 + Math.sin(a * 11 + phase[1]) * 0.015 + rand.range(-0.022, 0.022)) * lumpy;
    return new THREE.Vector2(Math.sign(c) * Math.abs(c) ** square * hw * lump, Math.sign(s) * Math.abs(s) ** square * hd * lump);
  });
}

/**
 * A coast like a real island's: bays and headlands of every size. It mostly swells outwards, and only
 * `bite` of the way in, so whatever stands on the land keeps its ground.
 */
export function coast(hw: number, hd: number, rand: Dice, swell: number, bite: number, points = 128, square = 0.5) {
  const waves = [2, 3, 5, 8, 13].map((n) => ({ n, turn: rand.range(0, 6.3), high: rand.range(0.7, 1.3) / Math.sqrt(n) }));
  const whole = waves.reduce((sum, w) => sum + w.high, 0) * 0.62;
  return Array.from({ length: points }, (_, i) => {
    const a = (i / points) * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const wave = THREE.MathUtils.clamp(waves.reduce((sum, w) => sum + Math.sin(a * w.n + w.turn) * w.high, 0) / whole, -1, 1);
    const lump = 1 + (wave > 0 ? wave * swell : wave * bite) + rand.range(-0.016, 0.016);
    return new THREE.Vector2(Math.sign(c) * Math.abs(c) ** square * hw * lump, Math.sign(s) * Math.abs(s) ** square * hd * lump);
  });
}

/** The torn-off rock under an island: ragged ledges that close in, unevenly, to a point off the middle. */
export function underside(edge: THREE.Vector2[], top: number, depth: number, rand: Dice, lip = 0.945) {
  const around = Math.ceil(edge.length / 2);
  const rows = 7;
  const tip = new THREE.Vector2(rand.range(-0.22, 0.22), rand.range(-0.22, 0.22));
  const wide = edge.reduce((m, p) => Math.max(m, Math.abs(p.x)), 0);
  const deep = edge.reduce((m, p) => Math.max(m, Math.abs(p.y)), 0);
  const hang = Array.from({ length: around }, () => rand.range(0.7, 1.35)); // each side of it reaches its own depth
  const rings = Array.from({ length: rows }, (_, r) => {
    const t = r / rows;
    return Array.from({ length: around }, (_, i) => {
      const p = edge[(i * 2) % edge.length];
      const in_ = (1 - t) ** 0.85 * (r ? rand.range(0.86, 1.08) : lip); // flush under the ground's lip
      return new THREE.Vector3(
        p.x * in_ + tip.x * wide * t,
        top - depth * t ** 1.15 * hang[i] + (r ? rand.range(-0.2, 0.2) * depth * 0.18 : 0),
        p.y * in_ + tip.y * deep * t,
      );
    });
  });
  const point = new THREE.Vector3(tip.x * wide, top - depth * 1.3, tip.y * deep);
  const positions: number[] = [];
  const colours: number[] = [];
  const face = (...corners: [THREE.Vector3, number][]) => {
    const shade = rand.range(0.86, 1); // each face of the rock catches its own
    for (const [v, r] of corners) {
      positions.push(v.x, v.y, v.z);
      const k = shade * (1 - 0.45 * (r / rows));
      colours.push(k, k, k);
    }
  };
  for (let r = 0; r < rows; r++)
    for (let i = 0; i < around; i++) {
      const j = (i + 1) % around;
      if (r === rows - 1) face([rings[r][i], r], [rings[r][j], r], [point, rows]);
      else {
        face([rings[r][i], r], [rings[r][j], r], [rings[r + 1][j], r + 1]);
        face([rings[r][i], r], [rings[r + 1][j], r + 1], [rings[r + 1][i], r + 1]);
      }
    }
  // a lid, so that nothing can ever be seen through it
  const lid = rings[0];
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(lid.map((v) => new THREE.Vector2(v.x, v.z)), [])) {
    const e1 = lid[b].clone().sub(lid[a]);
    const e2 = lid[c].clone().sub(lid[a]);
    const up = e1.z * e2.x - e1.x * e2.z > 0;
    face(...(up ? [a, b, c] : [a, c, b]).map((i): [THREE.Vector3, number] => [lid[i], 0]));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** A slab cut to the outline, tapering downwards, darker towards its underside. */
export function slab(edge: THREE.Vector2[], top: number, bottom: number, wide: number, narrow: number, rand: Dice, rough: number) {
  const upper = edge.map((p) => new THREE.Vector3(p.x * wide, top, p.y * wide));
  const lower = edge.map((p) => new THREE.Vector3(p.x * narrow + rand.range(-rough, rough), bottom + rand.range(-rough, rough), p.y * narrow + rand.range(-rough, rough)));
  const positions: number[] = [];
  const colours: number[] = [];
  const push = (v: THREE.Vector3, shade: number) => {
    positions.push(v.x, v.y, v.z);
    colours.push(shade, shade, shade);
  };
  for (let i = 0; i < edge.length; i++) {
    const j = (i + 1) % edge.length;
    for (const [v, shade] of [[upper[i], 1], [upper[j], 1], [lower[j], 0.6], [upper[i], 1], [lower[j], 0.6], [lower[i], 0.6]] as const) push(v, shade);
  }
  const flat = upper.map((p) => new THREE.Vector2(p.x, p.z));
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(flat, [])) {
    const e1 = upper[b].clone().sub(upper[a]);
    const e2 = upper[c].clone().sub(upper[a]);
    const facingUp = e1.z * e2.x - e1.x * e2.z > 0;
    for (const i of facingUp ? [a, b, c] : [a, c, b]) push(upper[i], 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** The point on the edge lying in a direction, and which way is outwards there. */
export function rim(edge: THREE.Vector2[], angle: number) {
  const i = Math.round((((angle / (Math.PI * 2)) % 1) + 1) * edge.length) % edge.length;
  const before = edge[(i + edge.length - 2) % edge.length];
  const after = edge[(i + 2) % edge.length];
  const out = new THREE.Vector2(after.y - before.y, before.x - after.x).normalize();
  return { point: edge[i].clone(), out };
}

/** A pole with its cloth. */
export function banner(x: number, z: number, colour: string) {
  const group = new THREE.Group();
  const wood = solid('#4a3c48', 'bark');
  group.add(
    mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.55, 10), wood, x, 0.46, z),
    mesh(new THREE.BoxGeometry(0.62, 0.05, 0.07), wood, x, 1.18, z + 0.07),
  );
  const gilt = solid('#e3c171', undefined, { metalness: 0.4, roughness: 0.35, emissive: '#3a2a08' });
  group.add(mesh(new THREE.OctahedronGeometry(0.075), gilt, x, 1.29, z));
  // the cloth is built where it hangs, so no two ripple alike
  const cloth = new THREE.PlaneGeometry(0.52, 1, 8, 14);
  const crest = new THREE.PlaneGeometry(0.14, 0.14, 4, 4).rotateZ(Math.PI / 4);
  const at = cloth.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < at.count; i++) {
    const px = at.getX(i);
    const v = 0.5 - at.getY(i); // 0 at the top
    const hem = -0.28 - 0.18 * (1 - Math.abs(px) / 0.26); // pointed at the bottom
    at.setXYZ(i, x + px, 1.16 + (hem - 0.36) * v, z + 0.115);
  }
  cloth.computeVertexNormals();
  crest.scale(1, 1.45, 1).translate(x, 0.86, z + 0.133);
  for (const [geometry, paint] of [[cloth, colour], [crest, '#f4efe8']] as const) {
    const material = new THREE.MeshStandardMaterial({ color: paint, roughness: 0.85, side: THREE.DoubleSide });
    const flag = new THREE.Mesh(geometry, dress(material, 'flags', 'fabric'));
    flag.customDepthMaterial = dress(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), 'flags');
    flag.castShadow = true;
    group.add(flag);
  }
  return group;
}

/** Where the water goes over: three falls on the near edge, and on a tall screen one over each side. */
export function falls(width: number, height: number, snug: boolean, rand: Dice) {
  const bw = (width * TILE) / 2;
  const bh = (height * TILE) / 2;
  const hw = bw + (snug ? 0.52 : 1.9);
  const hd = bh + 2.2;
  const flip = rand.next() < 0.5 ? 1 : -1;
  const list: { angle: number; stream: number; width: number; spout?: boolean }[] = [
    { angle: Math.atan2(1, flip * 1.25), stream: 1.5, width: 0.62 },
    { angle: Math.atan2(1, -flip * 1.5), stream: 1.15, width: 0.5 },
    { angle: Math.atan2(1, flip * rand.range(0.2, 0.4)), stream: Math.min(1.25, hd - bh - 0.75), width: 0.46 },
  ];
  if (snug)
    for (const side of [-1, 1]) {
      // the place on the outline level with a spot a little up or down the board
      const z = side * flip * rand.range(0.15, 0.42) * bh;
      const a = Math.asin(Math.sign(z) * Math.abs(z / hd) ** (1 / 0.36));
      list.push({ angle: side > 0 ? a : Math.PI - a, stream: hw - bw - 0.1, width: rand.range(0.62, 0.78), spout: true });
    }
  return list;
}

/** The crease where a heavy slab meets the ground: a thin, faint shade, only where the two touch. */
function footShade(halfW: number, halfD: number, spread = 0.09) {
  const material = new THREE.ShaderMaterial({
    uniforms: { uHalf: { value: new THREE.Vector2(halfW, halfD) }, uSpread: { value: spread }, uTint: { value: new THREE.Color('#57527a') } },
    vertexShader: 'varying vec2 vAt; void main() { vAt = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform vec2 uHalf; uniform float uSpread; uniform vec3 uTint; varying vec2 vAt;
      void main() {
        float away = length(max(abs(vAt) - uHalf, 0.0));
        float k = 1.0 - clamp(away / uSpread, 0.0, 1.0);
        gl_FragColor = vec4(uTint, k * k * 0.42);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
  });
  const shade = new THREE.Mesh(new THREE.PlaneGeometry((halfW + spread) * 2, (halfD + spread) * 2).rotateX(-Math.PI / 2), material);
  shade.position.y = GROUND + 0.008;
  shade.renderOrder = 1;
  return shade;
}

export interface Island {
  group: THREE.Group;
  /** How far from the middle anything stands, for the shadow camera. */
  reach: number;
  /** The tops of the four banners' poles. */
  poles: THREE.Vector3[];
  update: (time: number, night: number) => void;
  dispose: () => void;
}

/** `snug`: little land beside the board, so a tall screen sees the water going over its sides. */
export function buildIsland(renderer: THREE.WebGLRenderer, width: number, height: number, seed: number, snug = false): Island {
  const rand = dice(seed);
  const bw = (width * TILE) / 2;
  const bh = (height * TILE) / 2;
  const hw = bw + (snug ? 0.52 : 1.9);
  const hd = bh + 2.2;
  const flank = snug ? 0.33 : 0.79;
  const group = new THREE.Group();
  const moving: ((time: number) => void)[] = [];
  const white = porcelain();
  const facet = porcelain({ flatShading: true });

  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0, into: THREE.Object3D = group) => {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    into.add(m);
    return m;
  };
  /** A small thing that gives off light, lit from inside. */
  const lamp = (colour: string, strength: number, geometry: THREE.BufferGeometry, x: number, y: number, z: number, into: THREE.Object3D = group) => {
    const m = new THREE.Mesh(geometry, porcelain({ emissive: colour, emissiveIntensity: 0.55, color: colour, flatShading: true }));
    m.position.set(x, y, z);
    into.add(m);
    glowing(m, colour, strength);
    return m;
  };
  const rhombus = new THREE.OctahedronGeometry(1);

  // ───── the island: ground with a ragged coast, a line of light, and the rock it was torn off with

  const edge = coast(hw, hd, rand, snug ? 0.07 : 0.17, snug ? 0.035 : 0.06, 128, snug ? 0.24 : 0.42);
  shading(add(slab(edge, GROUND, GROUND - 0.2, 1, 0.99, rand, 0), white));
  add(slab(edge, GROUND - 0.2, GROUND - 0.29, 0.945, 0.945, rand, 0), white);
  const seam = add(slab(edge, GROUND - 0.225, GROUND - 0.25, 0.962, 0.962, rand, 0), new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }));
  seam.castShadow = false;
  glowing(seam, '#a9c2ff', 0.5);
  const stone = porcelain({ flatShading: true, vertexColors: true });
  add(underside(edge, GROUND - 0.29, 3.6, rand), stone);
  // smaller crags hanging off the big one
  for (let i = 0; i < 4; i++) {
    const x = (i % 2 ? 1 : -1) * rand.range(0.25, 0.55) * hw;
    const z = (i < 2 ? 1 : -1) * rand.range(0.15, 0.5) * hd;
    add(underside(coast(rand.range(0.4, 0.75), rand.range(0.4, 0.75), rand, 0.3, 0.2, 40, 0.9), GROUND - 0.7, rand.range(1.4, 2.4), rand), stone, x, 0, z);
  }
  for (let i = 0; i < 6; i++) {
    const s = rand.range(0.1, 0.26);
    const x = rand.range(-0.7, 0.7) * hw;
    const y = rand.range(-4.2, -2.6);
    const z = rand.range(-0.4, 0.8) * hd;
    const shard = add(rhombus, facet, x, y, z);
    shard.scale.set(s, s * 1.7, s);
    moving.push((t) => {
      shard.position.y = y + Math.sin(t * 0.6 + i * 2) * 0.12;
      shard.rotation.y = t * 0.2 + i;
    });
  }

  // ───── the plinth under the board, with a rhombus floating at each corner

  // its walls run straight down into the ground: a rounded bottom edge resting on top of it reads as hovering
  shading(add(new RoundedBoxGeometry(bw * 2 + 0.42, 0.34, bh * 2 + 0.42, 3, 0.035), white, 0, -0.27, 0));
  group.add(footShade(bw + 0.21, bh + 0.21));
  // a hair of light framing the field
  const light = new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false });
  for (const [w, d, x, z] of [[bw * 2 + 0.24, 0.018, 0, bh + 0.12], [bw * 2 + 0.24, 0.018, 0, -bh - 0.12], [0.018, bh * 2 + 0.24, bw + 0.12, 0], [0.018, bh * 2 + 0.24, -bw - 0.12, 0]]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(w, 0.008, d), light);
    strip.position.set(x, -0.096, z);
    group.add(glowing(strip, '#a9c2ff', 0.5));
  }
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const gem = lamp(sz > 0 ? NEAR : FAR, 0.6, rhombus, sx * (bw + 0.13), 0.16, sz * (bh + 0.13));
      gem.scale.set(0.075, 0.13, 0.075);
      moving.push((t) => (gem.position.y = 0.16 + Math.sin(t * 1.3 + sx + sz * 2) * 0.025));
    }

  // ───── a banner at each corner: yours at the near end, the
  // rival's at the far one, so that every side of the board shows one of each

  const poles: THREE.Vector3[] = [];
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      // on a tall screen your own stand in under the board's corners, or the screen's sides cut them off
      const x = sx * (bw + (snug && sz > 0 ? -0.2 : flank));
      const z = sz * (snug ? bh + 0.5 : bh);
      group.add(banner(x, z, sz > 0 ? '#3f6fc4' : '#a94f5c'));
      poles.push(new THREE.Vector3(x, 1.39, z));
    }

  // ───── water

  const spray = glowTexture();
  const stay: { x: number; z: number; r: number }[] = poles.map((p) => ({ x: p.x, z: p.z, r: 0.45 }));
  /** Every stone keeps its distance from the board's plinth: one that would come near is moved out. */
  const clear = (x: number, z: number, r: number) => {
    const keep = 0.21 + r * 1.6 + 0.14; // the plinth's rim, the stone's own girth, and a little air
    const inX = bw + keep - Math.abs(x);
    const inZ = bh + keep - Math.abs(z);
    if (inX <= 0 || inZ <= 0) return { x, z };
    return inX < inZ ? { x: Math.sign(x || 1) * (bw + keep), z } : { x, z: Math.sign(z || 1) * (bh + keep) };
  };
  const pebble = (atX: number, atZ: number, r: number) => {
    const { x, z } = clear(atX, atZ, r);
    const stone = add(boulder(rand, r), facet, x, GROUND + r * 0.5, z);
    stone.rotation.set(rand.range(0, 6), rand.range(0, 6), rand.range(0, 6));
  };
  for (const f of falls(width, height, snug, rand)) {
    const { point, out } = rim(edge, f.angle);
    const fall = waterfall(point, out, f.stream, f.width, GROUND, rand.range(-0.22, 0.22));
    const spray_ = mist(fall.foot, f.width, spray);
    group.add(fall.mesh, spray_.group);
    moving.push(spray_.update);
    for (const p of fall.path.slice(0, 11)) stay.push({ x: p.x, z: p.z, r: f.width * 0.55 });
    // where it comes from: a pool under an outcrop, or a mouth carved in the plinth where there's no room
    const bed = banks(fall, f.width, rand, !f.spout);
    if (f.spout) group.add(spout(fall, f.width, GROUND, porcelain()));
    else {
      group.add(pool(fall.spring, bed.radius));
      stay.push({ x: fall.spring.x, z: fall.spring.z, r: bed.radius + 0.2 });
    }
    for (const s of bed.stones) pebble(s.x, s.z, s.r);
  }

  // ───── still shapes behind and beside the board: rocks, trees and obelisks, all white

  const onDais = (x: number, z: number, margin: number) => Math.abs(x) < bw + margin && Math.abs(z) < bh + margin;
  const inside = (x: number, z: number) => Math.abs(x / (hw - (snug ? 0.12 : 0.4))) ** 4.5 + Math.abs(z / (hd - 0.4)) ** 4.5 < 1;
  const scatter = (count: number, r: number, allow: (x: number, z: number) => boolean, put: (x: number, z: number) => void) => {
    for (let tries = 0, done = 0; done < count && tries < count * 40; tries++) {
      const x = rand.range(-hw, hw);
      const z = rand.range(-hd, hd);
      if (!inside(x, z) || !allow(x, z) || stay.some((s) => Math.hypot(x - s.x, z - s.z) < s.r + r)) continue;
      stay.push({ x, z, r });
      put(x, z);
      done++;
    }
  };
  const size = ((bw + 3.3) * hd) / (5.46 * 4.9);
  const behind = (x: number, z: number) => !onDais(x, z, 1.1) && (z < -(bh + 0.5) || (Math.abs(x) > bw + 1.6 && z < bh * 0.3));

  scatter(3, 0.4, behind, (x, z) => {
    const tall = rand.range(0.85, 1.45);
    add(new THREE.CylinderGeometry(0.1, 0.17, tall, 4), facet, x, GROUND + tall / 2, z);
    add(new THREE.ConeGeometry(0.1, 0.2, 4), facet, x, GROUND + tall + 0.1, z);
  });
  const bark = porcelain({ flatShading: true, vertexColors: true }); // the shading baked into the trees
  scatter(Math.round(10 * size), 0.3, behind, (x, z) => {
    const kind = rand.next();
    const tall = rand.range(0.8, 1.25) + (z < -(bh + 1) ? rand.range(0, 0.45) : 0);
    const turn = rand.range(0, 6.3);
    if (!trees.length) return; // still arriving: the land is built again once they are here
    const tree = add(trees[Math.floor(kind * trees.length)].clone(), bark, x, GROUND - 0.01, z);
    tree.scale.setScalar(tall);
    tree.rotation.y = turn;
  });
  scatter(Math.round(9 * size), 0.24, (x, z) => !onDais(x, z, 0.5) && (z < bh || Math.abs(x) > bw + 1.2), (x, z) => {
    pebble(x, z, rand.range(0.1, 0.24));
    for (let i = 0; i < 2; i++) pebble(x + rand.range(-0.25, 0.25), z + rand.range(-0.05, 0.25), rand.range(0.04, 0.09));
  });

  // ───── grass in clumps wherever there is room, and leaves on the wind

  const tufts: Parameters<typeof grass>[0] = [];
  const clumps = Math.round(95 * size);
  for (let tries = 0, done = 0; done < clumps && tries < clumps * 30; tries++) {
    const x = rand.range(-hw, hw);
    const z = rand.range(-hd, hd);
    if (!inside(x, z) || onDais(x, z, 0.55) || stay.some((s) => Math.hypot(x - s.x, z - s.z) < s.r * 0.75)) continue;
    done++;
    for (let i = Math.floor(rand.range(3, 7)); i > 0; i--) {
      const at = { x: x + rand.range(-0.16, 0.16), z: z + rand.range(-0.13, 0.13) };
      if (inside(at.x, at.z) && !onDais(at.x, at.z, 0.44)) tufts.push({ ...at, y: GROUND - 0.01, tall: rand.range(0.15, 0.3), turn: rand.range(0, 6.3) });
    }
  }
  group.add(grass(tufts, rand));
  const drift = leaves(snug ? 22 : 34, hw, hd, GROUND + 0.05, { w: bw, h: bh }, rand);
  group.add(drift.mesh);
  moving.push(drift.update);

  // ───── two islets adrift behind, each pouring its own stream away

  for (const [sx, lift, back] of [[-1, rand.range(-0.5, 0.2), rand.range(0.55, 0.9)], [1, rand.range(-0.2, 0.6), rand.range(0.2, 0.6)]]) {
    const islet = new THREE.Group();
    islet.userData.adrift = true;
    const at = new THREE.Vector3(sx * (hw + (snug ? rand.range(0.7, 1.2) : rand.range(1.5, 2.3))), lift, -hd * (snug ? back + 0.45 : back));
    const r = rand.range(0.85, 1.15);
    const top = coast(r, r * 0.85, rand, 0.26, 0.14, 64, 0.62);
    shading(add(slab(top, GROUND * 0.38, GROUND * 0.38 - 0.18, 1, 0.97, rand, 0), white, 0, 0, 0, islet));
    add(underside(top, GROUND * 0.38 - 0.18, 1.7, rand, 0.97), porcelain({ flatShading: true, vertexColors: true }), 0, 0, 0, islet);
    const s = rand.range(0.16, 0.26);
    const gem = lamp('#c4d4ff', 0.45, rhombus, rand.range(-0.2, 0.2), 0.55, -0.15, islet);
    gem.scale.set(s, s * 1.8, s);
    const { point, out } = rim(top, Math.atan2(1, -sx * 0.5));
    const fall = waterfall(point, out, r * 0.8, 0.3, GROUND * 0.38, 0.08);
    const spray_ = mist(fall.foot, 0.3, spray);
    const bed = banks(fall, 0.3, rand);
    islet.add(fall.mesh, spray_.group, pool(fall.spring, bed.radius));
    for (const s of bed.stones) {
      const stone = add(boulder(rand, s.r * 0.8), facet, s.x, GROUND * 0.38 + s.r * 0.35, s.z, islet);
      stone.rotation.set(rand.range(0, 6), rand.range(0, 6), rand.range(0, 6));
    }
    moving.push(spray_.update, (time) => {
      islet.position.y = at.y + Math.sin(time * 0.42 + sx) * 0.13;
      gem.rotation.y = time * 0.4;
    });
    islet.position.copy(at);
    group.add(islet);
  }

  // ───── rhombuses hanging in the air

  // They are the stars that light the island: faintly by day, and the whole board by night.
  const stars: THREE.PointLight[] = [];
  [[-0.97, 0.9, -0.04, 1], [0.98, 1.3, -0.18, 1.25], [-0.86, 0.35, 0.73, 0.65], [0.9, 0.6, 0.69, 0.8], [0.04, 1.2, -1.14, 1.4]].forEach(([fx, y, fz, s], i) => {
    const c = lamp('#d5e0ff', 0.4, rhombus, fx * (snug ? hw + 0.55 : hw), y, fz * hd);
    c.scale.set(0.15 * s, 0.24 * s, 0.15 * s);
    const light = new THREE.PointLight('#8ea8ff', 0, Math.max(hw, hd) * 1.35, 1.7);
    light.userData.size = s;
    stars.push(light);
    group.add(light);
    moving.push((time) => {
      c.position.y = y + Math.sin(time * 0.8 + i * 1.7) * 0.14;
      c.rotation.y = time * 0.35 + i;
      // a little above and inward of the gem, so that it lights the ground and not only its own side
      light.position.set(c.position.x * 0.92, c.position.y + 0.55, c.position.z * 0.92);
    });
  });

  // ───── shade where things meet the ground
  const contact = contactShade(renderer, group, GROUND, hw + 0.5, hd + 0.5);
  group.add(contact.mesh);

  return {
    group,
    poles,
    reach: Math.max(hw, hd) + 1,
    update(time, night) {
      waterTime.value = time;
      waterNight.value = night;
      for (const move of moving) move(time);
      for (const star of stars) star.intensity = (0.5 + night * night * 9) * star.userData.size;
    },
    dispose() {
      group.removeFromParent();
      spray.dispose();
      contact.dispose();
      group.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          (o.material as THREE.Material).dispose();
        }
        if (o instanceof THREE.Sprite) o.material.dispose();
      });
    },
  };
}

/** The grid of the white board: hair-thin grey lines, and rhombuses you only just see. */
export function gridLines(width: number, height: number, night: { value: number }) {
  const material = new THREE.ShaderMaterial({
    uniforms: { uSize: { value: new THREE.Vector2(width, height) }, uTile: { value: TILE }, uNight: night },
    vertexShader: 'uniform vec2 uSize; uniform float uTile; varying vec2 vAt; void main() { vAt = position.xz / uTile + uSize * 0.5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform vec2 uSize;
      uniform float uNight;
      varying vec2 vAt;
      // a line about a pixel wide wherever d reaches zero
      float stroke(float d, float px) { return 1.0 - smoothstep(0.35, 1.3, abs(d) / px); }
      void main() {
        vec2 f = fwidth(vAt);
        float px = max(f.x, f.y);
        vec2 near = abs(vAt - floor(vAt + 0.5));
        float grid = max(stroke(near.x, f.x), stroke(near.y, f.y));
        float stud = 1.0 - smoothstep(-px, px, near.x + near.y - 0.07);
        vec2 cell = abs(fract(vAt) - 0.5);
        float inner = stroke(cell.x + cell.y - 0.13, px * 1.4);
        vec2 middle = abs(vAt - uSize * 0.5);
        float big = stroke(middle.x + middle.y - min(uSize.x, uSize.y) * 0.5, px * 1.4);
        float inside = step(-0.02, vAt.x) * step(vAt.x, uSize.x + 0.02) * step(-0.02, vAt.y) * step(vAt.y, uSize.y + 0.02);
        float alpha = max(max(grid * 0.7, stud * 0.62), max(inner * 0.2, big * 0.26)) * inside;
        gl_FragColor = vec4(mix(vec3(0.24, 0.23, 0.31), vec3(0.6, 0.68, 1.0), uNight), alpha);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width * TILE + 0.04, height * TILE + 0.04).rotateX(-Math.PI / 2), material);
  mesh.position.y = 0.0015;
  mesh.renderOrder = -1; // under the coloured squares, so it cuts no line between them
  return mesh;
}
