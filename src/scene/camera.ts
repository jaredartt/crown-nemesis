/** A damped camera: it always glides toward its goal, so every move eases out. */
import * as THREE from 'three';
import { TILE } from './meshes';

/** Narrower than this, width to height, and a screen counts as standing upright. */
export const PORTRAIT = 0.85;
/** On an upright screen, the room in pixels kept under your own banners, so their cloth clears the hand. */
const HEM = 16;

/**
 * The shots shown behind the screens you wait on: low, nearly level views of the island that drift one way,
 * then the other. Each is [from, to] in degrees round the table (0 is your side) and above it, and how far
 * out it stands, in board lengths.
 */
const SHOTS: { around: [number, number]; above: [number, number]; reach: [number, number] }[] = [
  { around: [-40, -12], above: [12, 14], reach: [2.5, 2.35] },
  { around: [72, 44], above: [9, 11], reach: [2.15, 2.15] },
  { around: [126, 102], above: [13, 15], reach: [2.4, 2.3] },
  { around: [-70, -98], above: [10, 13], reach: [2.2, 2.35] },
];
export const SHOT_SECONDS = 9;
/** How long the camera takes to swing down to the first of them. */
const GLIDE_SECONDS = 1.8;

export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
  log?: number; // keep the board's left edge this far in if the other side has room: the battle log stands there
}

export class CameraRig {
  camera = new THREE.PerspectiveCamera(34, 1, 0.1, 500);
  mode: 'menu' | 'battle' = 'menu';
  pull = 1; // above 1 the view stands a little further back
  insets: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
  frozen = false;
  /** How far back the match camera sits: 1 on your turn, a little more while the enemy plays. */
  distance = 1;
  private eased = 1;
  private width = 1;
  private height = 1;
  private home = new THREE.Vector3(0, 9, 7);
  private homeTarget = new THREE.Vector3(0, 0, 0.3);
  private position = new THREE.Vector3(0, 16, 16);
  private target = new THREE.Vector3(0, 0, 0);
  private close: { at: THREE.Vector3; zoom: number } | null = null; // leaning in on a fight
  private time = 0;
  private board = { width: 4, height: 5 };
  private zoom = 1; // 1 shows the whole board
  private pan = new THREE.Vector2(); // where a zoomed view has been dragged to (x, z)
  private nimble = 0; // seconds left of following the fingers closely
  private flight: { from: number; duration: number } | null = null; // a lap of the table, in performance time
  /** `from` and `glide` carry the view from where it was to the first shot, 0 to 1. */
  private tour: { shot: number; time: number; next: boolean; glide: number; from: { position: THREE.Vector3; target: THREE.Vector3 } } | null = null;

  resize(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.fit();
  }

  /** From the opening view, the board as large as the bars leave room for, to about three tiles across. */
  private get limits(): [number, number] {
    return [1, THREE.MathUtils.clamp(Math.max(this.board.width / 4, this.board.height / 5) * 2.2, 2.2, 6)];
  }

  /**
   * Zoom by a factor, keeping the spot under (nx, ny) where it is; both run from -1 to 1 across the screen.
   */
  zoomBy(factor: number, nx?: number, ny?: number) {
    const [min, max] = this.limits;
    if (this.flight) return;
    this.close = null; // your hand on the view wins
    const next = THREE.MathUtils.clamp(this.zoom * factor, min, max);
    if (next === this.zoom || this.frozen) return;
    if (nx !== undefined && ny !== undefined) {
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
      const at = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
      if (at) {
        const under = new THREE.Vector2(at.x - this.homeTarget.x, at.z - this.homeTarget.z);
        this.pan.sub(under).multiplyScalar(this.zoom / next).add(under);
      }
    }
    this.zoom = next;
    this.nimble = 0.5;
    this.clampPan();
  }

