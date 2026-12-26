/** The path arrow on the board, built as one flat outline so the shaft can never poke out of the head. */
import * as THREE from 'three';

const SHAFT = 0.065; // half width of the line
const HEAD = 0.19; // half width of the tip
const HEAD_LENGTH = 0.3;
const SHORT = 0.14; // how far the tip stops before the middle of the last tile

/** The outline of an arrow along `points` (x, z on the board), which turn only at right angles. */
export function arrowOutline(points: THREE.Vector2[]): THREE.Vector2[] {
  const dirs = points.slice(1).map((p, i) => p.clone().sub(points[i]).normalize());
  const side = (d: THREE.Vector2) => new THREE.Vector2(-d.y, d.x);
  const last = dirs[dirs.length - 1];
  const tip = points[points.length - 1].clone().addScaledVector(last, -SHORT);
  const neck = tip.clone().addScaledVector(last, -HEAD_LENGTH);

  const left: THREE.Vector2[] = [];
  const right: THREE.Vector2[] = [];
  points.slice(0, -1).forEach((p, i) => {
    const before = dirs[i - 1] ?? dirs[i];
    const offset = side(before);
    // at a corner both edges meet: add the second segment's side to the first's
    if (before.dot(dirs[i]) < 0.5) offset.add(side(dirs[i]));
    offset.multiplyScalar(SHAFT);
    left.push(p.clone().add(offset));
    right.push(p.clone().sub(offset));
  });
  const n = side(last);
  left.push(neck.clone().addScaledVector(n, SHAFT), neck.clone().addScaledVector(n, HEAD));
  right.push(neck.clone().addScaledVector(n, -SHAFT), neck.clone().addScaledVector(n, -HEAD));
  return [...left, tip, ...right.reverse()];
}

export function arrowGeometry(points: THREE.Vector2[]) {
  // shapes live in x/y; negate z so that laying the shape flat puts it back where it was
  const shape = new THREE.Shape(arrowOutline(points).map((p) => new THREE.Vector2(p.x, -p.y)));
  return new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2);
}
