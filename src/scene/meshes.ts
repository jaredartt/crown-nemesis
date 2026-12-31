/** Board pieces: tiles, unit tokens, flying cards, highlight decals. */
import * as THREE from 'three';
import type { CardDef } from '../engine/types';
import { FRONT_LAYER } from './focus';
import { GLOW_LAYER } from './glow';
import { canvasTexture, CORNER, paintBack, paintCard, paintToken, roundRect, type TokenInfo } from './textures';

export const TILE = 1.08;
export const TOKEN = 0.9; // a little smaller than its square, so the board shows between cards
export const REST_Y = 0.045;
export const TILT = 0.11;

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
/** The card's shape in plain white, to be tinted with the colour of what it suffers from. */
const paintTint = (canvas: HTMLCanvasElement) => {
  const g = canvas.getContext('2d')!;
  const s = canvas.width;
  g.fillStyle = '#ffffff';
  roundRect(g, 0, 0, s, s, s * CORNER);
  g.fill();
};
let tintTex: THREE.Texture | null = null;

/** A card with a status beats twice, rests, and beats twice again. */
const BEAT = 0.65; // seconds up and down
const REST = 2;
const PEAK = 0.3;

const decalGeo = new THREE.PlaneGeometry(0.96, 0.96).rotateX(-Math.PI / 2);
// highlights fill their whole square, so neighbours touch and read as one area
const markGeo = new THREE.PlaneGeometry(TILE, TILE).rotateX(-Math.PI / 2);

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

export type MarkKind = 'move' | 'foe' | 'attack' | 'reach' | 'heal' | 'summon' | 'danger' | 'selected' | 'press';
export const MARKS: Record<MarkKind, { color: string; opacity: number }> = {
  // as in Fire Emblem: blue where a card can walk, red where it can strike, for either side
  move: { color: '#1f6bff', opacity: 0.56 },
  foe: { color: '#1f6bff', opacity: 0.46 },
  attack: { color: '#f5102f', opacity: 0.62 },
  reach: { color: '#ff1f40', opacity: 0.46 },
  // these are deep, so that they show on the white board
  heal: { color: '#12b877', opacity: 0.56 },
  // where a card can be put down is the same blue as where one can walk
  summon: { color: '#1f6bff', opacity: 0.56 },
  danger: { color: '#a1348f', opacity: 0.38 },
  selected: { color: '#f2ae1c', opacity: 0.56 },
  // the training battle's "tap here": the one mark that moves, breathing in and out (stage.ts)
  press: { color: '#f2ae1c', opacity: 0.62 },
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
  private shadow: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  face: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private tint: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;

  constructor(
    public uid: number,
    public card: CardDef,
    public info: TokenInfo,
    public x: number,
    public y: number,
  ) {
    this.texture = canvasTexture(384, 384, (c) => paintToken(c, card, info));
    this.canvas = this.texture.image as HTMLCanvasElement;
    // a flat card with a soft shadow round its edges; the picture itself is never lit or shaded
    this.face = new THREE.Mesh(faceGeo, new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, alphaTest: 0.5, toneMapped: false }));
    this.face.position.y = 0.02;
    // in the glow pass the card is a black cut-out, so no light behind it shines through
    const cutout = new THREE.Mesh(faceGeo, new THREE.MeshBasicMaterial({ map: this.texture, color: '#000000', alphaTest: 0.5 }));
    cutout.layers.set(GLOW_LAYER);
    this.face.add(cutout);
    tintTex ??= canvasTexture(128, 128, paintTint);
    this.tint = new THREE.Mesh(faceGeo, new THREE.MeshBasicMaterial({ map: tintTex, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
    this.tint.position.y = 0.001;
    this.tint.visible = false;
    this.face.add(this.tint);
    shadowTex ??= canvasTexture(128, 128, paintShadow);
    this.shadow = new THREE.Mesh(shadowGeo, new THREE.MeshBasicMaterial({ map: shadowTex, color: '#1a1730', transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false }));
    // level with the ground though the card leans, and drawn a touch towards the player
    this.shadow.rotation.x = -TILT;
    this.shadow.position.set(0, -0.03, 0.012);
    this.setOrder(0);
    this.group.add(this.shadow, this.face);
  }

  update(patch: Partial<TokenInfo>) {
    Object.assign(this.info, patch);
    paintToken(this.canvas, this.card, this.info);
    this.texture.needsUpdate = true;
  }

  /** The beat of its statuses, one colour to each pair of beats. */
  pulse(time: number) {
    const { statuses } = this.info;
    const period = BEAT * 2 + REST;
    const into = time % period;
    this.tint.visible = statuses.length > 0 && into < BEAT * 2;
    if (!this.tint.visible) return;
    this.tint.material.color.set(statuses[Math.floor(time / period) % statuses.length].color);
    this.tint.material.opacity = PEAK * Math.sin(((into % BEAT) / BEAT) * Math.PI) ** 2;
  }

  /** Draw the card over the whole picture, or put it back among the scenery. */
  lift(on: boolean) {
    this.tint.layers.set(on ? FRONT_LAYER : 0);
    this.face.layers.set(on ? FRONT_LAYER : 0);
    this.shadow.layers.set(on ? FRONT_LAYER : 0);
  }

  setOrder(order: number) {
    this.face.renderOrder = order;
    this.tint.renderOrder = order + 0.05;
    this.shadow.renderOrder = order - 0.1;
  }

  dispose() {
    this.group.removeFromParent();
    this.texture.dispose();
    this.face.material.dispose();
    (this.face.children[0] as THREE.Mesh<THREE.PlaneGeometry, THREE.Material>).material.dispose();
    this.tint.material.dispose();
    this.shadow.material.dispose();
  }
}

/** A poker-size card with a printed face and back, used for summoning and items. */
export function makeFlyingCard(card: CardDef, owner: 0 | 1, backId?: string) {
  const front = canvasTexture(500, 700, (c) => paintCard(c, card));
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
