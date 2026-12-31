/** The 3D side of the game: draws the board and plays the engine's events as animation. */
import * as THREE from 'three';
import { sfx } from '../audio/audio';
import { statusDef } from '../engine/query';
import type { CardDef, Ctx, GameEvent, GameState, Side, VfxName } from '../engine/types';
import { arrowGeometry } from './arrow';
import { SLOTS, cardFx, slotFx, statusFx, type SlotKey } from '../data/fx';
import { useApp } from '../store/app';
import { Backdrop } from './backdrop';
import { Focus, FRONT_LAYER } from './focus';
import { Glow } from './glow';
import { setGrade } from './grade';
import { quality, surfacesReady } from './surface';
import { Birds } from './birds';
import { CameraRig, PORTRAIT, type Insets } from './camera';
import { buildIsland, gridLines, type Island } from './island';
import { Stone } from './stones';
import { loadTrees } from './trees';
import { makeDecal, makeFlyingCard, MARKS, TILE, TILT, REST_Y, Token, TOKEN, type MarkKind } from './meshes';
import { Sky } from './sky';
import { loadImage, tokenInfo } from './textures';
import { easeBack, easeIn, easeInOut, easeOut, easeOutSoft, linear, Tweens } from './tween';
import { Effects } from './vfx';
import { sunLight, windTime } from './wind';
import { porcelain, porcelainDusk, porcelainNight } from './porcelain';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { abilityCalled, cardName } from '../lang/card';
import { tr } from '../lang';

export interface Tile {
  x: number;
  y: number;
}

export interface DuelSide {
  name: string;
  life: number;
  max: number;
  owner: Side;
  x: number; // the middle of the card's foot on screen, and the card's width
  y: number;
  w: number;
}
export interface Banner {
  text: string;
  side: Side;
  kind: 'turn' | 'ability';
}

export interface StageEvents {
  hover: (tile: Tile | null) => void;
  click: (tile: Tile | null) => void;
  hold: (tile: Tile | null) => boolean; // a finger resting; true if there was something to show
  release: () => void; // the held card is being pulled away, to be dragged
  cancel: () => void;
  grab: (tile: Tile | null) => number | null; // the card here that may be picked up and dragged
  lift: (uid: number) => void;
  drop: (tile: Tile | null) => void;
  banner: (banner: Banner) => void;
  duel: (sides: [DuelSide, DuelSide] | null) => void;
}

const V = THREE.Vector3;
const ENEMY_DISTANCE = 1.12;
type Pose = { p: THREE.Vector3; q: THREE.Quaternion; s: number };

/** Where whatever drifts over the board is centred. */
const AIR = new THREE.Vector3(0, 0.1, 0);

/** White or near-black, whichever reads on a plate of this colour. */
const inkOn = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return r * 299 + g * 587 + b * 114 > 140000 ? '#1a1730' : '#fff';
};

export class Stage {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private rig = new CameraRig();
  private tweens = new Tweens();
  private popups = document.createElement('div');
  private board = new THREE.Group();
  private tokens = new Map<number, Token>();
  private stones = new Map<number, Stone>(); // the obstacles standing on the board
  private focused = new Set<number>(); // those whose health is wanted
  private marks: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[] = [];
  private cursor = makeDecal('cursor') as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  // where the two players are pointing, online: blue for the bottom of the board, red for the top
  private looks = ['#1f6bff', '#f5102f'].map((color) => {
    const mark = makeDecal('cursor') as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
    mark.material.color.set(color);
    mark.material.opacity = 0.55;
    mark.material.depthTest = false;
    mark.renderOrder = 8;
    return mark;
  });
  private path = new THREE.Group();
  private dim: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private island?: Island;
  private seed = (Math.random() * 2 ** 31) | 0; // how the island is laid out
  private snug = false; // built for a tall screen
  private birds = new Birds();
  private glow = new Glow();
  private focus = new Focus(); // the soft surroundings
  private fancy = true;
  private sky: Sky;
  private fx!: Effects;
  private fallen = new Map<number, { card: CardDef; at: THREE.Vector3 }>(); // who just died, and where
  private flying = new Set<ReturnType<typeof makeFlyingCard>>(); // cards still in the air
  private observer: ResizeObserver;
  private frame = 0;
  private picked: number | null = null;
  private generation = 0; // bumped on reset so a stale animation stops itself
  private last = performance.now();
  private time = 0;
  private down: { x: number; y: number } | null = null;
  private fingers = new Map<number, { x: number; y: number }>(); // pointers resting on the board
  private dragging = false; // moving the view, so lifting is not a tap
  private grabbed: number | null = null; // the card under a press that may be dragged
  private carrying = false;
  private pinched = false; // two fingers took part in this gesture
  private holdTimer: ReturnType<typeof setTimeout> | undefined;
  private holding = false;
  private finger = false; // was the last press a touch?
  frameCap = 0; // frames per second, 0 = as many as the screen shows
  private handOrigin: DOMRect | null = null;
  private still = document.createElement('canvas'); // the last frame of a shot, fading over the next
  private width = 4;
  private height = 5;
  ctx!: Ctx;
  duels = true;
  private backdrop = new Backdrop();
  private handheld = matchMedia('(pointer: coarse)').matches;
  private still3d = false; // a fight wants the world held
  private kept = false; // and it has been
  on: StageEvents = { hover: () => {}, click: () => {}, hold: () => false, release: () => {}, cancel: () => {}, grab: () => null, lift: () => {}, drop: () => {}, banner: () => {}, duel: () => {} };
  turnText: [string, string] = ['Your turn', "Rival's turn"]; // what the banner says for each side
  backs: (string | undefined)[] = []; // the card back of each side

