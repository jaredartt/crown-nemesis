/** The living air of the diorama: a torch on every banner pole, motes by day, fireflies by night. */
import * as THREE from 'three';

/** The tops of the four banner poles (see build_environment.py). */
const POLES: [number, number, number][] = [
  [-2.95, 1.39, -2.7], [2.95, 1.39, -2.7], [-2.95, 1.39, 2.7], [2.95, 1.39, 2.7],
];

const glowTexture = () => {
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

/** Fire is the flame flipbook from the CC0 VFX bundle, looping; the light it throws flickers with it. */
export class Torches {
  private flames: { sprite: THREE.Sprite; glow: THREE.Sprite; light: THREE.PointLight; map: THREE.Texture; seed: number }[] = [];
  readonly group = new THREE.Group();

  constructor() {
    const base = new THREE.TextureLoader().load('vfx/flame.webp', (t) => {
      // the copies share the picture, so they only need telling once it has arrived
      for (const flame of this.flames) flame.map.needsUpdate = !!t;
    });
    base.colorSpace = THREE.SRGBColorSpace;
    const glow = glowTexture();
    POLES.forEach(([x, y, z], i) => {
      const map = base.clone();
      map.repeat.set(1 / 16, 1 / 4);
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
      sprite.center.set(0.5, 0.12);
      sprite.scale.set(0.34, 0.68, 1);
      sprite.position.set(x, y - 0.02, z);
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: '#ff8a2e', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
      halo.position.set(x, y + 0.2, z);
      const light = new THREE.PointLight('#ff8a30', 0, 8.5, 1.5);
      // out from the pole a little, so the banner below catches it
      light.position.set(x * 0.96, y + 0.35, z * 0.97);
      this.group.add(sprite, halo, light);
      this.flames.push({ sprite, glow: halo, light, map, seed: i * 2.3 });
    });
  }

  /** `night` runs from 0 in daylight to 1 in the dark, when the torches take over. */
  update(time: number, night: number) {
    for (const f of this.flames) {
      const frame = Math.floor(time * 26 + f.seed * 11) % 64;
      f.map.offset.set((frame % 16) / 16, 1 - (Math.floor(frame / 16) + 1) / 4);
      const flicker = 1 + Math.sin(time * 11 + f.seed) * 0.09 + Math.sin(time * 23.7 + f.seed * 3) * 0.06;
      f.light.intensity = (0.4 + night * 9) * flicker;
      f.glow.scale.setScalar((0.55 + night * 1.15) * flicker);
      f.glow.material.opacity = 0.16 + night * 0.4;
    }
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
