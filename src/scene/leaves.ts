/** Leaves carried across the island on the breeze: they sway, turn over and settle, then start again. */
import * as THREE from 'three';

const COUNT = 46;
const COLOURS = ['#a8bf7a', '#86a86c', '#d9a85e', '#c9804f', '#e3c171'];

/** A pointed leaf, folded a little along its spine so it catches the light as it turns. */
function leafShape() {
  const outline: [number, number][] = [[0, -1], [0.42, -0.5], [0.5, 0.05], [0.3, 0.6], [0, 1], [-0.3, 0.6], [-0.5, 0.05], [-0.42, -0.5]];
  const positions: number[] = [];
  outline.forEach(([x, z], i) => {
    const [nx, nz] = outline[(i + 1) % outline.length];
    positions.push(0, 0, 0, nx, Math.abs(nx) * 0.5, nz, x, Math.abs(x) * 0.5, z);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export class Leaves {
  readonly mesh: THREE.InstancedMesh;
  private leaves: { x: number; z: number; top: number; fall: number; drift: number; phase: number; size: number }[] = [];
  private half = { x: 5.5, z: 4.9 };
  private dummy = new THREE.Object3D();

  constructor() {
    const material = new THREE.MeshStandardMaterial({ roughness: 0.8, side: THREE.DoubleSide, emissive: '#1c1408' });
    this.mesh = new THREE.InstancedMesh(leafShape(), material, COUNT);
    this.mesh.frustumCulled = false;
    for (let i = 0; i < COUNT; i++) {
      this.leaves.push({
        x: Math.random(),
        z: Math.random() * 2 - 1,
        top: 1.2 + Math.random() * 2.2,
        fall: 0.11 + Math.random() * 0.13,
        drift: 0.22 + Math.random() * 0.3,
        phase: Math.random() * 40,
        size: 0.045 + Math.random() * 0.03,
      });
      this.mesh.setColorAt(i, new THREE.Color(COLOURS[i % COLOURS.length]));
    }
  }

  /** The half-width and half-depth of the island they blow over. */
  cover(x: number, z: number) {
    this.half = { x, z };
  }

  update(time: number) {
    const { x: hw, z: hd } = this.half;
    this.leaves.forEach((leaf, i) => {
      const t = time + leaf.phase;
      // how far through its fall this leaf is, 0 at the top
      const life = leaf.top + 0.3;
      const k = ((t * leaf.fall) % life) / life;
      const span = hw * 2 + 2;
      const across = (((leaf.x * span + time * leaf.drift + Math.sin(t * 0.6) * 0.35) % span) + span) % span;
      this.dummy.position.set(across - span / 2, leaf.top - k * life + Math.sin(t * 1.7) * 0.07, leaf.z * hd + Math.sin(t * 0.45) * 0.55 + Math.cos(t * 1.3) * 0.12);
      this.dummy.rotation.set(Math.sin(t * 1.9) * 1.1, t * 0.7 + Math.sin(t * 0.8), Math.sin(t * 1.4 + 1) * 0.9);
      // grows in and shrinks away, so none pops into or out of sight
      const edge = Math.min(across, span - across);
      this.dummy.scale.setScalar(leaf.size * Math.min(1, k * 8, (1 - k) * 8, edge * 1.5));
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
