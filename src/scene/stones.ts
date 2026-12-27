/** The obstacles standing on the board: trees, rocks and little mountains from the kit, with their health. */
import * as THREE from 'three';
import { LIFE_PER_TILE, tilesOf } from '../engine/obstacles';
import type { Obstacle } from '../engine/types';
import { TILE } from './meshes';
import { instanced, modelSize, type Placement } from './models';
import { dice, type Dice } from './random';
import { canvasTexture } from './textures';

const TREES = ['tree_default', 'tree_oak', 'tree_detailed', 'tree_fat', 'tree_default_fall', 'tree_oak_fall'];
const ROCKS = ['rock_largeA', 'rock_largeB', 'rock_largeC'];

/** As tall as asked, unless that would spill out of its footprint. */
const fit = (name: string, height: number, across: number) => {
  const size = modelSize(name);
  return Math.min(height, across / Math.max(size.x, size.z));
};

/** What to stand on each footprint, measured from its middle. Kept low, so cards behind stay readable. */
function build(o: Obstacle, rand: Dice): Placement[] {
  const out: Placement[] = [];
  const mx = o.x + (o.w - 1) / 2;
  const my = o.y + (o.h - 1) / 2;
  const put = (name: string, x: number, z: number, height: number, across: number) =>
    out.push({ name, x, y: 0, z, height: fit(name, height, across), turn: rand.range(0, Math.PI * 2) });
  tilesOf(o).forEach(([tx, ty], i) => {
    const x = (tx - mx) * TILE;
    const z = (ty - my) * TILE - 0.06;
    if (o.kind === 'tree') {
      put(rand.pick(TREES), x + rand.range(-0.08, 0.08), z - 0.04, rand.range(0.9, 1.0), 0.84);
      put(rand.pick(TREES), x + (rand.next() < 0.5 ? -0.28 : 0.28), z + 0.16, rand.range(0.5, 0.6), 0.44);
      put('rock_largeB', x + rand.range(-0.2, 0.2), z + 0.2, 0.12, 0.24);
    } else if (o.kind === 'rock') {
      // a standing boulder with a flat one slumped against it
      const lean = rand.next() < 0.5 ? -1 : 1;
      put('rock_tallA', x - 0.1 * lean, z - 0.05, rand.range(0.46, 0.56), 0.6);
      put(rand.pick(ROCKS), x + 0.14 * lean, z + 0.14, rand.range(0.24, 0.3), 0.58);
      put('rock_tallA', x + 0.27 * lean, z - 0.16, rand.range(0.22, 0.3), 0.3);
    } else {
      // a ridge: one peak per tile, the first the highest, with scree at its feet
      put('rock_tallA', x, z - 0.04, i === 0 ? rand.range(0.72, 0.82) : rand.range(0.52, 0.64), 0.74);
      put('rock_tallA', x + 0.24, z + 0.1, rand.range(0.34, 0.46), 0.4);
      put('rock_tallA', x - 0.27, z + 0.04, rand.range(0.24, 0.36), 0.34);
      put(rand.pick(ROCKS), x + rand.range(-0.15, 0.15), z + 0.2, 0.16, 0.5);
    }
  });
  return out;
}

export class Stone {
  group = new THREE.Group();
  life: number;
  private body: THREE.Group;
  private bar: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private canvas: HTMLCanvasElement;
  private texture: THREE.CanvasTexture;

  constructor(
    public o: Obstacle,
    seed: number,
  ) {
    this.life = o.life;
    this.body = instanced(build(o, dice(seed + o.uid * 7919)));
    this.texture = canvasTexture(256, 32, (c) => this.paint(c));
    this.canvas = this.texture.image as HTMLCanvasElement;
    const width = 0.62 + (o.w - 1) * TILE * 0.5;
    this.bar = new THREE.Mesh(
      new THREE.PlaneGeometry(width, 0.085).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, toneMapped: false, depthWrite: false }),
    );
    this.bar.position.set(0, 0.04, (o.h * TILE) / 2 - 0.12);
    this.bar.renderOrder = 3;
    this.group.add(this.body, this.bar);
  }

  private paint(canvas: HTMLCanvasElement) {
    const g = canvas.getContext('2d')!;
    const { width: w, height: h } = canvas;
    g.clearRect(0, 0, w, h);
    const skew = 10;
    const bar = (x: number, y: number, long: number, tall: number, color: string) => {
      g.beginPath();
      g.moveTo(x + skew, y);
      g.lineTo(x + long + skew, y);
      g.lineTo(x + long, y + tall);
      g.lineTo(x, y + tall);
      g.closePath();
      g.fillStyle = color;
      g.fill();
    };
    bar(0, 0, w - skew, h, 'rgba(14,11,20,.78)');
    const share = Math.max(0, Math.min(1, this.life / (LIFE_PER_TILE * this.o.w * this.o.h)));
    if (share > 0) bar(6, 7, (w - skew - 12) * share, h - 14, '#f2ede4');
  }

  setLife(life: number) {
    if (life === this.life) return;
    this.life = life;
    this.paint(this.canvas);
    this.texture.needsUpdate = true;
  }

  dispose() {
    this.group.removeFromParent();
    // the shapes belong to the kit: only the copies go
    for (const mesh of this.body.children) (mesh as THREE.InstancedMesh).dispose();
    this.texture.dispose();
    this.bar.geometry.dispose();
    this.bar.material.dispose();
  }
}
