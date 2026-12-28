/** The island's trees: low-poly shapes from models/trees.glb (blender/build_trees.py), each 1 unit tall. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/** Empty until they have arrived. */
export const trees: THREE.BufferGeometry[] = [];

export async function loadTrees() {
  const gltf = await new GLTFLoader().loadAsync('models/trees.glb');
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => {
    if (o instanceof THREE.Mesh) trees.push((o.geometry as THREE.BufferGeometry).clone().applyMatrix4(o.matrixWorld));
  });
}
