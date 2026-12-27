/**
 * The scenery models in models/kit.glb (see blender/build_kit.py): each stands on the origin,
 * 1 unit tall. One may have several parts, one for each of its colours.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { dressScenery, type WindKind } from './wind';

export interface Part {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  depth?: THREE.Material; // so the shadow sways along with a swaying model
}

const library = new Map<string, Part[]>();
const sizes = new Map<string, THREE.Vector3>();

export const windOf = (name: string): WindKind | undefined =>
  name.startsWith('tree') ? 'trees' : /^(grass|flower|plant)/.test(name) ? 'grass' : undefined;

export async function loadModels(onProgress: (k: number) => void) {
  const gltf = await new GLTFLoader().loadAsync('models/kit.glb', (e) => onProgress(Math.min(1, e.loaded / __MODEL_BYTES__)));
  gltf.scene.updateMatrixWorld(true);
  for (const node of gltf.scene.children) {
    const parts: Part[] = [];
    const box = new THREE.Box3();
    const wind = windOf(node.name);
    node.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const geometry = (o.geometry as THREE.BufferGeometry).clone().applyMatrix4(o.matrixWorld);
      const mesh = new THREE.Mesh(geometry, o.material);
      dressScenery(mesh, wind);
      geometry.computeBoundingBox();
      box.union(geometry.boundingBox!);
      parts.push({ geometry, material: mesh.material as THREE.Material, depth: mesh.customDepthMaterial });
    });
    library.set(node.name, parts);
    sizes.set(node.name, box.getSize(new THREE.Vector3()));
  }
}

export const modelParts = (name: string) => library.get(name) ?? [];
/** Width, height and depth of a model at its own size (1 tall). */
export const modelSize = (name: string) => sizes.get(name) ?? new THREE.Vector3(1, 1, 1);

export interface Placement {
  name: string;
  x: number;
  y: number;
  z: number;
  height: number;
  turn: number;
}

/** Draw many copies at once: one instanced mesh for each part of each model used. */
export function instanced(places: Placement[]) {
  const group = new THREE.Group();
  const byName = new Map<string, Placement[]>();
  for (const p of places) byName.set(p.name, [...(byName.get(p.name) ?? []), p]);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  for (const [name, list] of byName)
    for (const part of modelParts(name)) {
      const mesh = new THREE.InstancedMesh(part.geometry, part.material, list.length);
      list.forEach((p, i) => {
        q.setFromAxisAngle(up, p.turn);
        mesh.setMatrixAt(i, m.compose(new THREE.Vector3(p.x, p.y, p.z), q, new THREE.Vector3(p.height, p.height, p.height)));
      });
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.customDepthMaterial = part.depth;
      group.add(mesh);
    }
  return group;
}
