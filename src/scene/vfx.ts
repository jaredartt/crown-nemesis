/**
 * Battle effects: animated sprite sheets from the CC0 Brackeys VFX Bundle (public/vfx, see README),
 * standing up facing the camera or lying flat on the board.
 */
import * as THREE from 'three';
import type { VfxName } from '../engine/types';
import type { Tweens } from './tween';
import { linear } from './tween';

interface Sheet {
  cols: number;
  rows: number;
  /** Frames worth showing (some sheets trail off into empty ones). */
  frames: number;
  /** Width over height of one frame. */
  aspect: number;
  duration: number;
  /** Loops and still clouds need easing in and out; bursts already do. */
  fade?: boolean;
}

const SHEETS: Record<VfxName, Sheet> = {
  hit: { cols: 6, rows: 5, frames: 13, aspect: 1, duration: 0.36 },
  impact: { cols: 6, rows: 4, frames: 13, aspect: 148 / 192, duration: 0.34 },
  burst: { cols: 6, rows: 5, frames: 28, aspect: 1, duration: 0.6 },
  stars: { cols: 6, rows: 5, frames: 23, aspect: 140 / 131, duration: 0.6 },
  ring: { cols: 6, rows: 5, frames: 30, aspect: 1, duration: 0.6, fade: true },
  firering: { cols: 6, rows: 5, frames: 30, aspect: 190 / 192, duration: 0.6, fade: true },
  vortex: { cols: 6, rows: 5, frames: 22, aspect: 190 / 192, duration: 0.6 },
  rise: { cols: 6, rows: 5, frames: 30, aspect: 1, duration: 0.65, fade: true },
  venom: { cols: 6, rows: 5, frames: 30, aspect: 160 / 119, duration: 0.65, fade: true },
  flame: { cols: 16, rows: 4, frames: 40, aspect: 0.5, duration: 0.7, fade: true },
  smoke: { cols: 8, rows: 8, frames: 30, aspect: 1, duration: 0.6, fade: true },
};

export interface EffectOptions {
  size?: number;
  color?: string;
  opacity?: number;
  duration?: number;
  /** Lie on the board instead of facing the camera. */
  flat?: boolean;
  /** Travel here while playing, in an arc. */
  to?: THREE.Vector3;
  /** Swell from this share of the size to all of it. */
  grow?: number;
}

type Drawn = THREE.Sprite | THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;

export class Effects {
  private sheets = new Map<VfxName, THREE.Texture>();
  // a texture per effect on screen, reused so each is only sent to the graphics card once
  private spare = new Map<VfxName, THREE.Texture[]>();
  private plane = new THREE.PlaneGeometry(1, 1);

  constructor(private scene: THREE.Scene, private tweens: Tweens) {}

  async load() {
    const loader = new THREE.TextureLoader();
    await Promise.all(
      (Object.keys(SHEETS) as VfxName[]).map(async (name) => {
        const texture = await loader.loadAsync(`vfx/${name}.webp`);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.generateMipmaps = false;
        texture.minFilter = THREE.LinearFilter;
        this.sheets.set(name, texture);
      }),
    );
  }

  async play(name: VfxName, at: THREE.Vector3, options: EffectOptions = {}) {
    const sheet = SHEETS[name];
    const base = this.sheets.get(name);
    if (!sheet || !base) return;
    const { size = 1, color = '#ffffff', opacity = 1, duration = sheet.duration, flat = false, to, grow = 1 } = options;
    const pool = this.spare.get(name) ?? [];
    this.spare.set(name, pool);
    const map = pool.pop() ?? base.clone();
    map.repeat.set(1 / sheet.cols, 1 / sheet.rows);

    const settings = { map, color, transparent: true, depthWrite: false, depthTest: flat, toneMapped: false };
    const drawn: Drawn = flat ? new THREE.Mesh(this.plane, new THREE.MeshBasicMaterial(settings)) : new THREE.Sprite(new THREE.SpriteMaterial(settings));
    if (flat) drawn.rotation.x = -Math.PI / 2;
    drawn.renderOrder = flat ? 3 : 30;
    const from = at.clone();
    this.scene.add(drawn);

    const show = (t: number) => {
      const frame = Math.min(sheet.frames - 1, Math.floor(t * sheet.frames));
      map.offset.set((frame % sheet.cols) / sheet.cols, 1 - (Math.floor(frame / sheet.cols) + 1) / sheet.rows);
      const s = size * (grow + (1 - grow) * Math.min(1, t * 2.5));
      drawn.scale.set(s * sheet.aspect, s, 1);
      drawn.material.opacity = opacity * (sheet.fade ? Math.min(1, t * 6, (1 - t) * 3) : 1);
      if (to) {
        drawn.position.lerpVectors(from, to, t);
        drawn.position.y += Math.sin(t * Math.PI) * 0.8;
      } else drawn.position.copy(from);
    };
    show(0);
    await this.tweens.run(duration, (_, t) => show(t), linear);
    drawn.removeFromParent();
    drawn.material.dispose();
    pool.push(map);
  }
}
