/** The rocks standing on the board, with their health: from the kit, or cut white for the white map. */
import * as THREE from 'three';
import { LIFE_PER_TILE, tilesOf } from '../engine/obstacles';
import type { Obstacle } from '../engine/types';
import type { MapStyle } from '../net/settings';
import { TILE } from './meshes';
import { instanced, modelSize, type Placement } from './models';
import { boulder, porcelain, STONE } from './porcelain';
import { dice, type Dice } from './random';
import { canvasTexture } from './textures';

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
  for (const [tx, ty] of tilesOf(o)) {
    const x = (tx - mx) * TILE;
    const z = (ty - my) * TILE - 0.06;
    // a standing boulder with a flat one slumped against it
    const lean = rand.next() < 0.5 ? -1 : 1;
    put('rock_tallA', x - 0.1 * lean, z - 0.05, rand.range(0.46, 0.56), 0.6);
    put(rand.pick(ROCKS), x + 0.14 * lean, z + 0.14, rand.range(0.24, 0.3), 0.58);
    put('rock_tallA', x + 0.27 * lean, z - 0.16, rand.range(0.22, 0.3), 0.3);
  }
  return out;
}

/** The same group of three, cut in white. */
function carve(o: Obstacle, rand: Dice) {
  const group = new THREE.Group();
  const material = porcelain({ flatShading: true, color: STONE });
  const mx = o.x + (o.w - 1) / 2;
  const my = o.y + (o.h - 1) / 2;
  for (const [tx, ty] of tilesOf(o)) {
    const lean = rand.next() < 0.5 ? -1 : 1;
    for (const [dx, dz, r, tall] of [[-0.1, -0.05, 0.22, 1.35], [0.17, 0.14, 0.17, 0.85], [0.26, -0.18, 0.09, 1.2]]) {
      const mesh = new THREE.Mesh(boulder(rand, r), material);
      mesh.scale.y = tall;
      mesh.position.set((tx - mx) * TILE + dx * lean, r * tall * 0.72, (ty - my) * TILE - 0.06 + dz);
      mesh.rotation.y = rand.range(0, Math.PI * 2);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    }
  }
  return group;
}

export class Stone {
  group = new THREE.Group();
  life: number;
  private body: THREE.Group;
  private bar: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private canvas: HTMLCanvasElement;
  private texture: THREE.CanvasTexture;
  private seen = 0; // how visible the health bar is
  private hold = 0; // seconds it stays up after a blow

  constructor(
    public o: Obstacle,
    seed: number,
    private map: MapStyle = 'classic',
  ) {
    this.life = o.life;
    const rand = dice(seed + o.uid * 7919);
    this.body = map === 'white' ? carve(o, rand) : instanced(build(o, rand));
    this.texture = canvasTexture(256, 32, (c) => this.paint(c));
    this.canvas = this.texture.image as HTMLCanvasElement;
    const width = 0.62 + (o.w - 1) * TILE * 0.5;
    this.bar = new THREE.Mesh(
      new THREE.PlaneGeometry(width, 0.085).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, opacity: 0, toneMapped: false, depthWrite: false, depthTest: false }),
    );
    this.bar.position.set(0, 0.04, (o.h * TILE) / 2 - 0.12);
    this.bar.renderOrder = 7;
    this.bar.visible = false; // only while it is pointed at, picked or struck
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

  /** Keep the bar up for a moment, whatever is pointed at. */
  reveal(seconds: number) {
    this.hold = seconds;
  }

  tick(dt: number, focused: boolean) {
    this.hold = Math.max(0, this.hold - dt);
    this.seen += ((focused || this.hold ? 1 : 0) - this.seen) * (1 - Math.exp(-dt * 16));
    this.bar.material.opacity = this.seen;
    this.bar.visible = this.seen > 0.02;
  }

  dispose() {
    this.group.removeFromParent();
    for (const mesh of this.body.children) {
      // the kit's shapes are shared, so only the copies go; the white ones are this rock's own
      if (this.map === 'classic') (mesh as THREE.InstancedMesh).dispose();
      else {
        (mesh as THREE.Mesh).geometry.dispose();
        ((mesh as THREE.Mesh).material as THREE.Material).dispose();
      }
    }
    this.texture.dispose();
    this.bar.geometry.dispose();
    this.bar.material.dispose();
  }
}
