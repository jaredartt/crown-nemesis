/** A damped camera: it always glides toward its goal, so every move eases out. */
import * as THREE from 'three';
import { TILE } from './meshes';

export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export class CameraRig {
  camera = new THREE.PerspectiveCamera(34, 1, 0.1, 120);
  mode: 'menu' | 'battle' = 'menu';
  insets: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
  pointer = new THREE.Vector2();
  focus: THREE.Vector3 | null = null;
  frozen = false;
  private width = 1;
  private height = 1;
  private home = new THREE.Vector3(0, 9, 7);
  private homeTarget = new THREE.Vector3(0, 0, 0.3);
  private position = new THREE.Vector3(0, 16, 16);
  private target = new THREE.Vector3(0, 0, 0);
  private shakeAmount = 0;
  private time = 0;

  resize(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.fit();
  }

  setInsets(insets: Insets) {
    this.insets = insets;
    this.fit();
  }

  /** Start far away so the camera swoops in. */
  intro() {
    this.position.set(-7, 14, 13);
    this.target.set(0, 0, -1);
  }

  /** Find the closest viewpoint that keeps the whole board inside the area the HUD leaves free. */
  private fit() {
    const { width: W, height: H, insets, camera } = this;
    const portrait = W / H < 0.85;
    const pitch = THREE.MathUtils.degToRad(portrait ? 62 : 52);
    camera.aspect = W / H;
    const cx = insets.left + (W - insets.left - insets.right) / 2;
    const cy = insets.top + (H - insets.top - insets.bottom) / 2;
    camera.setViewOffset(W, H, W / 2 - cx, H / 2 - cy, W, H);
    camera.updateProjectionMatrix();

    const hw = 2 * TILE + 0.12;
    const hd = 2.5 * TILE + 0.08;
    const points = [-hw, hw].flatMap((x) => [new THREE.Vector3(x, 0, -hd), new THREE.Vector3(x, 0, hd), new THREE.Vector3(x, 0.45, -hd)]);
    const probe = new THREE.Vector3();
    const fits = (d: number, tz: number) => {
      camera.position.set(0, Math.sin(pitch) * d, tz + Math.cos(pitch) * d);
      camera.lookAt(0, 0, tz);
      camera.updateMatrixWorld();
      return points.every((p) => {
        probe.copy(p).project(camera);
        const px = ((probe.x + 1) / 2) * W;
        const py = ((1 - probe.y) / 2) * H;
        return px >= insets.left && px <= W - insets.right && py >= insets.top && py <= H - insets.bottom;
      });
    };
    let best = { d: 60, tz: 0 };
    for (let tz = -0.6; tz <= 1.2; tz += 0.1) {
      let lo = 4;
      let hi = 60;
      for (let i = 0; i < 18; i++) {
        const mid = (lo + hi) / 2;
        if (fits(mid, tz)) hi = mid;
        else lo = mid;
      }
      if (hi < best.d) best = { d: hi, tz };
    }
    this.homeTarget.set(0, 0, best.tz);
    this.home.set(0, Math.sin(pitch) * best.d, best.tz + Math.cos(pitch) * best.d);
  }

  shake(amount: number) {
    this.shakeAmount = Math.max(this.shakeAmount, amount);
  }

  update(dt: number) {
    this.time += dt;
    const goal = this.home.clone();
    const target = this.homeTarget.clone();
    if (this.mode === 'menu') {
      const a = Math.sin(this.time * 0.07) * 0.6;
      const r = Math.max(14, this.home.length() * 1.4);
      goal.set(Math.sin(a) * r * 0.75, r * 0.55, Math.cos(a) * r * 0.75);
      target.set(0, 0.2, 0);
    } else {
      if (this.focus) {
        const shift = new THREE.Vector3(this.focus.x, 0, this.focus.z).sub(target).multiplyScalar(0.14);
        target.add(shift);
        goal.add(shift);
        goal.lerp(target, 0.035);
      }
      goal.x += this.pointer.x * 0.28 + Math.sin(this.time * 0.31) * 0.05;
      goal.y += this.pointer.y * 0.16 + Math.sin(this.time * 0.23) * 0.04;
    }
    const k = 1 - Math.exp(-dt * 3.2);
    if (!this.frozen) {
      this.position.lerp(goal, k);
      this.target.lerp(target, k);
    }
    this.camera.position.copy(this.position);
    this.camera.lookAt(this.target);
    if (this.shakeAmount > 0.001) {
      this.camera.position.x += (Math.random() - 0.5) * this.shakeAmount;
      this.camera.position.y += (Math.random() - 0.5) * this.shakeAmount;
      this.shakeAmount *= Math.exp(-dt * 9);
    }
    this.camera.updateMatrixWorld();
  }
}
