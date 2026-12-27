/** Board pieces: tiles, unit tokens, flying cards, highlight decals. */
import * as THREE from 'three';
import type { CardDef } from '../engine/types';
import { FRONT_LAYER } from './focus';
import type { Dice } from './random';
import { cardMaterial } from './cardlight';
import { canvasTexture, CORNER, paintBack, paintCard, paintMarks, paintToken, type TokenInfo } from './textures';

export const TILE = 1.08;
export const TOKEN = 0.9; // a little smaller than its square, so the board shows between cards
export const REST_Y = 0.045;
export const TILT = 0.11;

/** A slab of rock the size of a tile: corners knocked off and nicks along the sides, no two alike. */
function stoneSlab(rand: Dice) {
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => new THREE.Vector2(x, y).multiplyScalar(0.485 - rand.range(0, 0.02)));
  const cuts = corners.map(() => rand.range(0.05, 0.15));
  const points: THREE.Vector2[] = [];
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % 4];
    const along = b.clone().sub(a).normalize();
    const inward = new THREE.Vector2(-along.y, along.x);
    const at = (k: number, depth: number) => a.clone().lerp(b, k).addScaledVector(inward, depth);
    points.push(a.clone().addScaledVector(along, cuts[i]));
    points.push(at(rand.range(0.28, 0.42), rand.range(-0.008, 0.04)));
    points.push(at(rand.range(0.58, 0.74), rand.range(-0.008, 0.04)));
    points.push(b.clone().addScaledVector(along, -cuts[(i + 1) % 4]));
  });
  const geo = new THREE.ExtrudeGeometry(new THREE.Shape(points), { depth: 0.05, bevelThickness: 0.015, bevelSize: 0.018, bevelSegments: 1 });
  geo.rotateX(-Math.PI / 2); // extrude upwards
  return geo;
}

const faceGeo = new THREE.PlaneGeometry(TOKEN, TOKEN).rotateX(-Math.PI / 2);
const SPILL = 0.085; // how far a card's shadow reaches past its edges
const shadowGeo = new THREE.PlaneGeometry(TOKEN + SPILL * 2, TOKEN + SPILL * 2).rotateX(-Math.PI / 2);
let shadowTex: THREE.Texture | null = null;

/** A card's own outline, fading out softly. */
const paintShadow = (canvas: HTMLCanvasElement) => {
  const g = canvas.getContext('2d')!;
  const s = canvas.width;
  const unit = s / (TOKEN + SPILL * 2);
  const corner = TOKEN * CORNER * unit;
  const inner = (TOKEN / 2) * unit - corner; // where the rounded corners turn
  const image = g.createImageData(s, s);
  for (let y = 0; y < s; y++)
    for (let x = 0; x < s; x++) {
      const out = Math.hypot(Math.max(0, Math.abs(x + 0.5 - s / 2) - inner), Math.max(0, Math.abs(y + 0.5 - s / 2) - inner)) - corner;
      const fade = 1 - Math.max(0, Math.min(1, out / (SPILL * unit)));
      image.data[(y * s + x) * 4 + 3] = 255 * fade * fade;
    }
  g.putImageData(image, 0, 0);
};
const decalGeo = new THREE.PlaneGeometry(0.96, 0.96).rotateX(-Math.PI / 2);
// highlights fill their whole square, so neighbours touch and read as one area
const markGeo = new THREE.PlaneGeometry(TILE, TILE).rotateX(-Math.PI / 2);

export function makeTile(color: string, rand: Dice) {
  const shade = new THREE.Color(color).offsetHSL(rand.range(-0.01, 0.01), 0, rand.range(-0.028, 0.022));
  const tile = new THREE.Mesh(stoneSlab(rand), new THREE.MeshStandardMaterial({ color: shade, roughness: 0.95, flatShading: true }));
  tile.position.y = -0.065; // its top lands at 0
  tile.receiveShadow = true;
  return tile;
}

