/**
 * Battle effects: true 3D particle effects from the Effekseer sample packs (CC0), played by the
 * Effekseer runtime (MIT) into the same picture as the board. Files are in public/effects, see README.
 */
import * as THREE from 'three';
import type { VfxName } from '../engine/types';
import type { Tweens } from './tween';
import { linear } from './tween';

interface Look {
  /** Folder under public/effects. */
  dir: string;
  /** The packs were authored at very different sizes. */
  scale: number;
  /** Playback speed: they were made to be admired, a turn should not wait for them. */
  speed: number;
  /** How long the game waits for it, in seconds. */
  duration: number;
  /** How high above the spot it starts. */
  lift?: number;
  tint?: [number, number, number];
}

const LOOKS: Record<VfxName, Look> = {
  hit: { dir: 'hit', scale: 0.04, speed: 1.5, duration: 0.36 },
  impact: { dir: 'impact', scale: 0.28, speed: 1.5, duration: 0.34 },
  burst: { dir: 'burst', scale: 0.25, speed: 1.3, duration: 0.6 },
  stars: { dir: 'stars', scale: 0.25, speed: 1.6, duration: 0.6 },
  ring: { dir: 'ring', scale: 0.24, speed: 2, duration: 0.6 },
  firering: { dir: 'ring', scale: 0.24, speed: 2, duration: 0.6, tint: [255, 110, 80] },
  vortex: { dir: 'vortex', scale: 0.085, speed: 1.6, duration: 0.6 },
  rise: { dir: 'rise', scale: 0.28, speed: 1.4, duration: 0.65 },
  venom: { dir: 'venom', scale: 0.2, speed: 1.4, duration: 0.65, tint: [130, 255, 90] },
  flame: { dir: 'flame', scale: 0.18, speed: 1.4, duration: 0.7 },
  smoke: { dir: 'smoke', scale: 0.26, speed: 1.4, duration: 0.6 },
};

export interface EffectOptions {
  /** Relative to the effect's usual size. */
  size?: number;
  color?: string;
  duration?: number;
  /** Lie on the board: it starts at the height given, with no lift. */
  flat?: boolean;
  /** Travel here while playing, in an arc. */
  to?: THREE.Vector3;
}

let runtime: Promise<boolean> | undefined;

/** The runtime is a classic script plus a wasm file; fetch both once. */
function loadRuntime() {
  return (runtime ??= new Promise<boolean>((done) => {
    const script = document.createElement('script');
    script.src = 'effekseer/effekseer.min.js';
    script.onload = () => effekseer.initRuntime('effekseer/effekseer.wasm', () => done(true), () => done(false));
    script.onerror = () => done(false);
    document.head.appendChild(script);
  }));
}

export class Effects {
  private context: effekseer.EffekseerContext | null = null;
  private effects = new Map<string, effekseer.EffekseerEffect>();
  private live = new Set<effekseer.EffekseerHandle>();
  private disposed = false;

  constructor(private renderer: THREE.WebGLRenderer, private tweens: Tweens) {}

  async load() {
    if (!(await loadRuntime()) || this.disposed) return; // the game plays on without sparkle
    const context = effekseer.createContext();
    context.init(this.renderer.getContext() as WebGLRenderingContext, { instanceMaxCount: 4000, squareMaxCount: 8000 });
    // three.js keeps its own record of the graphics state, and is reset after we draw
    context.setRestorationOfStatesFlag(false);
    this.context = context;
    await Promise.all([...new Set(Object.values(LOOKS).map((l) => l.dir))].map((dir) => this.fetch(dir)));
    this.renderer.state.reset();
  }

  private fetch(dir: string) {
    return new Promise<void>((done) => {
      const effect = this.context!.loadEffect(
        `effects/${dir}/fx.efkefc`,
        1,
        () => {
          this.effects.set(dir, effect);
          done();
        },
        () => done(),
        // textures are filed under the keys the effect asks for them by
        (path) => `${path}.png`,
      );
    });
  }

  /** Call right after the scene is rendered, so effects sit among the 3D things. */
  draw(dt: number, camera: THREE.PerspectiveCamera) {
    const context = this.context;
    if (!context || !this.live.size) return;
    context.update(dt * 60);
    context.setProjectionMatrix(camera.projectionMatrix.elements as unknown as Float32Array);
    context.setCameraMatrix(camera.matrixWorldInverse.elements as unknown as Float32Array);
    context.draw();
    this.renderer.state.reset();
    for (const handle of this.live) if (!handle.exists) this.live.delete(handle);
  }

  stop() {
    this.context?.stopAll();
    this.live.clear();
  }

  dispose() {
    this.disposed = true;
    this.stop();
    if (this.context) effekseer.releaseContext(this.context);
    this.context = null;
  }

  async play(name: VfxName, at: THREE.Vector3, options: EffectOptions = {}) {
    const look = LOOKS[name];
    if (!look) return;
    const { size = 1, color, duration = look.duration, flat = false, to } = options;
    const effect = this.effects.get(look.dir);
    const from = at.clone();
    if (!flat) from.y += look.lift ?? 0;
    const handle = effect && this.context ? this.context.play(effect, from.x, from.y, from.z) : null;
    if (handle) {
      const s = look.scale * size;
      handle.setScale(s, s, s);
      handle.setSpeed(look.speed);
      const tint = color ? rgb(color) : look.tint;
      if (tint) handle.setAllColor(tint[0], tint[1], tint[2], 255);
      this.live.add(handle);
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

function rgb(hex: string): [number, number, number] | undefined {
  if (hex === '#ffffff') return undefined;
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}
