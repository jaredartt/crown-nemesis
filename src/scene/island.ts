/**
 * The floating island, built to fit whatever board is being played: rock and earth below, a paved
 * dais for the tiles, banners, and a scatter of kit scenery and waterfalls that differs every match.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { glowTexture } from './atmosphere';
import { glowing } from './glow';
import { TILE } from './meshes';
import { instanced, modelSize, type Placement } from './models';
import { dice, type Dice } from './random';
import type { Surface } from './surface';
import { banks, mist, pool, spout, waterfall, waterNight, waterTime } from './water';
import { dress } from './wind';

const GROUND = -0.3;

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

/** Rock and earth in layers, hanging in the air. */
function rock(hw: number, hd: number, rand: Dice, square?: number, lumpy?: number) {
  const edge = outline(hw, hd, rand, 56, square, lumpy);
  const group = new THREE.Group();
  const layer = (colour: string, surface: Surface, top: number, bottom: number, wide: number, narrow: number, rough = 0) =>
    group.add(mesh(slab(edge, top, bottom, wide, narrow, rand, rough), solid(colour, surface, { vertexColors: true, flatShading: true })));
  layer('#93a886', 'grass', GROUND, -0.62, 1, 0.995);
  layer('#8c6d66', 'earth', -0.6, -0.95, 0.975, 0.965);
  layer('#6f555a', 'earth', -0.93, -2.1, 0.95, 0.72, 0.16);
  layer('#54424d', 'earth', -2.05, -3.5, 0.7, 0.3, 0.3);
  // fangs of rock under it all
  const fang = solid('#54424d', 'earth', { flatShading: true });
  for (let i = 0; i < 11; i++) {
    const long = rand.range(0.6, 2.2);
    const cone = mesh(new THREE.ConeGeometry(rand.range(0.22, 0.6), long, 6), fang, rand.range(-0.5, 0.5) * hw, -2.6 - long / 2, rand.range(-0.5, 0.5) * hd);
    cone.rotation.x = Math.PI;
    group.add(cone);
  }
  return { group, edge };
}

/** The point on the edge lying in a direction, and which way is outwards there. */
export function rim(edge: THREE.Vector2[], angle: number) {
  const i = Math.round((((angle / (Math.PI * 2)) % 1) + 1) * edge.length) % edge.length;
  const before = edge[(i + edge.length - 2) % edge.length];
  const after = edge[(i + 2) % edge.length];
  const out = new THREE.Vector2(after.y - before.y, before.x - after.x).normalize();
  return { point: edge[i].clone(), out };
}

/** A pole with its cloth. `bowl` is the dish on top that the fire burns in. */
export function banner(x: number, z: number, colour: string, bowl = true) {
  const group = new THREE.Group();
  const wood = solid('#4a3c48', 'bark');
  group.add(
    mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.55, 10), wood, x, 0.46, z),
    mesh(new THREE.BoxGeometry(0.62, 0.05, 0.07), wood, x, 1.18, z + 0.07),
  );
  const gilt = solid('#e3c171', undefined, { metalness: 0.4, roughness: 0.35, emissive: '#3a2a08' });
  if (bowl) group.add(mesh(new THREE.CylinderGeometry(0.115, 0.055, 0.13, 8), wood, x, 1.3, z), mesh(new THREE.CylinderGeometry(0.135, 0.135, 0.035, 8), gilt, x, 1.375, z));
  else group.add(mesh(new THREE.OctahedronGeometry(0.075), gilt, x, 1.29, z));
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

export interface Island {
  group: THREE.Group;
  /** The tops of the banner poles, where the fires burn. */
  poles: THREE.Vector3[];
  /** How far from the middle anything stands, for the shadow camera. */
  reach: number;
  update: (time: number, night: number) => void;
  dispose: () => void;
}

