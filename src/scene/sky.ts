/**
 * The sky and the light it casts. Four photographs (Poly Haven, CC0) cross-fade on a loop:
 * two minutes of day, two of night, with sunset and sunrise in between.
 */
import * as THREE from 'three';

type Name = 'day' | 'sunset' | 'night' | 'dawn';

interface Look {
  sky: string; // hemisphere light from above
  ground: string; // and bounced from below
  fill: number;
  sun: string; // the sun, or the moon at night
  power: number;
  from: [number, number, number];
  rim: string;
  rimPower: number;
  stars: number;
}

const LOOKS: Record<Name, Look> = {
  day: { sky: '#eaf2ff', ground: '#6d5a58', fill: 1.55, sun: '#fff0da', power: 2.2, from: [-4, 9, 5], rim: '#8fb0ff', rimPower: 0.55, stars: 0 },
  sunset: { sky: '#efd9f2', ground: '#76586a', fill: 1.65, sun: '#ffbd8e', power: 1.85, from: [-6, 6, 4], rim: '#a98cff', rimPower: 0.75, stars: 0.15 },
  night: { sky: '#a3b2ee', ground: '#3b3659', fill: 1.6, sun: '#c0d0ff', power: 1.3, from: [3, 9, 4], rim: '#7a86ff', rimPower: 0.8, stars: 1 },
  dawn: { sky: '#ffeae6', ground: '#705a66', fill: 1.6, sun: '#ffd0a8', power: 1.85, from: [-7, 5.5, 4], rim: '#9fa8ff', rimPower: 0.7, stars: 0.1 },
};

export const CYCLE = 240;
/** [seconds into the cycle, sky]: the first half is day, the second night. */
const TIMELINE: [number, Name][] = [
  [0, 'dawn'], [16, 'day'], [102, 'day'], [120, 'sunset'], [138, 'night'], [222, 'night'], [240, 'dawn'],
];

export function skyAt(seconds: number): { a: Name; b: Name; mix: number } {
  const t = ((seconds % CYCLE) + CYCLE) % CYCLE;
  const i = TIMELINE.findIndex(([at]) => at > t) - 1;
  const [from, a] = TIMELINE[i];
  const [to, b] = TIMELINE[i + 1];
  const k = (t - from) / (to - from);
  return { a, b, mix: k * k * (3 - 2 * k) };
}

const vertex = /* glsl */ `
uniform mat4 uInverseProjection;
uniform mat4 uCameraWorld;
varying vec3 vDir;
void main() {
  vec4 p = uInverseProjection * vec4(position.xy, 1.0, 1.0);
  vDir = mat3(uCameraWorld) * (p.xyz / p.w);
  gl_Position = vec4(position.xy, 1.0, 1.0);
}`;

const fragment = /* glsl */ `
uniform sampler2D uA;
uniform sampler2D uB;
uniform float uMix;
uniform float uStars;
uniform float uTime;
varying vec3 vDir;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

void main() {
  vec3 d = normalize(vDir);
  float elevation = degrees(asin(clamp(d.y, -1.0, 1.0)));
  float around = atan(d.z, d.x) / 6.2831853 + 0.5;
  // the camera looks down on a floating island, so the sky is bent up into view
  float raw = 14.0 + (elevation + 60.0) * 0.7;
  float bent = min(raw < 6.0 ? 12.0 - raw : raw, 62.0); // mirrored below the horizon, never smeared
  vec2 uv = vec2(around + uTime * 0.0011, (bent - 3.0) / 63.0);
  vec3 col = mix(texture2D(uA, uv).rgb, texture2D(uB, uv).rgb, uMix);

  vec2 grid = vec2(around * 700.0, elevation * 2.6);
  vec2 cell = floor(grid);
  float h = hash(cell);
  if (h > 0.985) {
    vec2 at = vec2(hash(cell + 7.0), hash(cell + 19.0)) * 0.6 + 0.2;
    float glow = smoothstep(0.22, 0.0, length(fract(grid) - at));
    float twinkle = 0.65 + 0.35 * sin(uTime * (1.0 + h * 3.0) + h * 90.0);
    col += glow * twinkle * uStars * 0.8;
  }
  gl_FragColor = vec4(col, 1.0);
}`;

export class Sky {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private textures = {} as Record<Name, THREE.Texture>;
  private hemi = new THREE.HemisphereLight();
  private sun = new THREE.DirectionalLight();
  private rim = new THREE.DirectionalLight();
  // half the matches open in daylight, half at night
  private offset = Math.random() < 0.5 ? 30 : 150;

  constructor(scene: THREE.Scene) {
    const black = new THREE.DataTexture(new Uint8Array([20, 16, 34, 255]), 1, 1);
    black.needsUpdate = true;
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: fragment,
        uniforms: {
          uInverseProjection: { value: new THREE.Matrix4() },
          uCameraWorld: { value: new THREE.Matrix4() },
          uA: { value: black },
          uB: { value: black },
          uMix: { value: 0 },
          uStars: { value: 0 },
          uTime: { value: 0 },
        },
        depthTest: false,
        depthWrite: false,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1000;

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 30 });
    this.sun.shadow.bias = -0.0006;
    this.rim.position.set(5, 4, -6);
    scene.add(this.mesh, this.hemi, this.sun, this.rim);
  }

  async load() {
    const loader = new THREE.TextureLoader();
    await Promise.all(
      (Object.keys(LOOKS) as Name[]).map(async (name) => {
        const texture = await loader.loadAsync(`sky/${name}.jpg`);
        texture.wrapS = THREE.RepeatWrapping;
        // no mipmaps: they would draw a seam where the panorama wraps
        texture.generateMipmaps = false;
        texture.minFilter = THREE.LinearFilter;
        this.textures[name] = texture;
      }),
    );
  }

  update(time: number, camera: THREE.PerspectiveCamera) {
    const { a, b, mix } = skyAt(time + this.offset);
    const u = this.mesh.material.uniforms;
    u.uInverseProjection.value.copy(camera.projectionMatrixInverse);
    u.uCameraWorld.value.copy(camera.matrixWorld);
    u.uTime.value = time;
    if (this.textures[a]) {
      u.uA.value = this.textures[a];
      u.uB.value = this.textures[b];
    }
    u.uMix.value = mix;

    const from = LOOKS[a];
    const to = LOOKS[b];
    const n = (x: number, y: number) => x + (y - x) * mix;
    const colour = (target: THREE.Color, x: string, y: string) => target.set(x).lerp(scratch.set(y), mix);
    u.uStars.value = n(from.stars, to.stars);
    colour(this.hemi.color, from.sky, to.sky);
    colour(this.hemi.groundColor, from.ground, to.ground);
    this.hemi.intensity = n(from.fill, to.fill);
    colour(this.sun.color, from.sun, to.sun);
    this.sun.intensity = n(from.power, to.power);
    this.sun.position.set(n(from.from[0], to.from[0]), n(from.from[1], to.from[1]), n(from.from[2], to.from[2]));
    colour(this.rim.color, from.rim, to.rim);
    this.rim.intensity = n(from.rimPower, to.rimPower);
  }
}

const scratch = new THREE.Color();
