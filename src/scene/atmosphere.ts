/** The living light of the diorama: each torch on a banner pole throws a warm, wavering glow. */
import * as THREE from 'three';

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

/**
 * The flames are effects (see vfx.ts); their warmth reaches the ground only through these real
 * lights, which waver in strength and place.
 */
export class Torches {
  private flames: { light: THREE.PointLight; home: THREE.Vector3; seed: number }[] = [];
  readonly group = new THREE.Group();

  constructor() {
    for (let i = 0; i < 4; i++) {
      const light = new THREE.PointLight('#ffa552', 0, 7, 2);
      this.group.add(light);
      this.flames.push({ light, home: new THREE.Vector3(), seed: i * 2.3 + 0.7 });
    }
  }

  /** Light each pole. */
  place(poles: THREE.Vector3[]) {
    this.flames.forEach((f, i) => f.home.copy(poles[i]));
  }

  /** `night` runs from 0 in daylight to 1 in the dark, when the torches take over. */
  update(time: number, night: number) {
    for (const f of this.flames) {
      // slow breathing, a quicker waver and a fine crackle
      const flicker = 1 + jitter(time * 2.1, f.seed) * 0.1 + jitter(time * 7.3, f.seed + 1) * 0.09 + jitter(time * 17, f.seed + 2) * 0.05;
      f.light.intensity = (0.5 + night * 4.8) * flicker;
      // the light stands a little in from the pole so the banner catches it, and dances with the flame
      f.light.position.set(f.home.x * 0.95 + jitter(time * 5, f.seed + 3) * 0.035, f.home.y + 0.32 + jitter(time * 6, f.seed + 4) * 0.04, f.home.z * 0.97 + jitter(time * 4, f.seed + 5) * 0.035);
    }
  }
}
