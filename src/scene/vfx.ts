/**
 * Battle effects: true 3D particle effects from the Effekseer sample packs (CC0), played by the
 * Effekseer runtime (MIT) into the same picture as the board. Files are in public/effects, see README.
 */
import * as THREE from 'three';
import { HALF_LYING_EFFECTS, LYING_EFFECTS, MODEL_FILES } from '../data/effects';
import { resolveFx, type FxInfo } from '../data/fx';
import type { Tweens } from './tween';
import { linear } from './tween';

export interface EffectOptions {
  /** 1 reaches about half a tile from where it starts. */
  size?: number;
  duration?: number;
  /** Travel here while playing, in an arc. */
  to?: THREE.Vector3;
}

/** How far a size 1 effect reaches, in board units. */
const REACH = 0.5;

let runtime: Promise<boolean> | undefined;

/** The runtime is a classic script plus a wasm file; fetch both once. */
export function loadRuntime() {
  return (runtime ??= new Promise<boolean>((done) => {
    const script = document.createElement('script');
    script.src = 'effekseer/effekseer.min.js';
    script.onload = () => effekseer.initRuntime('effekseer/effekseer.wasm', () => done(true), () => done(false));
    script.onerror = () => done(false);
    document.head.appendChild(script);
  }));
}

const MODELS = new Set(MODEL_FILES);
/** How far an effect leans back to face the camera: all the way, unless it is made to lie on the floor. */
const lean = (id: string) => (LYING_EFFECTS.includes(id) ? 0 : HALF_LYING_EFFECTS.includes(id) ? 0.5 : 1);
const SHARED = /^[0-9A-F]{32}-[0-9A-F]{8}$/;

/** Load one effect; textures and models that several share are kept once, under their own keys. */
export function loadFx(context: effekseer.EffekseerContext, info: FxInfo) {
  return new Promise<effekseer.EffekseerEffect | null>((done) => {
    // a file that never arrives must not keep anything waiting
    const late = setTimeout(() => done(null), 15000);
    const effect = context.loadEffect(
      info.file,
      1,
      () => {
        clearTimeout(late);
        done(effect);
      },
      () => {
        clearTimeout(late);
        done(null);
      },
      (path) => {
        const key = path.slice(path.lastIndexOf('/') + 1);
        return SHARED.test(key) ? `effects/res/${key}${MODELS.has(key) ? '' : '.png'}` : path;
      },
    );
  });
}

/** Playback speed: they were made to be admired, a turn should not wait for them. */
export const speedOf = (info: FxInfo) => (info.loop ? 1.3 : Math.min(2.2, Math.max(1, info.len / 48)));

interface Live {
  age: number;
  loop: boolean;
  ambient?: boolean; // part of the scenery, so things in front of it hide it
}

interface Sustained {
  value: string;
  handle: effekseer.EffekseerHandle;
  age: number;
}

export class Effects {
  private context: effekseer.EffekseerContext | null = null;
  private effects = new Map<string, Promise<effekseer.EffekseerEffect | null>>();
  private ready = new Map<string, effekseer.EffekseerEffect>();
  private live = new Map<effekseer.EffekseerHandle, Live>();
  private held = new Map<string, Sustained>();
  private disposed = false;
  private generation = 0;
  private started?: Promise<void>;
  private facing = new THREE.Euler(0, 0, 0, 'YXZ'); // which way the camera looks

  constructor(private renderer: THREE.WebGLRenderer, private tweens: Tweens) {}

  load() {
    return (this.started ??= this.start());
  }

  private async start() {
    if (!(await loadRuntime()) || this.disposed) return; // the game plays on without sparkle
    const context = effekseer.createContext();
    this.release();
    context.init(this.renderer.getContext() as WebGLRenderingContext, { instanceMaxCount: 4000, squareMaxCount: 8000 });
    this.release();
    // three.js keeps its own record of the graphics state, and is reset after we draw
    context.setRestorationOfStatesFlag(false);
    this.context = context;
  }

  private fetch(info: FxInfo) {
    let found = this.effects.get(info.id);
    if (!found) {
      found = this.load().then(async () => {
        if (!this.context) return null;
        this.release();
        const loading = loadFx(this.context, info);
        this.release();
        const effect = await loading;
        if (effect) this.ready.set(info.id, effect);
        this.release();
        return effect;
      });
      this.effects.set(info.id, found);
    }
    return found;
  }

  /** Fetch ahead of time whatever these choices stand for, so nothing is loaded mid-blow. */
  async preload(values: (string | undefined)[]) {
    await Promise.all(values.map((v) => resolveFx(v)).map((f) => f && this.fetch(f.info)));
  }

