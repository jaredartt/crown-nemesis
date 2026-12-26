/** Board pieces: tiles, unit tokens, flying cards, highlight decals. */
import * as THREE from 'three';
import type { CardDef } from '../engine/types';
import { canvasTexture, paintBack, paintCard, paintToken, rhombusPath, TEAM, type TokenInfo } from './textures';

export const TILE = 1.08;
export const TOKEN = 0.9;
export const REST_Y = 0.045;
export const TILT = 0.11;

function roundedSlab(size: number, depth: number, radius: number) {
  const s = size / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-s + radius, -s);
  shape.lineTo(s - radius, -s);
  shape.quadraticCurveTo(s, -s, s, -s + radius);
  shape.lineTo(s, s - radius);
  shape.quadraticCurveTo(s, s, s - radius, s);
  shape.lineTo(-s + radius, s);
  shape.quadraticCurveTo(-s, s, -s, s - radius);
  shape.lineTo(-s, -s + radius);
  shape.quadraticCurveTo(-s, -s, -s + radius, -s);
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 6 });
  geo.rotateX(-Math.PI / 2); // extrude upwards
  return geo;
}

const tileGeo = roundedSlab(1.0, 0.08, 0.1);
const slabGeo = roundedSlab(TOKEN, 0.07, 0.085);
const faceGeo = new THREE.PlaneGeometry(TOKEN, TOKEN).rotateX(-Math.PI / 2);
const decalGeo = new THREE.PlaneGeometry(0.96, 0.96).rotateX(-Math.PI / 2);

export function makeTile(color: string) {
  const tile = new THREE.Mesh(tileGeo, new THREE.MeshStandardMaterial({ color, roughness: 0.95 }));
  tile.position.y = -0.08;
  tile.receiveShadow = true;
  return tile;
}

const paintMark = (canvas: HTMLCanvasElement) => {
  const g = canvas.getContext('2d')!;
  const s = canvas.width;
  g.clearRect(0, 0, s, s);
  g.fillStyle = 'rgba(255,255,255,.55)';
  g.strokeStyle = '#ffffff';
  g.lineWidth = s * 0.045;
  g.beginPath();
  g.roundRect(s * 0.04, s * 0.04, s * 0.92, s * 0.92, s * 0.09);
  g.fill();
  g.stroke();
};
const paintCursor = (canvas: HTMLCanvasElement) => {
  const g = canvas.getContext('2d')!;
  const s = canvas.width;
  g.strokeStyle = '#ffffff';
  g.lineWidth = s * 0.055;
  g.lineCap = 'square';
  const a = s * 0.06;
  const b = s * 0.26;
  for (const [x, y, dx, dy] of [[a, a, 1, 1], [s - a, a, -1, 1], [a, s - a, 1, -1], [s - a, s - a, -1, -1]]) {
    g.beginPath();
    g.moveTo(x + dx * (b - a), y);
    g.lineTo(x, y);
    g.lineTo(x, y + dy * (b - a));
    g.stroke();
  }
};

export type MarkKind = 'move' | 'attack' | 'reach' | 'heal' | 'summon' | 'danger' | 'selected';
export const MARKS: Record<MarkKind, { color: string; opacity: number }> = {
  move: { color: '#3f86ff', opacity: 0.62 },
  attack: { color: '#ff3b57', opacity: 0.72 },
  reach: { color: '#ff6f81', opacity: 0.36 },
  heal: { color: '#3ee0a0', opacity: 0.66 },
  summon: { color: '#ffffff', opacity: 0.55 },
  danger: { color: '#a1348f', opacity: 0.42 },
  selected: { color: '#ffd874', opacity: 0.62 },
};

let markTex: THREE.Texture | null = null;
let cursorTex: THREE.Texture | null = null;

export function makeDecal(kind: 'mark' | 'cursor') {
  markTex ??= canvasTexture(256, 256, paintMark);
  cursorTex ??= canvasTexture(256, 256, paintCursor);
  const mesh = new THREE.Mesh(
    decalGeo,
    new THREE.MeshBasicMaterial({ map: kind === 'mark' ? markTex : cursorTex, transparent: true, depthWrite: false, toneMapped: false }),
  );
  mesh.visible = false;
  return mesh;
}

export class Token {
  group = new THREE.Group();
  private canvas: HTMLCanvasElement;
  private texture: THREE.CanvasTexture;
  face: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  slab: THREE.Mesh<THREE.ExtrudeGeometry, THREE.MeshStandardMaterial>;

  constructor(
    public uid: number,
    public card: CardDef,
    public info: TokenInfo,
    public x: number,
    public y: number,
  ) {
    this.texture = canvasTexture(384, 384, (c) => paintToken(c, card, info));
    this.canvas = this.texture.image as HTMLCanvasElement;
    this.slab = new THREE.Mesh(slabGeo, new THREE.MeshStandardMaterial({ color: TEAM[info.owner], roughness: 0.6 }));
    this.slab.castShadow = true;
    this.face = new THREE.Mesh(faceGeo, new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, toneMapped: false }));
    this.face.position.y = 0.074;
    this.group.add(this.slab, this.face);
  }

  update(patch: Partial<TokenInfo>) {
    Object.assign(this.info, patch);
    paintToken(this.canvas, this.card, this.info);
    this.texture.needsUpdate = true;
    this.slab.material.color.set(this.info.spent ? '#6d6577' : TEAM[this.info.owner]);
  }

  setOrder(order: number) {
    this.face.renderOrder = order;
  }

  dispose() {
    this.group.removeFromParent();
    this.texture.dispose();
    this.face.material.dispose();
    this.slab.material.dispose();
  }
}

/** A poker-size card with a printed face and back, used for summoning and items. */
export function makeFlyingCard(card: CardDef, owner: 0 | 1) {
  const front = canvasTexture(500, 700, (c) => paintCard(c, card, owner));
  const back = canvasTexture(500, 700, (c) => paintBack(c, owner));
  const edge = new THREE.MeshBasicMaterial({ color: '#f4f0f6', toneMapped: false });
  const materials = [
    edge, edge,
    new THREE.MeshBasicMaterial({ map: front, toneMapped: false, transparent: true }),
    new THREE.MeshBasicMaterial({ map: back, toneMapped: false, transparent: true }),
    edge, edge,
  ];
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(TOKEN, 0.018, TOKEN * 1.4), materials);
  mesh.castShadow = true;
  return {
    mesh,
    front,
    dispose() {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      front.dispose();
      back.dispose();
      materials.forEach((m) => m.dispose());
    },
  };
}

export const rhombusTexture = () =>
  canvasTexture(64, 64, (c) => {
    const g = c.getContext('2d')!;
    g.fillStyle = '#fff';
    rhombusPath(g, 32, 32, 22, 31);
    g.fill();
  });