const paintMark = (canvas: HTMLCanvasElement) => {
  const g = canvas.getContext('2d')!;
  const s = canvas.width;
  g.clearRect(0, 0, s, s);
  // a flat wash of colour, edge to edge, with no frame round it
  g.fillStyle = 'rgba(255,255,255,.72)';
  g.fillRect(0, 0, s, s);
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

export type MarkKind = 'move' | 'foe' | 'attack' | 'reach' | 'heal' | 'summon' | 'danger' | 'selected';
export const MARKS: Record<MarkKind, { color: string; opacity: number }> = {
  // as in Fire Emblem: blue where a card can walk, red where it can strike, for either side
  move: { color: '#1f6bff', opacity: 0.98 },
  foe: { color: '#1f6bff', opacity: 0.82 },
  attack: { color: '#f5102f', opacity: 1 },
  reach: { color: '#ff1f40', opacity: 0.9 },
  heal: { color: '#3ee0a0', opacity: 0.66 },
  summon: { color: '#ffffff', opacity: 0.6 },
  danger: { color: '#a1348f', opacity: 0.42 },
  selected: { color: '#ffd874', opacity: 0.62 },
};
/** On the white board, white and pale marks would vanish, so these are deeper. */
export const WHITE_MARKS: typeof MARKS = {
  ...MARKS,
  reach: { color: '#ff1f40', opacity: 0.9 },
  summon: { color: '#4a5da8', opacity: 0.6 },
  heal: { color: '#12b877', opacity: 0.66 },
  selected: { color: '#f2ae1c', opacity: 0.66 },
};

let markTex: THREE.Texture | null = null;
let cursorTex: THREE.Texture | null = null;

export function makeDecal(kind: 'mark' | 'cursor') {
  markTex ??= canvasTexture(256, 256, paintMark);
  cursorTex ??= canvasTexture(256, 256, paintCursor);
  const mesh = new THREE.Mesh(
    kind === 'mark' ? markGeo : decalGeo,
    new THREE.MeshBasicMaterial({ map: kind === 'mark' ? markTex : cursorTex, transparent: true, depthWrite: false, toneMapped: false }),
  );
  mesh.visible = false;
  return mesh;
}

export class Token {
  group = new THREE.Group();
  private canvas: HTMLCanvasElement;
  private texture: THREE.CanvasTexture;
  private marks: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private marksTexture: THREE.CanvasTexture;
  private shadow: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  face: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshLambertMaterial>;

  constructor(
    public uid: number,
    public card: CardDef,
    public info: TokenInfo,
    public x: number,
    public y: number,
  ) {
    this.texture = canvasTexture(384, 384, (c) => paintToken(c, card, info));
    this.canvas = this.texture.image as HTMLCanvasElement;
    // a flat card with no thickness, a soft shadow round its edges, and the scenery's shadows falling on it
    this.face = new THREE.Mesh(faceGeo, cardMaterial(card, this.texture));
    this.face.receiveShadow = true;
    this.face.position.y = 0.02;
    this.marksTexture = canvasTexture(384, 384, (c) => paintMarks(c, info));
    this.marks = new THREE.Mesh(faceGeo, new THREE.MeshBasicMaterial({ map: this.marksTexture, transparent: true, depthWrite: false, toneMapped: false }));
    this.marks.position.y = 0.002;
    this.face.add(this.marks);
    shadowTex ??= canvasTexture(128, 128, paintShadow);
    this.shadow = new THREE.Mesh(shadowGeo, new THREE.MeshBasicMaterial({ map: shadowTex, color: '#000000', transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false }));
    // level with the ground though the card leans, and drawn a touch towards the player
    this.shadow.rotation.x = -TILT;
    this.shadow.position.set(0, -0.03, 0.012);
    this.setOrder(0);
    this.group.add(this.shadow, this.face);
  }

  update(patch: Partial<TokenInfo>) {
    Object.assign(this.info, patch);
    paintToken(this.canvas, this.card, this.info);
    paintMarks(this.marksTexture.image as HTMLCanvasElement, this.info);
    this.texture.needsUpdate = this.marksTexture.needsUpdate = true;
  }

  setOrder(order: number) {
    this.face.renderOrder = order;
    this.marks.renderOrder = order + 0.1;
    this.shadow.renderOrder = order - 0.1;
  }

  dispose() {
    this.group.removeFromParent();
    this.texture.dispose();
    this.marksTexture.dispose();
    this.face.material.dispose(); // the relief map stays: other copies of the card share it
    this.marks.material.dispose();
    this.shadow.material.dispose();
  }
}

/** A poker-size card with a printed face and back, used for summoning and items. */
export function makeFlyingCard(card: CardDef, owner: 0 | 1, backId?: string) {
  const front = canvasTexture(500, 700, (c) => paintCard(c, card, owner));
  const back = canvasTexture(500, 700, (c) => paintBack(c, owner, backId));
  // two sheets back to back, with no edge between them
  const mesh = new THREE.Group();
  const geometry = new THREE.PlaneGeometry(TOKEN, TOKEN * 1.4).rotateX(-Math.PI / 2);
  const materials = [front, back].map((map) => new THREE.MeshBasicMaterial({ map, toneMapped: false, transparent: true, alphaTest: 0.5 }));
  const face = new THREE.Mesh(geometry, materials[0]);
  const reverse = new THREE.Mesh(geometry, materials[1]);
  reverse.rotation.z = Math.PI;
  // drawn over the soft surroundings, so a card on its way is never out of focus
  face.layers.set(FRONT_LAYER);
  reverse.layers.set(FRONT_LAYER);
  mesh.add(face, reverse);
  return {
    mesh,
    front,
    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
      front.dispose();
      back.dispose();
      materials.forEach((m) => m.dispose());
    },
  };
}