  /** Move everything on by one frame; `paint` then draws it. */
  tick(dt: number, camera: THREE.PerspectiveCamera) {
    this.facing.setFromQuaternion(camera.quaternion, 'YXZ');
    const context = this.context;
    if (!context || !this.live.size) return;
    context.update(dt * 60);
    context.setProjectionMatrix(camera.projectionMatrix.elements as unknown as Float32Array);
    context.setCameraMatrix(camera.matrixWorldInverse.elements as unknown as Float32Array);
    for (const [handle, life] of this.live) {
      life.age += dt;
      // one that never ends by itself is told to, then cut off
      if (life.loop && life.age > 1.2) handle.stopRoot();
      if (!handle.exists || life.age > (life.loop ? 2.6 : 5)) {
        handle.stop();
        this.live.delete(handle);
      }
    }
    for (const held of this.held.values()) held.age += dt;
  }

  /**
   * Draw either what belongs to the scenery or what belongs to the play. The first goes down while the
   * world's depth is still there; the second goes over everything, so no card or ground cuts it in half.
   */
  paint(ambient: boolean) {
    const context = this.context;
    if (!context || !this.live.size) return;
    this.release();
    context.beginDraw();
    for (const [handle, life] of this.live) if (!!life.ambient === ambient) context.drawHandle(handle);
    context.endDraw();
    this.release();
  }

  /**
   * Let go of three.js's shape data before the effects library touches the graphics chip, and after it: the
   * library loads into whatever vertex array is bound, and wrote its own corners into the one all the cards
   * on the board share. They came out as slivers. Also called at the end of every frame, because effect
   * files finish arriving between frames.
   */
  release() {
    this.renderer.resetState();
    (this.renderer.getContext() as WebGL2RenderingContext).bindVertexArray(null);
  }

  private spawn(info: FxInfo, at: THREE.Vector3, size: number, tint?: [number, number, number]) {
    const effect = this.ready.get(info.id);
    const handle = effect && this.context ? this.context.play(effect, at.x, at.y, at.z) : null;
    if (handle) {
      const s = (REACH / info.r) * size;
      handle.setScale(s, s, s);
      if (tint) handle.setAllColor(tint[0], tint[1], tint[2], 255);
    }
    return handle;
  }

  private quench(spot: string) {
    const held = this.held.get(spot);
    if (!held) return;
    held.handle.stop();
    this.live.delete(held.handle);
    this.held.delete(spot);
  }

  /** Keep something burning at a spot: call every frame, and with no value to put it out. */
  sustain(spot: string, value: string, at: THREE.Vector3, size: number) {
    if (this.held.get(spot)?.value !== value) this.quench(spot);
    const found = resolveFx(value);
    if (!found) return;
    const { info, tint } = found;
    if (!this.ready.has(info.id)) return void this.fetch(info);
    const held = this.held.get(spot);
    // the next one starts while the last is still going, so there is no gap
    const period = info.loop ? Infinity : Math.max(0.3, (info.len / 60) * 0.7);
    if (held?.handle.exists && held.age < period) return;
    const handle = this.spawn(info, at, size, tint);
    if (!handle) return;
    // one that lasts for ever is not cut off by age
    this.live.set(handle, { age: info.loop ? -Infinity : 0, loop: false, ambient: true });
    this.held.set(spot, { value, handle, age: 0 });
  }

  stop() {
    this.generation++;
    this.context?.stopAll();
    this.live.clear();
    this.held.clear();
  }

  dispose() {
    this.disposed = true;
    this.stop();
    if (this.context) effekseer.releaseContext(this.context);
    this.context = null;
  }

  async play(value: string, at: THREE.Vector3, options: EffectOptions = {}) {
    const found = resolveFx(value);
    if (!found) return;
    const { info, tint } = found;
    const { size = 1, duration = Math.min(0.6, Math.max(0.3, info.len / 60 / speedOf(info))), to } = options;
    const from = at.clone();
    const generation = this.generation;
    // not fetched yet: give it a moment, then go on without it
    if (!this.ready.has(info.id)) await Promise.race([this.fetch(info), this.tweens.wait(0.3)]);
    if (generation !== this.generation) return;
    const handle = this.spawn(info, from, size, tint);
    if (handle) {
      handle.setSpeed(speedOf(info));
      // they are made to be seen from the front: tip them to meet a camera that looks down, or circles turn to ovals
      const turn = lean(info.id);
      handle.setRotation(this.facing.x * turn, this.facing.y * turn, 0);
      this.live.set(handle, { age: 0, loop: info.loop });
    }
    // the game keeps its rhythm even if the effect could not load
    await this.tweens.run(
      duration,
      (_, t) => {
        if (!to || !handle) return;
        const p = from.clone().lerp(to, t);
        handle.setLocation(p.x, p.y + Math.sin(t * Math.PI) * 0.8, p.z);
      },
      linear,
    );
    if (to && handle) handle.stopRoot();
  }
}