  constructor(private container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    setGrade(this.renderer, true);
    this.fx = new Effects(this.renderer, this.tweens);
    container.appendChild(this.renderer.domElement);
    this.still.className = 'still';
    container.appendChild(this.still);
    this.popups.className = 'popups';
    container.appendChild(this.popups);

    this.sky = new Sky(this.scene, this.renderer);

    this.dim = new THREE.Mesh(
      new THREE.PlaneGeometry(30, 30),
      new THREE.MeshBasicMaterial({ color: '#1a1730', transparent: true, opacity: 0, depthWrite: false }),
    );
    this.dim.position.z = -4.6;
    this.dim.renderOrder = 10;
    this.dim.layers.set(FRONT_LAYER);
    // the corner marks sit over the card they are round
    this.cursor.material.color.set('#aaa8bb');
    this.cursor.renderOrder = 9;
    this.cursor.material.depthTest = false;
    this.dim.visible = false;
    this.rig.camera.add(this.dim);
    this.rig.camera.layers.enable(FRONT_LAYER);
    this.scene.add(this.rig.camera, this.board, this.path, this.cursor, ...this.looks, this.birds.group);
    this.setBoard(4, 5, this.seed);

    const el = this.renderer.domElement;
    el.addEventListener('pointermove', this.pointerMove);
    el.addEventListener('pointerleave', () => this.on.hover(null));
    el.addEventListener('pointerdown', this.pointerDown);
    el.addEventListener('pointerup', this.pointerUp);
    el.addEventListener('pointercancel', (e) => {
      this.fingers.delete(e.pointerId);
      this.endHold();
      this.letGo();
      this.down = null;
      this.dragging = false;
      if (!this.fingers.size) this.pinched = false;
    });
    // the wheel, and a trackpad's pinch, zoom about the pointer
    el.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const scale = e.deltaMode === 1 ? 30 : 1;
        this.zoom(Math.exp(-e.deltaY * scale * (e.ctrlKey ? 0.01 : 0.0016)), e.clientX, e.clientY);
      },
      { passive: false },
    );
    el.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      // some phones raise this for a long press, which is how a card is read here
      if (!this.finger) this.on.cancel();
    });
    if (import.meta.env.DEV) Object.assign(window, { stage: this }); // for looking around while building
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(container);
    this.resize();
    this.loop();
  }

  // ───────────────────────── setup

  async load(onProgress: (k: number) => void) {
    const sky = this.sky.load((k) => onProgress(k * 0.95));
    // effects arrive in their own time; nothing waits for them
    void this.fx.load();
    await Promise.all([sky, surfacesReady(), loadTrees()]);
    this.buildLand(); // now with its trees
    // compile shaders now so the first turn doesn't stutter
    this.renderer.compile(this.scene, this.rig.camera);
    onProgress(1);
  }

  /** The settings switch: surface maps, occlusion, sky light, soft shadows, particles, scattering and grade. */
  setFancy(on: boolean) {
    this.fancy = on;
    quality.value = on ? 1 : 0;
    this.sky.setFancy(on);
    setGrade(this.renderer, on);
  }

  /** Lay out a board of this size, on an island grown from `seed`. */
  setBoard(width: number, height: number, seed = (Math.random() * 2 ** 31) | 0) {
    this.seed = seed;
    this.buildBoard(width, height);
    this.rig.setBoard(width, height);
    this.focus.setBoard(width, height);
    this.buildLand();
    this.birds.group.position.z = -((height * TILE) / 2 - 2.7);
  }

  private buildBoard(width: number, height: number) {
    this.width = width;
    this.height = height;
    for (const child of this.board.children as THREE.Mesh<THREE.BufferGeometry, THREE.Material>[]) {
      // the field is made anew each time; the decals share one shape
      if (child.userData.tile) child.geometry.dispose();
      child.material.dispose();
    }
    this.board.clear();
    this.marks = [];
    // one plain slab for the whole field, with the grid drawn on it
    const slab = new THREE.Mesh(new RoundedBoxGeometry(width * TILE + 0.06, 0.1, height * TILE + 0.06, 2, 0.012), porcelain({ roughness: 0.5 }));
    slab.position.y = -0.05;
    slab.receiveShadow = true;
    const lines = gridLines(width, height, porcelainNight);
    slab.userData.tile = lines.userData.tile = true;
    this.board.add(slab, lines);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const mark = makeDecal('mark') as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
        mark.position.set(this.wx(x), 0.006, this.wz(y));
        this.marks.push(mark);
        this.board.add(mark);
      }
  }

  private wx = (x: number) => (x - (this.width - 1) / 2) * TILE;
  private wz = (y: number) => (y - (this.height - 1) / 2) * TILE;
  private restPosition = (x: number, y: number) => new V(this.wx(x), REST_Y, this.wz(y));

  private resize() {
    const { clientWidth: w, clientHeight: h } = this.container;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    const ratio = this.renderer.getPixelRatio();
    this.glow.setSize(w * ratio, h * ratio);
    this.focus.setSize(this.renderer.domElement.width, this.renderer.domElement.height);
    this.backdrop.setSize(this.renderer.domElement.width, this.renderer.domElement.height);
    this.kept = false;
    this.rig.resize(w, h);
    // the phone was turned, or the window reshaped
    if (this.island && this.tall() !== this.snug) this.buildLand();
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    this.fx.dispose();
    this.glow.dispose();
    this.focus.dispose();
    this.backdrop.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.popups.remove();
  }

  private loop = () => {
    this.frame = requestAnimationFrame(this.loop);
    const now = performance.now();
    // the margin lets a 60 or 120 Hz screen land on every second or fourth frame
    if (this.frameCap && now - this.last < 1000 / this.frameCap - 3) return;
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.time += dt;
    this.tweens.step(dt);
    for (const [uid, stone] of this.stones) stone.tick(dt, this.focused.has(uid));
    this.rig.update(dt);
    this.sky.update(this.time, this.rig.camera);
    windTime.value = this.time;
    porcelainNight.value = this.sky.night;
    porcelainDusk.value = this.sky.dusk;
    sunLight.direction.value.copy(this.sky.sunDirection);
    sunLight.colour.value.copy(this.sky.sunColour);
    this.birds.update(this.time);
    this.island?.update(this.time, this.sky.night);
    for (const [uid, token] of this.tokens) {
      token.face.position.y = uid === this.picked ? 0.07 : 0.02;
    }
    // behind a fight nothing is looked at: on a phone that frame is kept and laid down again, not drawn anew
    if (this.still3d && this.kept) this.backdrop.show(this.renderer);
    else {
      this.draw();
      // crystals bloom more after dark
      const bloom = 0.95 + this.sky.night * 0.55;
      if (this.fancy) this.glow.render(this.renderer, this.scene, this.rig.camera, bloom);
      if (this.still3d) {
        this.backdrop.keep(this.renderer);
        this.kept = true;
      }
    }
    for (const token of this.tokens.values()) token.pulse(this.time);
    // the training battle's square to tap, in step with the glow on its buttons (ui.css, 1.3s)
    for (const mark of this.marks) if (mark.visible && mark.userData.press) mark.material.opacity = 0.6 - 0.32 * Math.cos((this.time / 1.3) * Math.PI * 2);
    this.ambientFx();
    this.fx.tick(dt, this.rig.camera);
    this.fx.paint(true);
    // cards in a fight or in flight go over the whole picture, and what happens to them over those
    this.drawFront();
    this.renderer.clearDepth();
    this.fx.paint(false);
    if (this.rig.cutting) this.dissolve();
  };

  /** Lay the frame just drawn over the view and let it fade: a cross-dissolve into whatever comes next. */
  private dissolve() {
    const { domElement } = this.renderer;
    this.still.width = Math.round(domElement.width * 0.75);
    this.still.height = Math.round(domElement.height * 0.75);
    this.still.getContext('2d')?.drawImage(domElement, 0, 0, this.still.width, this.still.height);
    this.still.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 1500, easing: 'ease-in-out' });
  }

  /** The island filmed from low down, behind a screen that waits. */
  setTour(on: boolean) {
    if (on) this.rig.setInsets({ top: 0, bottom: 0, left: 0, right: 0 });
    this.rig.setTour(on);
  }

  /** The world, its surroundings softened. */
  private draw() {
    const { renderer, scene } = this;
    const camera = this.rig.camera;
    camera.layers.disable(FRONT_LAYER);
    renderer.render(scene, camera);
    // a close-up battle has the screen to itself, so the blur eases away with the dimming
    if (this.fancy) this.focus.render(renderer, camera, this.dim.visible ? 1 - this.dim.material.opacity / 0.66 : this.rig.touring ? 0.6 : 1, this.rig.closeness);
    camera.layers.enable(FRONT_LAYER);
  }

  /** Whatever must stay sharp and on top: the dimming of a close-up, its two cards, cards in flight. */
  private drawFront() {
    const { renderer, scene } = this;
    const camera = this.rig.camera;
    const mask = camera.layers.mask;
    const { autoClear } = renderer;
    camera.layers.set(FRONT_LAYER);
    renderer.autoClear = false;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(null);
    renderer.clearDepth();
    renderer.render(scene, camera);
    renderer.shadowMap.autoUpdate = true;
    renderer.autoClear = autoClear;
    camera.layers.mask = mask;
  }

  private tall = () => this.container.clientWidth / this.container.clientHeight < PORTRAIT;

  /** The island itself, shaped for the screen it is seen on. */
  private buildLand() {
    this.snug = this.tall();
    this.island?.dispose();
    this.island = buildIsland(this.renderer, this.width, this.height, this.seed, this.snug);
    this.scene.add(this.island.group);
    this.sky.setReach(this.island.reach);
    this.focus.setBanners(this.island.poles);
  }

  // ───────────────────────── input and view

  /** The board tile under a screen point. */
  tileAt(clientX: number, clientY: number) {
    return this.tileFromEvent({ clientX, clientY });
  }

  /** Every square of the board on screen during a match, for a controller to jump between. */
  tileRects(): DOMRect[] {
    if (this.rig.mode !== 'battle') return [];
    return Array.from({ length: this.width * this.height }, (_, i) => this.tileRect(i % this.width, Math.floor(i / this.width)));
  }

  /** Where a tile (and the card standing on it) is on screen. */
  tileRect(x: number, y: number): DOMRect {
    const box = this.renderer.domElement.getBoundingClientRect();
    const at = (dx: number, dz: number) => this.project(new V(this.wx(x) + dx, 0.1, this.wz(y) + dz));
    const corners = [at(-0.45, -0.45), at(0.45, -0.45), at(-0.45, 0.45), at(0.45, 0.45)];
    const xs = corners.map((c) => c.x + box.left);
    const ys = corners.map((c) => c.y + box.top);
    return new DOMRect(Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  }

  private tileFromEvent(e: { clientX: number; clientY: number }): Tile | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.rig.camera);
    const point = ray.ray.intersectPlane(new THREE.Plane(new V(0, 1, 0), -0.08), new V());
    if (!point) return null;
    const x = Math.round(point.x / TILE + (this.width - 1) / 2);
    const y = Math.round(point.z / TILE + (this.height - 1) / 2);
    const tile = x >= 0 && y >= 0 && x < this.width && y < this.height ? { x, y } : null;
    // a tap on the top of a tree means the tree, unless a card stands on the tile behind it
    if (tile && [...this.tokens.values()].some((t) => t.x === tile.x && t.y === tile.y)) return tile;
    const box3 = new THREE.Box3();
    const hit = new V();
    for (const { o, group } of this.stones.values()) {
      const half = new V((o.w * TILE) / 2 - 0.2, 0, (o.h * TILE) / 2 - 0.2);
      box3.min.copy(group.position).sub(half);
      box3.max.copy(group.position).add(half).setY(0.6);
      if (!ray.ray.intersectBox(box3, hit)) continue;
      const clamp = (v: number, from: number, size: number) => Math.max(from, Math.min(from + size - 1, v));
      return { x: clamp(Math.round(hit.x / TILE + (this.width - 1) / 2), o.x, o.w), y: clamp(Math.round(hit.z / TILE + (this.height - 1) / 2), o.y, o.h) };
    }
    return tile;
  }

  /** Zoom the battlefield, about a point on screen if one is given. */
  zoom(factor: number, clientX?: number, clientY?: number) {
    if (this.rig.mode !== 'battle') return;
    if (clientX === undefined || clientY === undefined) return this.rig.zoomBy(factor);
    const box = this.renderer.domElement.getBoundingClientRect();
    this.rig.zoomBy(factor, ((clientX - box.left) / box.width) * 2 - 1, -((clientY - box.top) / box.height) * 2 + 1);
  }

  /** Carry a card under the pointer, just off the ground. */
  private hoist(uid: number, e: { clientX: number; clientY: number }) {
    const token = this.tokens.get(uid);
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.rig.camera);
    const point = ray.ray.intersectPlane(new THREE.Plane(new V(0, 1, 0), -0.08), new V());
    if (!token || !point) return;
    token.group.position.set(point.x, REST_Y + 0.3, point.z);
    token.group.scale.setScalar(1.1);
    token.setOrder(8);
  }

  /** A carried card that was never set down goes home. */
  private letGo() {
    if (!this.carrying) return;
    this.carrying = false;
    this.grabbed = null;
    this.on.drop(null);
  }

  /** Set a carried card down on a tile. */
  async settle(uid: number, to: Tile) {
    const token = this.tokens.get(uid);
    if (!token) return;
    const from = token.group.position.clone();
    const end = this.restPosition(to.x, to.y);
    const size = token.group.scale.x;
    const moved = token.x !== to.x || token.y !== to.y;
    token.x = to.x;
    token.y = to.y;
    await this.tweens.run(0.18, (k) => {
      token.group.position.lerpVectors(from, end, k);
      token.group.scale.setScalar(size + (1 - size) * k);
    });
    token.setOrder(0);
    if (!moved) return;
    sfx('step');
    void this.fx.play(this.slot('move'), token.group.position.clone().setY(0.08), { size: 0.9, duration: 0.4 });
  }

  private pointerDown = (e: PointerEvent) => {
    this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try {
      this.renderer.domElement.setPointerCapture(e.pointerId);
    } catch {
      /* a controller's pointer cannot be captured, and needs no capturing */
    }
    if (this.fingers.size > 1) {
      // a second finger: this is a pinch, not a tap or a hold
      this.endHold();
      this.letGo();
      this.down = null;
      this.pinched = true;
      return;
    }
    this.down = { x: e.clientX, y: e.clientY };
    this.finger = e.pointerType !== 'mouse';
    this.dragging = false;
    this.pinched = false;
    this.endHold();
    this.grabbed = e.button === 0 && this.rig.mode === 'battle' ? this.on.grab(this.tileFromEvent(e)) : null;
    if (!this.finger) return;
    const at = { clientX: e.clientX, clientY: e.clientY };
    this.holdTimer = setTimeout(() => (this.holding = this.on.hold(this.tileFromEvent(at))), 320);
  };

  /**
   * Stop waiting for a hold, or end the one in progress. True if one was showing. The card it opened
   * stays on screen after the finger lifts, unless `away` puts it down.
   */
  private endHold(away = false) {
    clearTimeout(this.holdTimer);
    if (!this.holding) return false;
    this.holding = false;
    if (away) this.on.release();
    return true;
  }

  private pointerMove = (e: PointerEvent) => {
    const last = this.fingers.get(e.pointerId);
    if (!last) {
      if (e.pointerType === 'mouse') this.on.hover(this.tileFromEvent(e));
      return;
    }
    const now = { x: e.clientX, y: e.clientY };
    if (this.fingers.size > 1) {
      // pinch: the spread zooms, the middle of the two fingers drags
      const other = [...this.fingers].find(([id]) => id !== e.pointerId)![1];
      const before = Math.hypot(last.x - other.x, last.y - other.y);
      const after = Math.hypot(now.x - other.x, now.y - other.y);
      if (before > 8) this.zoom(after / before, (now.x + other.x) / 2, (now.y + other.y) / 2);
      this.rig.panBy((now.x - last.x) / 2, (now.y - last.y) / 2);
    } else if (this.down) {
      const gone = Math.hypot(now.x - this.down.x, now.y - this.down.y);
      // a card being read can still be picked up, by pulling a good way
      if (this.holding && this.grabbed !== null && gone >= 24) this.endHold(true);
      if (!this.holding && !this.dragging && gone >= (this.finger ? 12 : 8)) {
        this.dragging = true;
        clearTimeout(this.holdTimer);
        if (this.grabbed !== null) {
          this.carrying = true;
          this.on.lift(this.grabbed);
        }
      }
      if (this.dragging && this.carrying) {
        this.hoist(this.grabbed!, e);
        this.on.hover(this.tileFromEvent(e));
      } else if (this.dragging && !this.holding && this.rig.mode === 'battle') this.rig.panBy(now.x - last.x, now.y - last.y);
    }
    this.fingers.set(e.pointerId, now);
  };

  private pointerUp = (e: PointerEvent) => {
    this.fingers.delete(e.pointerId);
    if (this.pinched) {
      if (!this.fingers.size) this.pinched = false;
      return;
    }
    if (this.dragging) {
      this.dragging = false;
      this.down = null;
      if (this.carrying) {
        this.carrying = false;
        this.grabbed = null;
        this.on.drop(this.tileFromEvent(e));
      }
      return;
    }
    // lifting after reading a card is not a tap on the board
    if (this.endHold()) return void (this.down = null);
    if (!this.down || e.button === 2) return;
    const moved = Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y);
    this.down = null;
    if (moved < 12) this.on.click(this.tileFromEvent(e));
  };

  /** Keep it day for as long as this is on. */
  holdDay(on: boolean) {
    this.sky.still = on;
  }

  /** Back to the start of day. */
  morning() {
    this.sky.restart(this.time);
  }

  setMode(mode: 'menu' | 'battle') {
    // every match, and the menu on the way back from one
    if (mode === 'battle' || this.rig.mode !== mode) this.morning();
    if (mode === 'battle' && this.rig.mode !== 'battle') this.rig.intro();
    this.rig.mode = mode;
    this.rig.setInsets(this.rig.insets); // a match is framed with its flags
    this.board.visible = true;
  }

  /** A match just decided: the view draws back a little. */
  setOver(over: boolean) {
    this.rig.pull = over ? 1.12 : 1;
  }

  setInsets(insets: Insets) {
    this.rig.setInsets(insets);
  }

  /** Lean in on these tiles while a fight is chosen and fought; null draws back. */
  focusOn(tiles: Tile[] | null) {
    this.rig.focusOn(tiles && tiles.map((t) => new V(this.wx(t.x), 0, this.wz(t.y))));
  }

  /** A lap of the table before a match; see the camera. */
  flyover(delay: number, duration: number) {
    this.rig.flyover(delay, duration);
  }

  endFlyover() {
    this.rig.endFlyover();
  }

  setHandOrigin(rect: DOMRect | null) {
    this.handOrigin = rect;
  }

  hurry() {
    this.tweens.speed = 4;
  }

  private base = 1;

  /** How fast everything moves from now on: replays can be watched at double speed. */
  pace(speed: number) {
    this.base = this.tweens.speed = speed;
  }

  screenOf(tile: Tile, lift = 0.1) {
    const p = new V(this.wx(tile.x), lift, this.wz(tile.y));
    return this.project(p);
  }

  private project(p: THREE.Vector3) {
    const v = p.clone().project(this.rig.camera);
    return { x: ((v.x + 1) / 2) * this.container.clientWidth, y: ((1 - v.y) / 2) * this.container.clientHeight };
  }

  /** Whole squares that are simply there or not: nothing grows, breathes or fades. */
  setMarks(marks: Map<string, MarkKind>) {
    this.marks.forEach((mesh, i) => {
      const kind = marks.get(`${i % this.width},${Math.floor(i / this.width)}`);
      mesh.visible = !!kind;
      mesh.userData.press = kind === 'press';
      if (!kind) return;
      const look = MARKS[kind];
      mesh.material.color.set(look.color);
      mesh.material.opacity = look.opacity;
    });
  }

  /** The far edge of one of the lit squares on screen, the one nearest the middle: a tip points there. */
  litSpot(): { x: number; y: number } | null {
    const middle = { x: this.container.clientWidth / 2, y: this.container.clientHeight / 2 };
    let best: { x: number; y: number } | null = null;
    this.marks.forEach((mesh) => {
      if (!mesh.visible) return;
      const at = this.project(new V(mesh.position.x, 0, mesh.position.z - TILE * 0.25));
      if (!best || Math.hypot(at.x - middle.x, at.y - middle.y) < Math.hypot(best.x - middle.x, best.y - middle.y)) best = at;
    });
    return best;
  }

  /** Obstacles keep their health to themselves until one of these asks for it. */
  focusStones(uids: Set<number>) {
    this.focused = uids;
  }

  /** The card being commanded stands a little proud, and holds still. */
  pick(uid: number | null) {
    this.picked = uid;
  }

  setLook(side: 0 | 1, tile: Tile | null) {
    const mark = this.looks[side];
    mark.visible = !!tile;
    if (tile) mark.position.set(this.wx(tile.x), 0.014, this.wz(tile.y));
  }

  setCursor(tile: Tile | null) {
    this.cursor.visible = !!tile;
    if (tile) this.cursor.position.set(this.wx(tile.x), 0.012, this.wz(tile.y));
  }

  setPath(path: [number, number][] | null) {
    for (const child of this.path.children) {
      const mesh = child as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.path.clear();
    if (!path || path.length < 2) return;
    const mesh = new THREE.Mesh(
      arrowGeometry(path.map(([x, y]) => new THREE.Vector2(this.wx(x), this.wz(y)))),
      new THREE.MeshBasicMaterial({ color: '#2f68f5', transparent: true, opacity: 0.92, depthTest: false, toneMapped: false, side: THREE.DoubleSide }),
    );
    mesh.position.y = 0.2;
    mesh.renderOrder = 8;
    this.path.add(mesh);
  }

  // ───────────────────────── state

  private watch(side: Side) {
    this.rig.distance = side === 1 ? ENEMY_DISTANCE : 1;
  }

  reset() {
    this.generation++;
    this.pace(1);
    this.endHold();
    this.watch(0);
    for (const t of this.tokens.values()) t.dispose();
    this.tokens.clear();
    for (const stone of this.stones.values()) stone.dispose();
    this.stones.clear();
    // a match left mid-summon must not leave its card hanging in the air
    for (const card of this.flying) card.dispose();
    this.flying.clear();
    this.setMarks(new Map());
    this.setPath(null);
    this.setCursor(null);
    this.setLook(0, null);
    this.setLook(1, null);
    this.popups.replaceChildren();
    this.fx.stop();
    this.hideDim();
    this.rig.frozen = false;
    this.rig.focusOn(null);
    this.on.duel(null);
  }

  /** Load the art of every card that may appear. */
  prepare() {
    const choices = useApp.getState().config.fx;
    void this.fx.preload([
      ...SLOTS.map((s) => slotFx(choices, s.key)),
      ...Object.values(this.ctx.lib).map((c) => cardFx(choices, c)),
      ...this.ctx.rules.statuses.map((s) => statusFx(choices, s)),
    ]);
    return Promise.all(Object.values(this.ctx.lib).map((c) => loadImage(c.art.src)));
  }

  /** The effect the admin chose for a moment of the match. */
  private slot(key: SlotKey) {
    return slotFx(useApp.getState().config.fx, key);
  }

  /** The effect that never ends: whatever drifts over the board. */
  private ambientFx() {
    this.fx.sustain('air', this.slot('air'), AIR, Math.max(this.width, this.height) * 1.1);
  }

  private makeToken(s: GameState | null, uid: number, cardId: string, owner: Side, x: number, y: number) {
    const card = this.ctx.lib[cardId];
    const unit = s?.units.find((u) => u.uid === uid);
    const info = unit
      ? tokenInfo(this.ctx, s!, unit)
      : { owner, life: card.life, maxLife: card.life, strength: card.strength, king: card.type === 'king', statuses: [], spent: false };
    const token = new Token(uid, card, info, x, y);
    token.group.position.copy(this.restPosition(x, y));
    token.group.rotation.x = TILT;
    this.scene.add(token.group);
    this.tokens.set(uid, token);
    return token;
  }

  private settleToken(token: Token) {
    token.group.position.copy(this.restPosition(token.x, token.y));
    token.group.quaternion.setFromEuler(new THREE.Euler(TILT, 0, 0));
    token.group.scale.setScalar(1);
    token.setOrder(0);
  }

  sync(s: GameState) {
    if (s.phase === 'play') this.watch(s.active);
    this.syncStones(s);
    for (const u of s.units) {
      const token = this.tokens.get(u.uid) ?? this.makeToken(s, u.uid, u.cardId, u.owner, u.x, u.y);
      token.x = u.x;
      token.y = u.y;
      this.settleToken(token);
      token.update(tokenInfo(this.ctx, s, u));
    }
    for (const [uid, token] of this.tokens) {
      if (!s.units.some((u) => u.uid === uid)) {
        token.dispose();
        this.tokens.delete(uid);
      }
    }
    // somebody standing on a walkable card: it shrinks into the corner, so both can be seen
    for (const token of this.tokens.values()) {
      if (!token.card.walkable || !s.units.some((u) => u.uid !== token.uid && u.x === token.x && u.y === token.y)) continue;
      token.group.scale.setScalar(0.45);
      token.group.position.x += 0.3;
      token.group.position.z += 0.3;
      token.group.position.y += 0.14;
      token.setOrder(1);
    }
  }

  private syncStones(s: GameState) {
    for (const o of s.obstacles) {
      let stone = this.stones.get(o.uid);
      if (!stone) {
        stone = new Stone(o, this.seed);
        stone.group.position.set(this.wx(o.x + (o.w - 1) / 2), 0, this.wz(o.y + (o.h - 1) / 2));
        this.scene.add(stone.group);
        this.stones.set(o.uid, stone);
      }
      stone.setLife(o.life);
    }
    for (const [uid, stone] of this.stones) {
      if (s.obstacles.some((o) => o.uid === uid)) continue;
      stone.dispose();
      this.stones.delete(uid);
    }
  }

  /** A blow lands on an obstacle. */
  private async strikeStone(stone: Stone, e: Extract<GameEvent, { type: 'hit' }>) {
    const at = stone.group.position;
    stone.setLife(e.life);
    stone.reveal(1.6);
    this.popup(at.clone().setY(0.4), `-${e.amount}`, 'damage');
    sfx('hit');
    void this.fx.play(this.slot('rockHit'), at.clone().setY(0.5), { size: 1.4 });
    await this.tweens.run(0.3, (_, t) => (stone.group.rotation.z = Math.sin(t * 34) * 0.07 * (1 - t)), linear);
    stone.group.rotation.z = 0;
  }

  private async crumble(uid: number) {
    const stone = this.stones.get(uid);
    if (!stone) return;
    this.stones.delete(uid);
    sfx('death');
    const at = stone.group.position.clone();
    void this.fx.play(this.slot('rockBreak'), at.clone().setY(0.35), { size: 1.8, duration: 0.6 });
    await this.tweens.run(0.42, (k) => {
      stone.group.scale.set(1 - 0.4 * k, 1 - k, 1 - 0.4 * k);
      stone.group.position.y = -0.15 * k;
    });
    stone.dispose();
  }

  /** A card goes up to an obstacle and hacks at it: there is nobody to duel. */
  private async batter(events: GameEvent[], start: number): Promise<number> {
    const attack = events[start] as Extract<GameEvent, { type: 'attack' }>;
    const a = this.tokens.get(attack.uid);
    const stone = this.stones.get(attack.target);
    let i = start + 1;
    if (!a || !stone) return i;
    const home = a.group.position.clone();
    a.setOrder(20);
    for (; i < events.length; i++) {
      const e = events[i];
      if (e.type === 'hit' && e.to === attack.target) {
        const impact = home.clone().lerp(stone.group.position, 0.55).setY(0.6);
        sfx('swing');
        const from = a.group.position.clone();
        await this.tweens.run(0.18, (k) => a.group.position.lerpVectors(from, impact, k), easeIn);
        await Promise.all([this.strikeStone(stone, e), this.tweens.run(0.22, (k) => a.group.position.lerpVectors(impact, home, k))]);
      } else if (e.type === 'crumble' && e.uid === attack.target) await this.crumble(e.uid);
      else break;
    }
    a.setOrder(0);
    return i;
  }

  private async rebound(e: Extract<GameEvent, { type: 'hit' }>) {
    const stone = this.stones.get(e.to)!;
    const striker = e.from === undefined || e.from === null ? undefined : this.tokens.get(e.from);
    if (!striker) return void (await this.strikeStone(stone, e));
    const home = striker.group.position.clone();
    const impact = home.clone().lerp(stone.group.position, 0.55).setY(0.6);
    striker.setOrder(20);
    sfx('swing');
    await this.tweens.run(0.18, (k) => striker.group.position.lerpVectors(home, impact, k), easeIn);
    await Promise.all([this.strikeStone(stone, e), this.tweens.run(0.22, (k) => striker.group.position.lerpVectors(impact, home, k))]);
    striker.setOrder(0);
  }

  // ───────────────────────── effects

  private popup(at: THREE.Vector3, text: string, kind: string, color?: string) {
    const { x, y } = this.project(at);
    const el = document.createElement('div');
    el.className = `popup ${kind}`;
    el.textContent = text;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    if (color) {
      el.style.setProperty('--c', color);
      el.style.setProperty('--on', inkOn(color));
    }
    el.addEventListener('animationend', () => el.remove());
    this.popups.appendChild(el);
  }

  private fly(obj: THREE.Object3D, to: Pose, duration: number, arc = 0, ease = easeOut) {
    const p = obj.position.clone();
    const q = obj.quaternion.clone();
    const s = obj.scale.x;
    return this.tweens.run(
      duration,
      (k) => {
        obj.position.lerpVectors(p, to.p, k);
        obj.position.y += Math.sin(Math.min(1, k) * Math.PI) * arc;
        obj.quaternion.slerpQuaternions(q, to.q, Math.min(1, k));
        obj.scale.setScalar(s + (to.s - s) * k);
      },
      ease,
    );
  }

  /** A pose held in front of the camera, facing it. x and y are in view units at that distance. */
  private cameraPose(x: number, y: number, distance: number, scale: number): Pose {
    const camera = this.rig.camera;
    camera.updateMatrixWorld();
    // shift so that (0,0) is the middle of the screen even though the view is off-centre
    const centre = new V(0, 0, 0.5).unproject(camera).sub(camera.position);
    const forward = camera.getWorldDirection(new V());
    const p = camera.position.clone().add(centre.multiplyScalar(distance / centre.dot(forward)));
    const right = new V(1, 0, 0).applyQuaternion(camera.quaternion);
    const up = new V(0, 1, 0).applyQuaternion(camera.quaternion);
    p.addScaledVector(right, x).addScaledVector(up, y);
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, forward.clone().negate(), up.clone().negate()));
    return { p, q, s: scale };
  }

  /** Where the hand card sits on screen, as a pose in the 3D world. */
  private handPose(owner: Side): Pose {
    const distance = 4;
    const h = this.container.clientHeight;
    const unit = (2 * distance * Math.tan(THREE.MathUtils.degToRad(this.rig.camera.fov / 2))) / h;
    if (owner === 0 && this.handOrigin) {
      const rect = this.handOrigin;
      const box = this.container.getBoundingClientRect();
      const x = (rect.left + rect.width / 2 - box.left - box.width / 2) * unit;
      const y = -(rect.top + rect.height / 2 - box.top - box.height / 2) * unit;
      return this.cameraPose(x, y, distance, (rect.width * unit) / TOKEN);
    }
    if (owner === 0) return this.cameraPose(0, -(h / 2 + 90) * unit, distance, 0.75);
    // the rival's comes out from just under the top bar, never from behind it
    const s = 0.34;
    const y = (h / 2 - this.rig.insets.top - 8) * unit - (TOKEN * 1.4 * s) / 2;
    return this.cameraPose(0, y, distance, s);
  }

  private async summon(e: Extract<GameEvent, { type: 'summon' }>, after: GameState) {
    const token = this.makeToken(null, e.uid, e.cardId, e.side, e.x, e.y);
    const unit = after.units.find((u) => u.uid === e.uid);
    if (unit) token.update({ ...tokenInfo(this.ctx, after, unit), spent: false });
    const rest = this.restPosition(e.x, e.y);
    const flat = new THREE.Quaternion().setFromEuler(new THREE.Euler(TILT, 0, 0));
    token.group.visible = false;
    const flying = makeFlyingCard(token.card, e.side, this.backs[e.side]);
    this.flying.add(flying);
    this.scene.add(flying.mesh);
    const from = e.fromHand ? this.handPose(e.side) : { p: rest.clone().add(new V(0, 3.4, e.side === 0 ? 1.6 : -1.6)), q: flat, s: 1.1 };
    flying.mesh.position.copy(from.p);
    flying.mesh.quaternion.copy(from.q);
    flying.mesh.scale.setScalar(from.s);
    // the rival's card never shows its face on the way
    if (e.side === 1 && e.fromHand) flying.mesh.rotateZ(Math.PI);

    const hover: Pose = {
      p: rest.clone().add(new V(0, 1.15, 0.25)),
      q: new THREE.Quaternion().setFromEuler(new THREE.Euler(0.62, 0, 0)),
      s: 1.22,
    };
    if (e.fromHand) {
      // played from a hand, it shows off its back first and then turns over
      const turned = { ...hover, q: this.faceDown(hover.q, 1) };
      if (e.side === 1) await this.carry(flying.mesh, turned);
      else await this.fly(flying.mesh, turned, 0.4, 0.1, easeOutSoft);
      await this.reveal(flying.mesh, hover);
    } else await this.fly(flying.mesh, hover, 0.5, 0.35, easeOutSoft);
    await this.tweens.wait(0.16);
    // the tall card crops itself into a square as it comes down
    const start = flying.mesh.position.clone();
    const q = flying.mesh.quaternion.clone();
    await this.tweens.run(
      0.3,
      (k) => {
        flying.mesh.position.lerpVectors(start, rest.clone().setY(REST_Y + 0.07), k);
        flying.mesh.quaternion.slerpQuaternions(q, flat, k);
        const squash = 1 - (1 - 1 / 1.4) * k;
        flying.mesh.scale.set(1.22 - 0.22 * k, 1, (1.22 - 0.22 * k) * squash);
        flying.front.repeat.set(1, squash);
        flying.front.offset.set(0, (1 - squash) / 2);
      },
      easeIn,
    );
    flying.dispose();
    token.group.visible = true;
    sfx('summon');
    void this.fx.play(this.slot(e.side === 0 ? 'summon' : 'summonRival'), rest.clone().setY(0.06), { size: 1.7 });
    // a card whose passive is always on shows its own look as it arrives
    if (token.card.ability?.when === 'aura') void this.fx.play(this.moveFx(token.card), this.over(token), { size: 1.45 });
    await this.tweens.run(0.22, (k) => token.group.scale.setScalar(1 + 0.12 * (1 - k)), easeBack);
  }

  /** A pose turned over about the card's long side: 1 shows the back, 0 the face. */
  private faceDown(q: THREE.Quaternion, amount: number) {
    return q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new V(0, 0, 1), Math.PI * amount));
  }

  /** Hold the back up for a moment, then turn the card over. */
  private async reveal(mesh: THREE.Object3D, to: Pose) {
    await this.tweens.wait(0.42);
    sfx('draw');
    await this.tweens.run(
      0.36,
      (k) => {
        mesh.quaternion.copy(this.faceDown(to.q, 1 - k));
        mesh.position.copy(to.p).y += Math.sin(k * Math.PI) * 0.3;
      },
      easeInOut,
    );
  }

  /** The rival drags its card in from the top of the screen: slow enough to follow, leaning into the pull. */
  private async carry(mesh: THREE.Object3D, to: Pose) {
    const p = mesh.position.clone();
    const q = mesh.quaternion.clone();
    const s = mesh.scale.x;
    const side = to.p.x >= 0 ? -1 : 1;
    const bend = p.clone().lerp(to.p, 0.55).add(new V(side * 0.9, 0.5, 0));
    const forward = new V(0, 0, 1);
    await this.tweens.run(
      1.05,
      (k) => {
        const a = p.clone().lerp(bend, k);
        const b = bend.clone().lerp(to.p, k);
        mesh.position.lerpVectors(a, b, k);
        mesh.quaternion.slerpQuaternions(q, to.q, k);
        mesh.rotateOnWorldAxis(forward, side * Math.sin(k * Math.PI) * 0.22);
        mesh.scale.setScalar(s + (to.s - s) * k);
      },
      easeInOut,
    );
  }

  private async useItem(e: Extract<GameEvent, { type: 'item' }>) {
    const card = this.ctx.lib[e.cardId];
    const target = this.tokens.get(e.target);
    if (!target) return;
    const flying = makeFlyingCard(card, e.side, this.backs[e.side]);
    this.flying.add(flying);
    this.scene.add(flying.mesh);
    const from = this.handPose(e.side);
    flying.mesh.position.copy(from.p);
    flying.mesh.quaternion.copy(from.q);
    flying.mesh.scale.setScalar(from.s);
    const over: Pose = {
      p: target.group.position.clone().add(new V(0, 1.25, 0.2)),
      q: new THREE.Quaternion().setFromEuler(new THREE.Euler(0.8, 0, 0)),
      s: 1.15,
    };
    if (e.side === 1) flying.mesh.rotateZ(Math.PI);
    sfx('draw');
    await this.fly(flying.mesh, { ...over, q: this.faceDown(over.q, 1) }, 0.55, 0.3, easeOutSoft);
    await this.reveal(flying.mesh, over);
    this.on.banner({ text: cardName(card), side: e.side, kind: 'ability' });
    await this.tweens.wait(0.35);
    await this.fly(flying.mesh, { p: target.group.position.clone().setY(0.3), q: over.q, s: 0.1 }, 0.22, 0, easeIn);
    flying.dispose();
    sfx('magic');
    void this.fx.play(this.moveFx(card) || this.slot('item'), this.over(target), { size: 1.8 });
  }

  private async move(uid: number, path: [number, number][]) {
    const token = this.tokens.get(uid);
    if (!token) return;
    const [tx, ty] = path[path.length - 1];
    if (token.x === tx && token.y === ty) return;
    token.x = tx;
    token.y = ty;
    for (const [x, y] of path.slice(1)) {
      const from = token.group.position.clone();
      const to = this.restPosition(x, y);
      sfx('step');
      await this.tweens.run(
        0.15,
        (k) => {
          token.group.position.lerpVectors(from, to, k);
          token.group.position.y += Math.sin(k * Math.PI) * 0.22;
        },
        x === tx && y === ty ? easeOut : linear,
      );
    }
    void this.fx.play(this.slot('move'), token.group.position.clone().setY(0.08), { size: 0.9, duration: 0.4 });
  }

  /** Show a move before it is committed. */
  async previewMove(uid: number, path: [number, number][]) {
    await this.move(uid, path);
  }

  /** Where an effect on this card is drawn. */
  private over(token: Token) {
    // a little towards the camera, so the card does not hide the back half of an effect
    return token.group.position.clone().add(new V(0, 0.25, 0)).lerp(this.rig.camera.position, 0.05);
  }

  /** A card's own move: what its ability or passive looks like. */
  private moveFx(card: CardDef) {
    return cardFx(useApp.getState().config.fx, card);
  }

  /** How a status looks, the same whoever gave it. */
  private statusEffect(id: string): VfxName {
    const def = statusDef(this.ctx, id);
    return def ? statusFx(useApp.getState().config.fx, def) : '';
  }

  private strikeEffect(token: Token, e: Extract<GameEvent, { type: 'hit' }>) {
    const name = e.status ? this.statusEffect(e.status) : this.slot(e.kind === 'counter' ? 'counter' : 'attack');
    void this.fx.play(name, this.over(token), { size: 1.5 });
    if (!e.status && e.amount) this.guards(token, this.over(token), 1.2);
  }

  /** A status that changes what a blow does shows itself as the blow lands. */
  private guards(token: Token, at: THREE.Vector3, size: number) {
    for (const def of this.ctx.rules.statuses)
      if ((def.bonusDamageTaken || def.damageTakenMultiplier !== 1) && token.info.statuses.some((s) => s.icon === def.icon))
        void this.fx.play(this.statusEffect(def.id), at, { size });
  }

  private async ability(e: Extract<GameEvent, { type: 'ability' }>) {
    const source = this.tokens.get(e.uid);
    // a passive that answers its own death plays where the card stood
    const gone = source ? undefined : this.fallen.get(e.uid);
    const card = source?.card ?? gone?.card;
    if (!card) return;
    const side = source?.info.owner ?? this.tokens.get(e.targets[0])?.info.owner ?? 0;
    this.on.banner({ text: abilityCalled(this.tokens.get(e.uid)?.card, e.name), side, kind: 'ability' });
    sfx('magic');
    const own = this.moveFx(card);
    if (!source) {
      void this.fx.play(own, gone!.at, { size: 1.9 });
      await this.tweens.wait(0.5);
      return;
    }
    const at = source.group.position.clone();
    void this.fx.play(this.slot('ability'), at.clone().setY(0.06), { size: 1.6 });
    await this.tweens.run(0.34, (k) => {
      source.group.position.y = at.y + Math.sin(k * Math.PI) * 0.35;
      source.group.scale.setScalar(1 + Math.sin(k * Math.PI) * 0.14);
    });
    const others = e.targets.filter((t) => t !== e.uid).map((t) => this.tokens.get(t)).filter(Boolean) as Token[];
    await Promise.all(others.map((t) => this.fx.play(this.slot('link'), this.over(source), { to: this.over(t), size: 0.8, duration: 0.42 })));
    if (!own) return;
    // the card's own move first, then whatever it does to them (healing, poison and so on)
    for (const t of others.length ? others : [source]) void this.fx.play(own, this.over(t), { size: 1.5 });
    await this.tweens.wait(0.55);
  }

  /** The word and fireworks of a critical hit, over whoever took it. */
  private critical(at: THREE.Vector3, spot: THREE.Vector3, size: number) {
    this.popup(at, 'Critical!', 'luck crit');
    sfx('death');
    void this.fx.play(this.slot('crit'), spot, { size: 1.1 * size });
  }

  /** A shield flashes between the two cards. */
  private parried(at: THREE.Vector3, spot: THREE.Vector3, size: number) {
    this.popup(at, 'Parry!', 'luck parry');
    sfx('defend');
    void this.fx.play(this.slot('parry'), spot, { size: 1.4 * size });
  }

  private async hit(e: Extract<GameEvent, { type: 'hit' }>) {
    const token = this.tokens.get(e.to);
    if (!token) return;
    if (e.luck === 'parry') {
      this.parried(token.group.position, this.over(token), 1);
      // it stands its ground, swelling for a moment
      await this.tweens.run(0.42, (k) => token.group.scale.setScalar(1 + Math.sin(k * Math.PI) * 0.18), linear);
      token.group.scale.setScalar(1);
      return;
    }
    token.update({ life: e.life });
    if (e.luck === 'crit') this.critical(token.group.position, this.over(token), 1);
    const def = e.status ? statusDef(this.ctx, e.status) : undefined;
    this.popup(token.group.position, e.amount ? `-${e.amount}` : '0', e.luck === 'crit' ? 'damage crit' : 'damage', def?.color);
    sfx(def ? 'status' : 'hit');
    this.strikeEffect(token, e);
    const base = token.group.position.clone();
    await this.tweens.run(0.24, (_, t) => (token.group.position.x = base.x + Math.sin(t * 30) * 0.07 * (1 - t)), linear);
    token.group.position.copy(base);
  }

  private async heal(e: Extract<GameEvent, { type: 'heal' }>) {
    const token = this.tokens.get(e.to);
    if (!token) return;
    token.update({ life: e.life });
    this.popup(token.group.position, `+${e.amount}`, 'heal');
    sfx('heal');
    void this.fx.play(this.slot('heal'), this.over(token), { size: 1.35 });
    await this.tweens.wait(0.22);
  }

  private async status(e: Extract<GameEvent, { type: 'status' }>) {
    const token = this.tokens.get(e.to);
    const def = statusDef(this.ctx, e.status);
    if (!token || !def) return;
    const rest = token.info.statuses.filter((s) => s.icon !== def.icon);
    token.update({ statuses: e.on ? [...rest, { icon: def.icon, color: def.color }] : rest });
    if (!e.on) return;
    sfx(e.status === this.ctx.rules.guardStatus ? 'defend' : 'status');
    this.popup(token.group.position, tr(def.name), 'word', def.color);
    void this.fx.play(this.statusEffect(e.status), this.over(token), { size: 1.45 });
    await this.tweens.wait(0.26);
  }

  private async death(uid: number) {
    const token = this.tokens.get(uid);
    if (!token) return;
    sfx('death');
    this.tokens.delete(uid);
    const at = token.group.position.clone();
    this.fallen.set(uid, { card: token.card, at: this.over(token) });
    void this.fx.play(this.slot('death'), this.over(token), { size: 1.8, duration: 0.6 });
    const s = token.group.scale.x;
    await this.tweens.run(0.38, (k) => {
      token.group.scale.setScalar(s * (1 - k));
      token.group.position.y = at.y + k * 0.4;
      token.group.rotateY(0.14);
    });
    token.dispose();
  }

  // ───────────────────────── duel (cards attacking each other)

  private showDim() {
    this.dim.visible = true;
    return this.tweens.run(0.3, (k) => (this.dim.material.opacity = 0.66 * k));
  }

  private hideDim() {
    this.still3d = false;
    this.dim.visible = false;
    this.dim.material.opacity = 0;
  }

  private duelLayout() {
    const viewH = 2 * 4 * Math.tan(THREE.MathUtils.degToRad(this.rig.camera.fov / 2));
    const viewW = viewH * this.rig.camera.aspect;
    const scale = Math.min(1.08, viewW / 2.5 / TOKEN);
    return { gap: Math.min(viewW * 0.25, 0.8), scale };
  }

  /** The attack event and everything that happens to these two cards as a result. */
  private async duel(events: GameEvent[], start: number): Promise<number> {
    const generation = this.generation;
    const stale = () => generation !== this.generation;
    const attack = events[start] as Extract<GameEvent, { type: 'attack' }>;
    const a = this.tokens.get(attack.uid);
    const d = this.tokens.get(attack.target);
    if (!a || !d) return start + 1;
    const pair = [a.uid, d.uid];
    const involved = (e: GameEvent) => {
      if (e.type === 'hit' || e.type === 'heal' || e.type === 'status' || e.type === 'buff') return pair.includes(e.to);
      if (e.type === 'ability') return pair.includes(e.uid) && e.targets.every((t) => pair.includes(t));
      return e.type === 'death' && pair.includes(e.uid);
    };
    // your card stands on the left, like an RPG battle screen
    const [left, right] = a.info.owner === 0 ? [a, d] : [d, a];
    let under: (uid: number) => { x: number; y: number; w: number };
    const hud = () =>
      !stale() &&
      this.on.duel([left, right].map((t) => ({ name: cardName(t.card), life: t.info.life, max: t.info.maxLife, owner: t.info.owner, ...under(t.uid) })) as [DuelSide, DuelSide]);

    if (!this.duels) return this.quickAttack(events, start, a, d, involved);

    this.rig.frozen = true;
    const { gap, scale } = this.duelLayout();
    const poses = new Map<number, Pose>([
      [left.uid, this.cameraPose(-gap, 0.04, 4, scale)],
      [right.uid, this.cameraPose(gap, 0.04, 4, scale)],
    ]);
    a.setOrder(22);
    d.setOrder(21);
    a.lift(true);
    d.lift(true);
    a.update({ bare: true });
    d.update({ bare: true });
    under = (uid) => {
      const { p, q, s } = poses.get(uid)!;
      // the card lies in its own x and z
      const foot = this.project(new V(0, 0, (TOKEN / 2) * s).applyQuaternion(q).add(p));
      const edge = this.project(new V((TOKEN / 2) * s, 0, 0).applyQuaternion(q).add(p));
      return { x: foot.x, y: foot.y, w: 2 * (edge.x - this.project(p).x) };
    };
    this.still3d = this.handheld;
    this.kept = false;
    hud();
    await Promise.all([this.showDim(), this.fly(a.group, poses.get(a.uid)!, 0.45, 0.3, easeOutSoft), this.fly(d.group, poses.get(d.uid)!, 0.45, 0.3, easeOutSoft)]);
    await this.tweens.wait(0.18);

    let i = start + 1;
    for (; !stale() && i < events.length && involved(events[i]); i++) {
      const e = events[i];
      if (e.type === 'hit' && (e.kind === 'attack' || e.kind === 'counter')) {
        const striker = this.tokens.get(e.from!);
        const target = this.tokens.get(e.to);
        if (!striker || !target) continue;
        const home = poses.get(striker.uid)!;
        const there = poses.get(target.uid)!;
        const crit = e.luck === 'crit';
        const back = home.p.clone().lerp(there.p, crit ? -0.3 : -0.12);
        const impact = home.p.clone().lerp(there.p, 0.62);
        striker.setOrder(23);
        target.setOrder(21);
        if (e.luck === 'parry') {
          await this.parry(striker, target, home, there);
          hud();
          continue;
        }
        if (crit) {
          // a long wind-up, glowing, before it comes down
          void this.fx.play(this.slot('windup'), home.p.clone().lerp(this.rig.camera.position, 0.08), { size: 0.8 * home.s, duration: 0.45 });
          sfx('magic');
          await this.fly(striker.group, { p: back, q: home.q, s: home.s * 1.22 }, 0.34, 0.06);
          await this.tweens.wait(0.16);
        } else await this.fly(striker.group, { p: back, q: home.q, s: home.s * 1.04 }, 0.2);
        sfx('swing');
        await this.fly(striker.group, { p: impact, q: home.q, s: home.s * 1.1 }, 0.14, 0, easeIn);
        target.update({ life: e.life });
        hud();
        sfx('hit');
        this.popup(there.p, e.amount ? `-${e.amount}` : '0', crit ? 'damage big crit' : 'damage big');
        const spark = there.p.clone().lerp(impact, 0.45).lerp(this.rig.camera.position, 0.12);
        void this.fx.play(this.slot(e.kind === 'counter' ? 'counter' : 'attack'), spark, { size: 1.5 * home.s });
        if (e.amount) this.guards(target, spark, 1.2 * home.s);
        if (crit) this.critical(there.p, spark, home.s);
        const away = there.p.clone().lerp(home.p, crit ? -0.24 : -0.1);
        await this.tweens.wait(crit ? 0.24 : 0.06); // hit stop
        await Promise.all([
          this.fly(striker.group, home, 0.34),
          this.fly(target.group, { p: away, q: there.q, s: there.s * (crit ? 0.86 : 0.95) }, 0.1).then(() => this.fly(target.group, there, crit ? 0.4 : 0.26)),
        ]);
        await this.tweens.wait(0.12);
      } else if (e.type === 'hit') {
        const t = this.tokens.get(e.to);
        if (!t) continue;
        const def = e.status ? statusDef(this.ctx, e.status) : undefined;
        t.update({ life: e.life });
        hud();
        this.popup(t.group.position, `-${e.amount}`, 'damage big', def?.color);
        sfx(def ? 'status' : 'hit');
        this.strikeEffect(t, e);
        await this.tweens.wait(0.32);
      } else if (e.type === 'status') await this.status(e).then(hud);
      else if (e.type === 'heal') await this.heal(e).then(hud);
      else if (e.type === 'ability') {
        this.on.banner({ text: abilityCalled(this.tokens.get(e.uid)?.card, e.name), side: this.tokens.get(e.uid)?.info.owner ?? 0, kind: 'ability' });
        await this.tweens.wait(0.3);
      } else if (e.type === 'death') await this.death(e.uid);
    }
    await this.tweens.wait(0.25);
    if (stale()) return events.length;
    this.on.duel(null);
    const back = [a, d].filter((t) => this.tokens.has(t.uid));
    await Promise.all([
      ...back.map((t) => this.fly(t.group, { p: this.restPosition(t.x, t.y), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(TILT, 0, 0)), s: 1 }, 0.4, 0.2, easeOutSoft)),
      this.tweens.run(0.3, (k) => (this.dim.material.opacity = 0.66 * (1 - k))),
    ]);
    back.forEach((t) => {
      t.setOrder(0);
      t.lift(false);
      t.update({ bare: false });
    });
    this.hideDim();
    this.rig.frozen = false;
    return i;
  }

  /** The blow is met halfway and thrown back. */
  private async parry(striker: Token, target: Token, home: Pose, there: Pose) {
    const meet = home.p.clone().lerp(there.p, 0.5);
    const tilt = new THREE.Quaternion().setFromAxisAngle(new V(0, 0, 1).applyQuaternion(this.rig.camera.quaternion), striker.info.owner === 0 ? 0.3 : -0.3);
    await this.fly(striker.group, { p: home.p.clone().lerp(there.p, -0.12), q: home.q, s: home.s * 1.04 }, 0.2);
    sfx('swing');
    target.setOrder(23);
    striker.setOrder(21);
    await Promise.all([
      this.fly(striker.group, { p: meet.clone().lerp(home.p, 0.2), q: home.q, s: home.s * 1.08 }, 0.14, 0, easeIn),
      this.fly(target.group, { p: meet.clone().lerp(there.p, 0.35), q: there.q, s: there.s * 1.18 }, 0.14, 0, easeIn),
    ]);
    this.parried(meet, meet.clone().lerp(this.rig.camera.position, 0.15), home.s);
    await this.tweens.wait(0.16);
    // the attacker reels away, the defender settles back
    await Promise.all([
      this.fly(striker.group, { p: home.p.clone().lerp(there.p, -0.34), q: tilt.multiply(home.q), s: home.s * 0.9 }, 0.18),
      this.fly(target.group, there, 0.36),
    ]);
    await this.fly(striker.group, home, 0.3);
    await this.tweens.wait(0.12);
  }

  private async quickAttack(events: GameEvent[], start: number, a: Token, d: Token, involved: (e: GameEvent) => boolean) {
    let i = start + 1;
    for (; i < events.length && involved(events[i]); i++) {
      const e = events[i];
      if (e.type === 'hit' && (e.kind === 'attack' || e.kind === 'counter')) {
        const [striker, target] = e.from === a.uid ? [a, d] : [d, a];
        const home = striker.group.position.clone();
        const impact = home.clone().lerp(target.group.position, 0.55).setY(0.3);
        if (e.luck === 'crit') await this.tweens.run(0.28, (k) => (striker.group.position.y = home.y + k * 0.7));
        const from = striker.group.position.clone();
        sfx('swing');
        await this.tweens.run(0.16, (k) => striker.group.position.lerpVectors(from, impact, k), easeIn);
        await Promise.all([this.hit(e), this.tweens.run(0.22, (k) => striker.group.position.lerpVectors(impact, home, k))]);
      } else if (e.type === 'hit') await this.hit(e);
      else if (e.type === 'heal') await this.heal(e);
      else if (e.type === 'status') await this.status(e);
      else if (e.type === 'death') await this.death(e.uid);
    }
    return i;
  }

  // ───────────────────────── playback

  async play(events: GameEvent[], after: GameState) {
    const generation = this.generation;
    this.fallen.clear();
    for (let i = 0; i < events.length && generation === this.generation; ) {
      const e = events[i];
      if (e.type === 'attack') {
        i = this.stones.has(e.target) ? await this.batter(events, i) : await this.duel(events, i);
        continue;
      }
      i++;
      switch (e.type) {
        case 'summon':
          await this.summon(e, after);
          break;
        case 'item':
          await this.useItem(e);
          break;
        case 'move':
          await this.move(e.uid, e.path);
          break;
        case 'ability':
          await this.ability(e);
          break;
        case 'hit':
          // a blow back that a rock takes for a card in cover
          if (this.stones.has(e.to)) await this.rebound(e);
          else await this.hit(e);
          break;
        case 'heal':
          await this.heal(e);
          break;
        case 'status':
          await this.status(e);
          break;
        case 'buff': {
          const token = this.tokens.get(e.to);
          if (token) {
            this.popup(token.group.position, `${e.amount > 0 ? '+' : ''}${e.amount} ${e.stat}`, 'word', '#ffd874');
            void this.fx.play(this.slot(e.amount > 0 ? 'buff' : 'debuff'), this.over(token), { size: 1.2 });
          }
          await this.tweens.wait(0.25);
          break;
        }
        case 'death':
          await this.death(e.uid);
          break;
        case 'crumble':
          await this.crumble(e.uid);
          break;
        case 'turnStart':
          this.watch(e.side);
          if (e.side === 0) sfx('turn');
          this.on.banner({ text: this.turnText[e.side], side: e.side, kind: 'turn' });
          await this.tweens.wait(0.85);
          break;
        case 'coins':
          if (events[i - 2]?.type === 'ability') sfx('coins');
          break;
        case 'draw':
        case 'win':
          break;
      }
    }
    this.tweens.speed = this.base;
    if (generation === this.generation) this.sync(after);
  }
}
