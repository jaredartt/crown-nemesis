/** A few small flocks that cross the sky above the island. */
import * as THREE from 'three';

interface Flight {
  count: number;
  z: number;
  height: number;
  direction: 1 | -1;
  speed: number;
  start: number; // where along its crossing the flock begins
}

const FLIGHTS: Flight[] = [
  { count: 4, z: -4.1, height: 1.5, direction: 1, speed: 1.15, start: 9 },
  { count: 3, z: -2.6, height: 2.7, direction: -1, speed: 0.9, start: 2 },
  { count: 2, z: -5.6, height: 2.1, direction: 1, speed: 1.0, start: 21 },
];
const SPAN = 13; // birds wrap around this far to either side, well off screen

function triangle(points: number[]) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geo.computeVertexNormals();
  return geo;
}

export class Birds {
  group = new THREE.Group();
  private birds: { flight: Flight; place: number; body: THREE.Group; left: THREE.Mesh; right: THREE.Mesh }[] = [];

  constructor() {
    const material = new THREE.MeshStandardMaterial({ color: '#fbf9ff', roughness: 0.8, side: THREE.DoubleSide, flatShading: true });
    const trunk = new THREE.OctahedronGeometry(1).scale(0.035, 0.035, 0.13); // flies towards +z
    const leftWing = triangle([0, 0, 0.06, 0, 0, -0.04, 0.27, 0, -0.04]);
    const rightWing = triangle([0, 0, 0.06, -0.27, 0, -0.04, 0, 0, -0.04]);
    for (const flight of FLIGHTS)
      for (let place = 0; place < flight.count; place++) {
        const body = new THREE.Group();
        const left = new THREE.Mesh(leftWing, material);
        const right = new THREE.Mesh(rightWing, material);
        body.add(new THREE.Mesh(trunk, material), left, right);
        body.traverse((o) => (o.castShadow = true));
        this.group.add(body);
        this.birds.push({ flight, place, body, left, right });
      }
  }

  update(time: number) {
    this.birds.forEach(({ flight, place, body, left, right }, i) => {
      // a loose V: each bird trails the one ahead, alternating sides
      const rank = Math.ceil(place / 2);
      const along = ((time * flight.speed + flight.start) % (SPAN * 2)) - SPAN - rank * 0.42;
      const x = along * flight.direction;
      const z = flight.z + Math.sin(x * 0.25) * 0.8 + (place % 2 ? rank : -rank) * 0.32;
      body.position.set(x, flight.height + Math.sin(time * 1.1 + i * 2.1) * 0.12, z);
      body.rotation.y = Math.atan2(flight.direction, flight.direction * 0.2 * Math.cos(x * 0.25));
      // flap for a while, then glide
      const effort = THREE.MathUtils.smoothstep(Math.sin(time * 0.7 + i * 1.3), -0.5, 0.3);
      const flap = Math.sin(time * 9 + i * 0.9) * 0.65 * effort + 0.12;
      left.rotation.z = flap;
      right.rotation.z = -flap;
    });
  }
}