/** `snug`: little land beside the board, so a tall screen sees the water going over its sides. */
export function buildIsland(width: number, height: number, seed: number, snug = false): Island {
  const rand = dice(seed);
  const bw = (width * TILE) / 2;
  const bh = (height * TILE) / 2;
  const hw = bw + (snug ? 0.52 : 1.9);
  const hd = bh + 2.2;
  // how far out from the board the banners and pillars stand
  const flank = snug ? 0.33 : 0.79;
  const column = snug ? 0.3 : 1.29;
  const group = new THREE.Group();
  const moving: ((time: number) => void)[] = [];

  const main = snug ? rock(hw, hd, rand, 0.36, 0.45) : rock(hw, hd, rand);
  group.add(main.group);

  // the two-step stone dais the tiles sit on, with a gem at each corner
  group.add(
    mesh(new RoundedBoxGeometry(bw * 2 + 0.3, 0.16, bh * 2 + 0.5, 2, 0.05), solid('#8f8795', 'stone'), 0, -0.245, 0),
    mesh(new RoundedBoxGeometry(bw * 2 + 0.1, 0.14, bh * 2 + 0.1, 2, 0.03), solid('#cfc7c4', 'stone'), 0, -0.105, 0),
  );
  const gemShape = new THREE.OctahedronGeometry(1).scale(0.1, 0.17, 0.1);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      group.add(mesh(new RoundedBoxGeometry(0.24, 0.3, 0.28, 2, 0.05), solid('#8f8795', 'stone'), sx * (bw + 0.13), -0.14, sz * (bh + 0.2)));
      const colour = sz > 0 ? '#5b86d6' : '#b85a62';
      const stone = mesh(gemShape, solid(colour, undefined, { emissive: colour, emissiveIntensity: 0.5, roughness: 0.35, flatShading: true }), sx * (bw + 0.13), 0.2, sz * (bh + 0.2));
      group.add(glowing(stone, colour, 0.55));
    }

  const poles: THREE.Vector3[] = [];
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const x = sx * (bw + flank);
      const z = sz * (snug ? bh + 0.5 : bh);
      group.add(banner(x, z, sz > 0 ? '#3f6fc4' : '#a94f5c'));
      poles.push(new THREE.Vector3(x, 1.39, z));
    }

  // ruined pillars framing the far side
  for (const [sx, tall] of [[-1, rand.range(0.8, 1.1)], [1, rand.range(0.5, 0.8)]]) {
    const x = sx * (bw + column);
    const z = -(bh + rand.range(0.45, 0.65) + (snug ? 0.45 : 0));
    const capital = mesh(new RoundedBoxGeometry(0.48, 0.12, 0.48, 2, 0.03), solid('#b6aeb8', 'stone'), x, -0.1 + tall, z);
    capital.rotation.y = rand.range(-0.2, 0.2);
    group.add(
      mesh(new RoundedBoxGeometry(0.55, 0.16, 0.55, 2, 0.04), solid('#8f8795', 'stone'), x, -0.22, z),
      mesh(new THREE.CylinderGeometry(0.17, 0.19, tall, 8), solid('#cfc7c4', 'stone'), x, -0.14 + tall / 2, z),
      capital,
    );
  }

  // ───── water: two falls at the near corners, one beside them on the near edge,
  // and on a tall screen one over each side, where the screen ends

  const spray = glowTexture();
  const places: Placement[] = [];
  const stay: { x: number; z: number; r: number }[] = [
    ...poles.map((p) => ({ x: p.x, z: p.z, r: 0.45 })),
    { x: -(bw + column), z: -(bh + 0.55), r: 0.55 },
    { x: bw + column, z: -(bh + 0.55), r: 0.55 },
  ];
  const place = (name: string, x: number, z: number, tall: number, y = GROUND - 0.01) => places.push({ name, x, y, z, height: tall, turn: rand.range(0, Math.PI * 2) });

  for (const f of falls(width, height, snug, rand)) {
    const { point, out } = rim(main.edge, f.angle);
    const fall = waterfall(point, out, f.stream, f.width, GROUND, rand.range(-0.22, 0.22));
    const spray_ = mist(fall.foot, f.width, spray);
    group.add(fall.mesh, spray_.group);
    moving.push(spray_.update);
    for (const p of fall.path.slice(0, 11)) stay.push({ x: p.x, z: p.z, r: f.width * 0.55 });
    // where it comes from: a pool under an outcrop, or a mouth carved in the dais where there's no room
    const bed = banks(fall, f.width, rand, !f.spout);
    if (f.spout) group.add(spout(fall, f.width, GROUND, solid('#a49ca8', 'stone')));
    else {
      group.add(pool(fall.spring, bed.radius));
      stay.push({ x: fall.spring.x, z: fall.spring.z, r: bed.radius + 0.2 });
    }
    for (const s of bed.stones) place('rock_tallA', s.x, s.z, s.r * 1.6);
  }

  // ───── growing things, scattered afresh every match

  const inside = (x: number, z: number, margin: number) =>
    Math.abs(x / (hw - (snug ? margin * 0.3 : margin))) ** 3.6 + Math.abs(z / (hd - margin)) ** 3.6 < 1;
  const onDais = (x: number, z: number, margin: number) => Math.abs(x) < bw + margin && Math.abs(z) < bh + margin;
  const free = (x: number, z: number, r: number) => stay.every((s) => Math.hypot(x - s.x, z - s.z) > s.r + r);
  /** Try random spots until `count` are filled or the island is too crowded. */
  const scatter = (count: number, r: number, allow: (x: number, z: number) => boolean, put: (x: number, z: number) => void, claim = true) => {
    for (let tries = 0, done = 0; done < count && tries < count * 30; tries++) {
      const x = rand.range(-hw, hw);
      const z = rand.range(-hd, hd);
      if (!inside(x, z, 0.35) || !allow(x, z) || !free(x, z, r)) continue;
      if (claim) stay.push({ x, z, r });
      put(x, z);
      done++;
    }
  };
  const size = ((bw + 3.3) * hd) / (5.46 * 4.9); // a bigger island grows more

  // tall things stay behind and beside the board, so they never hide a card
  const behind = (x: number, z: number) => !onDais(x, z, 1.35) && (z < -(bh + 0.55) || (Math.abs(x) > bw + 1.9 && z < bh * 0.35));
  const trees = ['tree_default', 'tree_oak', 'tree_detailed', 'tree_fat', 'tree_thin'];
  const autumn = ['tree_default_fall', 'tree_oak_fall'];
  scatter(Math.round(17 * size), 0.34, behind, (x, z) =>
    place(rand.next() < 0.18 ? rand.pick(autumn) : rand.pick(trees), x, z, rand.range(0.9, 1.5) + (z < -(bh + 1) ? rand.range(0, 0.55) : 0)),
  );
  // the large rocks are three times as wide as they are tall, so they are kept low
  scatter(Math.round(9 * size), 0.26, (x, z) => !onDais(x, z, 0.75) && (z < bh || Math.abs(x) > bw + 1.6), (x, z) => {
    const kind = rand.pick(['rock_largeA', 'rock_largeB', 'rock_largeC', 'rock_tallA']);
    place(kind, x, z, kind === 'rock_tallA' ? rand.range(0.25, 0.55) : rand.range(0.11, 0.24));
  });
  scatter(2, 0.5, (x, z) => !onDais(x, z, 1.2) && Math.abs(x) > bw + 1.3, (x, z) => place('log', x, z, 0.22));
  const small = ['grass', 'grass_leafs', 'grass_large', 'grass', 'grass_leafs', 'plant_bush', 'flower_redA', 'flower_yellowA', 'flower_purpleA', 'mushroom_tanGroup'];
  scatter(Math.round(125 * size), 0.04, (x, z) => !onDais(x, z, snug ? 0.24 : 0.55), (x, z) => {
    const kind = rand.pick(small);
    place(kind, x, z, kind === 'plant_bush' ? rand.range(0.22, 0.38) : rand.range(0.12, 0.22));
  }, false);

  // paving stones strewn round the dais
  const pebbles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.8, 1, 1, 6), solid('#a8a6a6', 'stone', { flatShading: true }), 70);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  let laid = 0;
  scatter(70, 0, (x, z) => !onDais(x, z, 0.4) && onDais(x, z, 1.5), (x, z) => {
    const r = rand.range(0.07, 0.17);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand.range(0, 6));
    pebbles.setMatrixAt(laid++, m.compose(new THREE.Vector3(x, GROUND + 0.012, z), q, new THREE.Vector3(r, 0.05, r * rand.range(0.7, 1.2))));
  }, false);
  pebbles.count = laid;
  pebbles.receiveShadow = true;
  group.add(pebbles);

  // ───── two islets adrift behind, each pouring its own stream away

  for (const [sx, lift, back] of [[-1, rand.range(-0.5, 0.2), rand.range(0.55, 0.9)], [1, rand.range(-0.2, 0.6), rand.range(0.2, 0.6)]]) {
    const islet = new THREE.Group();
    const at = new THREE.Vector3(sx * (hw + (snug ? rand.range(0.7, 1.2) : rand.range(1.5, 2.3))), lift, -hd * (snug ? back + 0.45 : back));
    const r = rand.range(0.85, 1.15);
    const small_ = rock(r, r * 0.85, rand);
    small_.group.scale.set(1, 0.62, 1);
    small_.group.position.y = GROUND * 0.38;
    islet.add(small_.group);
    const own: Placement[] = [{ name: rand.pick(trees), x: rand.range(-0.3, 0.3), y: GROUND, z: -0.2, height: rand.range(0.7, 1), turn: rand.range(0, 6) }];
    for (let i = 0; i < 9; i++) own.push({ name: rand.pick(small), x: rand.range(-0.6, 0.6) * r, y: GROUND, z: rand.range(-0.6, 0.5) * r, height: rand.range(0.1, 0.2), turn: rand.range(0, 6) });
    islet.add(instanced(own));
    const { point, out } = rim(small_.edge, Math.atan2(1, -sx * 0.5));
    const fall = waterfall(point, out, r * 0.8, 0.3, GROUND, 0.08);
    const spray_ = mist(fall.foot, 0.3, spray);
    const bed = banks(fall, 0.3, rand);
    islet.add(fall.mesh, spray_.group, pool(fall.spring, bed.radius), instanced(bed.stones.map((s) => ({ name: 'rock_tallA', x: s.x, y: GROUND - 0.01, z: s.z, height: s.r * 1.3, turn: rand.range(0, 6) }))));
    moving.push(spray_.update, (time) => (islet.position.y = at.y + Math.sin(time * 0.42 + sx) * 0.13));
    islet.position.copy(at);
    group.add(islet);
  }

  // ───── crystals that bob and turn

  const crystal = solid('#9fb8ee', undefined, { emissive: '#9fb8ee', emissiveIntensity: 0.55, roughness: 0.2, flatShading: true });
  const shape = new THREE.OctahedronGeometry(1).scale(0.2, 0.21, 0.2);
  [[-0.97, 0.9, -0.04, 1], [0.98, 1.3, -0.18, 1.25], [-0.86, 0.35, 0.73, 0.65], [0.9, 0.6, 0.69, 0.8], [0.04, 1.2, -1.14, 1.4]].forEach(([fx, y, fz, s], i) => {
    const c = glowing(mesh(shape, crystal, fx * (snug ? hw + 0.55 : hw), y, fz * hd), '#7d9cf5', 0.32);
    c.scale.setScalar(s);
    group.add(c);
    moving.push((time) => {
      c.position.y = y + Math.sin(time * 0.8 + i * 1.7) * 0.14;
      c.rotation.y = time * 0.35 + i;
    });
  });

  // soft contact shade under trunks and boulders
  const grounded = places.filter((p) => /^(tree|rock|log)/.test(p.name) && p.height > 0.18);
  const shade = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: spray, color: '#161022', transparent: true, opacity: 0.34, depthWrite: false }),
    grounded.length,
  );
  grounded.forEach((p, i) => {
    const s = modelSize(p.name);
    const wide = Math.max(0.3, Math.max(s.x, s.z) * p.height) * 1.25;
    shade.setMatrixAt(i, m.compose(new THREE.Vector3(p.x, GROUND + 0.006, p.z), q.identity(), new THREE.Vector3(wide, 1, wide)));
  });
  shade.renderOrder = 1;
  group.add(shade, instanced(places));

  return {
    group,
    poles,
    reach: Math.max(hw, hd) + 1,
    update(time, night) {
      waterTime.value = time;
      waterNight.value = night;
      for (const move of moving) move(time);
    },
    dispose() {
      group.removeFromParent();
      spray.dispose();
      group.traverse((o) => {
        if (o instanceof THREE.InstancedMesh) o.dispose();
        // kit geometry and materials are shared between matches; the rest was made for this one
        const shared = o instanceof THREE.InstancedMesh && o !== pebbles && o !== shade;
        if (o instanceof THREE.Mesh && !shared) {
          o.geometry.dispose();
          (o.material as THREE.Material).dispose();
        }
        if (o instanceof THREE.Sprite) o.material.dispose();
      });
    },
  };
}