  /** Drag the view by this many screen pixels. */
  panBy(dx: number, dy: number) {
    if (this.frozen || this.flight) return;
    this.close = null;
    const distance = this.position.distanceTo(this.target);
    const perPixel = (2 * distance * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))) / this.height;
    const lean = Math.sin(Math.atan2(this.home.y, this.home.z - this.homeTarget.z)); // ground runs away from the eye
    this.pan.x -= dx * perPixel;
    this.pan.y -= (dy * perPixel) / lean;
    this.nimble = 0.5;
    this.clampPan();
  }

  /** How far the view is zoomed in: 0 with the whole board showing, 1 from about two and a half times. */
  get closeness() {
    return this.mode === 'battle' ? THREE.MathUtils.clamp((this.zoom - 1) / 1.5, 0, 1) : 0;
  }

  /** Lean in on these points of the board; null glides back to where you were. */
  focusOn(points: THREE.Vector3[] | null) {
    if (!points?.length) {
      this.close = null;
      return;
    }
    const box = new THREE.Box3().setFromPoints(points);
    const size = box.getSize(new THREE.Vector3());
    const room = Math.min((this.board.width * TILE) / (size.x + 2 * TILE), (this.board.height * TILE) / (size.z + 2 * TILE));
    this.close = { at: box.getCenter(new THREE.Vector3()), zoom: THREE.MathUtils.clamp(room, 1.15, 1.7) };
  }

  resetView() {
    this.close = null;
    this.zoom = 1;
    this.pan.set(0, 0);
  }

  /** Only as far as keeps the board in view. */
  private clampPan() {
    const room = (half: number) => (this.zoom > 1.02 ? half * (1 - 1 / this.zoom) + 0.25 : 0);
    const x = room((this.board.width / 2) * TILE);
    const z = room((this.board.height / 2) * TILE);
    this.pan.set(THREE.MathUtils.clamp(this.pan.x, -x, x), THREE.MathUtils.clamp(this.pan.y, -z, z));
  }

  setBoard(width: number, height: number) {
    this.board = { width, height };
    this.resetView();
    if (this.width > 1) this.fit();
  }

  setInsets(insets: Insets) {
    this.insets = insets;
    this.fit();
  }

  /** Film the island in turn, or go back to the ordinary view. Either way the camera travels there. */
  setTour(on: boolean) {
    if (on === !!this.tour) return;
    this.tour = on ? { shot: 0, time: 0, next: false, glide: 0, from: { position: this.position.clone(), target: this.target.clone() } } : null;
    if (on) {
      this.resetView();
      this.flight = null;
    }
  }

  /** True for the one frame before the view jumps elsewhere: the moment to keep a still to dissolve from. */
  get cutting() {
    return !!this.tour?.next;
  }

  get touring() {
    return !!this.tour;
  }

  private film(dt: number) {
    const tour = this.tour!;
    if (tour.next) {
      tour.shot = (tour.shot + 1) % SHOTS.length;
      tour.time = 0;
      tour.next = false;
    }
    tour.time += dt;
    const { around, above, reach } = SHOTS[tour.shot];
    const k = Math.min(1, tour.time / SHOT_SECONDS);
    const at = ([from, to]: [number, number]) => THREE.MathUtils.lerp(from, to, k);
    const azimuth = THREE.MathUtils.degToRad(at(around));
    const elevation = THREE.MathUtils.degToRad(at(above));
    const span = Math.max(this.board.width, this.board.height) * TILE;
    // an upright screen sees a narrower slice, so it stands further off, with the island lower down
    const upright = this.camera.aspect < 1;
    const far = at(reach) * span * (upright ? 1.9 : 1);
    this.target.set(0, upright ? 2 : 0.7, 0);
    this.position.set(Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.cos(azimuth) * Math.cos(elevation)).multiplyScalar(far).add(this.target);
    if (tour.glide < 1) this.glide(dt);
    if (tour.time >= SHOT_SECONDS) tour.next = true;
    this.camera.position.copy(this.position);
    this.camera.lookAt(this.target);
    this.camera.updateMatrixWorld();
  }

  /** Partway to the shot: swung round the island rather than cut through it, moving off at once. */
  private glide(dt: number) {
    const tour = this.tour!;
    tour.glide = Math.min(1, tour.glide + dt / GLIDE_SECONDS);
    const k = 1 - (1 - tour.glide) ** 3;
    const from = new THREE.Spherical().setFromVector3(tour.from.position.clone().sub(tour.from.target));
    const to = new THREE.Spherical().setFromVector3(this.position.clone().sub(this.target));
    const turn = THREE.MathUtils.euclideanModulo(to.theta - from.theta + Math.PI, Math.PI * 2) - Math.PI;
    this.target.lerpVectors(tour.from.target, this.target, k);
    this.position
      .setFromSphericalCoords(THREE.MathUtils.lerp(from.radius, to.radius, k), THREE.MathUtils.lerp(from.phi, to.phi, k), from.theta + turn * k)
      .add(this.target);
  }

  /** Start far away so the camera swoops in. */
  intro() {
    this.resetView();
    this.position.set(-7, 14, 13);
    this.target.set(0, 0, -1);
  }

  /** Once round the table and into the seat: hold at the start for `delay`, then fly for `duration` (ms). */
  flyover(delay: number, duration: number) {
    this.resetView();
    this.eased = this.distance = 1;
    this.flight = { from: performance.now() + delay, duration };
  }

  /** Stop flying; the ordinary damping glides the rest of the way. */
  endFlyover() {
    this.flight = null;
  }

  /** Where the lap has got to: a full turn that starts wide and low behind the rival and settles at home. */
  private fly(t: number) {
    // eases out of the start and, more gently, into the seat
    const k = t < 0.4 ? 0.4 * Math.pow(t / 0.4, 2) : 1 - 0.6 * Math.pow((1 - t) / 0.6, 3);
    const seat = this.home.clone().sub(this.homeTarget);
    const radius = seat.length();
    const height = Math.asin(seat.y / radius);
    const azimuth = (1 - k) * Math.PI * 1.75;
    const rise = k * k * (3 - 2 * k);
    const elevation = THREE.MathUtils.lerp(THREE.MathUtils.degToRad(17), height, rise);
    const reach = radius * (1 + 0.32 * Math.sin(Math.PI * Math.min(1, k * 1.15)) - 0.12 * (1 - rise));
    this.target.set(0, 0.35, 0).lerp(this.homeTarget, rise);
    this.position.set(Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.cos(azimuth) * Math.cos(elevation)).multiplyScalar(reach).add(this.target);
  }

  /** Find the closest viewpoint that keeps the whole board inside the area the HUD leaves free. */
  private fit() {
    const { width: W, height: H, insets, camera } = this;
    const portrait = W / H < PORTRAIT;
    const pitch = THREE.MathUtils.degToRad(portrait ? 72 : 62); // how steeply it looks down: 90 is straight above
    camera.aspect = W / H;
    const cx = insets.left + (W - insets.left - insets.right) / 2;
    const cy = insets.top + (H - insets.top - insets.bottom) / 2;
    camera.setViewOffset(W, H, W / 2 - cx, H / 2 - cy, W, H);
    camera.updateProjectionMatrix();

    // an upright screen keeps a sliver beside the board; the board itself comes first
    const hw = (this.board.width / 2) * TILE + (portrait ? 0.14 : 0.12);
    const hd = (this.board.height / 2) * TILE + 0.08;
    const points = [-hw, hw].flatMap((x) => [new THREE.Vector3(x, 0, -hd), new THREE.Vector3(x, 0, hd), new THREE.Vector3(x, 0.45, -hd)]);
    // what must never go behind the top bar: the flags at the far corners, and a card being played on the
    // far row, at the top of its flourish (stage.ts)
    const flag = this.mode === 'battle' ? (this.board.width / 2) * TILE + (portrait ? 0.33 : 0.79) : 0;
    const high = [
      ...[-flag, flag].map((x) => new THREE.Vector3(x, 1.45, -(this.board.height / 2) * TILE - (portrait ? 0.5 : 0))),
      new THREE.Vector3(0, 2.15, -(this.board.height / 2) * TILE + TILE / 2 - 0.45),
    ];
    // and the feet of your own two flags, which must clear the hand: seen from nearly above, the hem of the
    // cloth, hanging in front of the pole, is what reaches lowest
    const own = portrait ? (this.board.width / 2) * TILE - 0.2 : flag; // yours stand further in there (island.ts)
    const feet = this.mode === 'battle' ? [-own, own].map((x) => new THREE.Vector3(x, portrait ? 0.34 : 0, (this.board.height / 2) * TILE + (portrait ? 0.62 : 0))) : [];
    const hem = portrait ? HEM : 4;
    const probe = new THREE.Vector3();
    const fits = (d: number, tz: number) => {
      camera.position.set(0, Math.sin(pitch) * d, tz + Math.cos(pitch) * d);
      camera.lookAt(0, 0, tz);
      camera.updateMatrixWorld();
      const low = high.every((p) => ((1 - probe.copy(p).project(camera).y) / 2) * H >= insets.top + (insets.top ? 8 : 0));
      const clear = feet.every((p) => ((1 - probe.copy(p).project(camera).y) / 2) * H <= H - insets.bottom - hem);
      return low && clear && points.every((p) => {
        probe.copy(p).project(camera);
        const px = ((probe.x + 1) / 2) * W;
        const py = ((1 - probe.y) / 2) * H;
        return px >= insets.left && px <= W - insets.right && py >= insets.top && py <= H - insets.bottom;
      });
    };
    let best = { d: 200, tz: 0 };
    for (let tz = -0.6; tz <= 1.2; tz += 0.1) {
      let lo = 4;
      let hi = 200;
      for (let i = 0; i < 18; i++) {
        const mid = (lo + hi) / 2;
        if (fits(mid, tz)) hi = mid;
        else lo = mid;
      }
      if (hi < best.d) best = { d: hi, tz };
    }
    // A narrow screen has height to spare: the board sits down by the hand, and the spare is above it.
    // The picture is slid down rather than the camera moved, which would widen the near edge past the sides.
    const d = best.d * 1.005;
    const { tz } = best;
    fits(d, tz);
    if (insets.bottom) {
      const down = (p: THREE.Vector3) => ((1 - probe.copy(p).project(camera).y) / 2) * H;
      const lowest = Math.max(...points.map(down), ...feet.map((p) => down(p) + (portrait ? HEM : 0)));
      const across = points.map((p) => ((probe.copy(p).project(camera).x + 1) / 2) * W);
      const slide = Math.max(0, Math.min((insets.log ?? 0) - Math.min(...across), W - insets.right - Math.max(...across)));
      camera.setViewOffset(W, H, W / 2 - cx - slide, H / 2 - cy - (H - insets.bottom - lowest), W, H);
      camera.updateProjectionMatrix();
    }
    this.homeTarget.set(0, 0, tz);
    this.home.set(0, Math.sin(pitch) * d, tz + Math.cos(pitch) * d);
  }

  update(dt: number) {
    this.time += dt;
    if (this.tour) return this.film(dt);
    const goal = this.home.clone();
    const target = this.homeTarget.clone();
    if (this.mode === 'menu') {
      const a = Math.sin(this.time * 0.07) * 0.6;
      const r = Math.max(14, this.home.length() * 1.4);
      goal.set(Math.sin(a) * r * 0.75, r * 0.55, Math.cos(a) * r * 0.75);
      target.set(0, 0.2, 0);
    }
    // a slow glide out for the enemy's turn and back in for yours
    this.eased += (this.distance * this.pull - this.eased) * (1 - Math.exp(-dt * 1.6));
    if (this.mode === 'battle') {
      const close = this.close;
      goal.sub(target).multiplyScalar(this.eased / Math.max(this.zoom, close?.zoom ?? 0)).add(target);
      const slide = close ? new THREE.Vector3(close.at.x - target.x, 0, close.at.z - target.z) : new THREE.Vector3(this.pan.x, 0, this.pan.y);
      goal.add(slide);
      target.add(slide);
    }
    // during a match the view holds still: a camera that drifts with the mouse is nauseating.
    // It moves only when you zoom or drag it, and then it keeps up with your hand.
    this.nimble = Math.max(0, this.nimble - dt);
    const k = 1 - Math.exp(-dt * (this.nimble ? 14 : 3.2));
    const flight = this.mode === 'battle' ? this.flight : null;
    if (flight) {
      const t = THREE.MathUtils.clamp((performance.now() - flight.from) / flight.duration, 0, 1);
      this.fly(t);
      if (t === 1) this.flight = null;
    } else if (!this.frozen) {
      this.position.lerp(goal, k);
      this.target.lerp(target, k);
    }
    this.camera.position.copy(this.position);
    this.camera.lookAt(this.target);
    this.camera.updateMatrixWorld();
  }
}
