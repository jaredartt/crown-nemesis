/** The living air of the diorama: a torch on every banner pole, motes by day, fireflies by night. */
import * as THREE from 'three';
import { GLOW_LAYER } from './glow';

export const glowTexture = () => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const g = canvas.getContext('2d')!;
  const fade = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  fade.addColorStop(0, 'rgba(255,255,255,1)');
  fade.addColorStop(0.25, 'rgba(255,255,255,.55)');
  fade.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = fade;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
};

/** Smooth noise along time: a flame never repeats itself the way a sine wave does. */
const jitter = (t: number, seed: number) => {
  const at = (n: number) => {
    const v = Math.sin((n + seed * 57) * 127.1) * 43758.5453;
    return (v - Math.floor(v)) * 2 - 1;
  };
  const i = Math.floor(t);
  const f = t - i;
  return at(i) + (at(i + 1) - at(i)) * f * f * (3 - 2 * f);
};

const EMBERS = 16; // per fire

/**
 * Fire is the flame flipbook from the CC0 VFX bundle, looping, with embers climbing out of it. Its
 * warmth reaches the ground only through a real light, which wavers in strength and place; the soft
 * halo comes from the bloom pass, not from a picture pasted over the air.
 */
export class Torches {
  private flames: { sprites: THREE.Sprite[]; light: THREE.PointLight; maps: THREE.Texture[]; home: THREE.Vector3; seed: number }[] = [];
  private embers: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  readonly group = new THREE.Group();

  constructor() {
    const copies: THREE.Texture[] = [];
    const base = new THREE.TextureLoader().load('vfx/flame.webp', () => {
      // the copies share the picture, so they only need telling once it has arrived
      for (const map of copies) map.needsUpdate = true;
    });
    base.colorSpace = THREE.SRGBColorSpace;
    for (let i = 0; i < 4; i++) {
      // a broad flame and a brighter heart in front of it, out of step with each other
      const maps = [base.clone(), base.clone()];
      const sprites = maps.map((map, layer) => {
        copies.push(map);
        map.repeat.set(1 / 16, 1 / 4);
        const material = new THREE.SpriteMaterial({ map, color: layer ? '#ffe2b0' : '#ff9a45', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
        const sprite = new THREE.Sprite(material);
        sprite.center.set(0.5, 0.12);
        sprite.layers.enable(GLOW_LAYER);
        this.group.add(sprite);
        return sprite;
      });
      const light = new THREE.PointLight('#ffa552', 0, 7, 2);
      this.group.add(light);
      this.flames.push({ sprites, light, maps, home: new THREE.Vector3(), seed: i * 2.3 + 0.7 });
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(4 * EMBERS * 3), 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(4 * EMBERS * 3), 3));
    this.embers = new THREE.Points(
      geometry,
      new THREE.PointsMaterial({ map: glowTexture(), size: 0.05, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
    );
    this.embers.frustumCulled = false;
    this.embers.layers.enable(GLOW_LAYER);
    this.group.add(this.embers);
  }

  /** Stand a fire on each pole. */
  place(poles: THREE.Vector3[]) {
    this.flames.forEach((f, i) => {
      f.home.copy(poles[i]);
      f.sprites[0].position.set(f.home.x, f.home.y - 0.03, f.home.z);
      f.sprites[1].position.set(f.home.x, f.home.y - 0.01, f.home.z + 0.02);
    });
  }

  /** `night` runs from 0 in daylight to 1 in the dark, when the torches take over. */
  update(time: number, night: number) {
    const position = this.embers.geometry.attributes.position as THREE.BufferAttribute;
    const colour = this.embers.geometry.attributes.color as THREE.BufferAttribute;
    this.flames.forEach((f, i) => {
      // slow breathing, a quicker waver and a fine crackle
      const flicker = 1 + jitter(time * 2.1, f.seed) * 0.1 + jitter(time * 7.3, f.seed + 1) * 0.09 + jitter(time * 17, f.seed + 2) * 0.05;
      f.sprites.forEach((sprite, layer) => {
        const frame = Math.floor(time * (layer ? 31 : 24) + f.seed * 11 + layer * 23) % 64;
        f.maps[layer].offset.set((frame % 16) / 16, 1 - (Math.floor(frame / 16) + 1) / 4);
        const big = layer ? 0.62 : 1;
        sprite.scale.set(0.34 * big * (1 + (flicker - 1) * 0.5), 0.7 * big * flicker, 1);
      });
      f.light.intensity = (0.5 + night * 4.8) * flicker;
      // the light stands a little in from the pole so the banner catches it, and dances with the flame
      f.light.position.set(f.home.x * 0.95 + jitter(time * 5, f.seed + 3) * 0.035, f.home.y + 0.32 + jitter(time * 6, f.seed + 4) * 0.04, f.home.z * 0.97 + jitter(time * 4, f.seed + 5) * 0.035);

      for (let e = 0; e < EMBERS; e++) {
        const n = i * EMBERS + e;
        const seed = n * 0.618;
        const k = (time * (0.32 + (seed % 0.3)) + seed * 3.7) % 1;
        const sway = 0.05 + k * 0.2;
        position.setXYZ(
          n,
          f.home.x + Math.sin(seed * 9 + time * 1.7 + k * 5) * sway,
          f.home.y + 0.12 + k * (0.7 + (seed % 0.5)),
          f.home.z + Math.cos(seed * 7 + time * 1.3 + k * 4) * sway,
        );
        // bright yellow as it leaves the fire, then deep red, then gone
        const fade = Math.min(1, k * 9) * (1 - k) * (0.45 + night * 0.75);
        colour.setXYZ(n, fade * 1.5, fade * (0.95 - k * 0.75), fade * (0.42 - k * 0.4));
      }
    });
    position.needsUpdate = colour.needsUpdate = true;
  }
}

const COUNT = 150;

export class Motes {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private seeds: number[][] = [];

  constructor() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3));
    for (let i = 0; i < COUNT; i++) this.seeds.push([(Math.random() - 0.5) * 12, Math.random() * 2.6 - 0.1, (Math.random() - 0.5) * 10, Math.random() * 20]);
    this.points = new THREE.Points(
      geometry,
      new THREE.PointsMaterial({ map: glowTexture(), size: 0.09, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
    );
    this.points.frustumCulled = false;
  }

  update(time: number, night: number) {
    const position = this.points.geometry.attributes.position as THREE.BufferAttribute;
    const colour = this.points.geometry.attributes.color as THREE.BufferAttribute;
    const day = [0.55, 0.5, 0.42];
    const dark = [0.75, 1, 0.35];
    this.seeds.forEach(([x, y, z, s], i) => {
      position.setXYZ(
        i,
        x + Math.sin(time * 0.21 + s) * 0.5 + Math.sin(time * 0.53 + s * 2) * 0.18,
        y + Math.sin(time * 0.34 + s * 3) * 0.28,
        z + Math.cos(time * 0.17 + s * 1.7) * 0.5,
      );
      // fireflies blink, dust just drifts
      const blink = 1 - night * (0.5 - 0.5 * Math.sin(time * 1.9 + s * 5));
      colour.setXYZ(i, ...(day.map((d, c) => (d + (dark[c] - d) * night) * blink) as [number, number, number]));
    });
    position.needsUpdate = colour.needsUpdate = true;
    this.points.material.size = 0.065 + night * 0.06;
  }
}
