/**
 * The sky and the light it casts. Four skies (Poly Haven, CC0) cross-fade on a loop: two minutes of day,
 * two of night, with sunset and sunrise in between. The photographs are what you see; their HDRI
 * versions light the scenery.
 */
import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { cloudNoise } from './clouds';

type Name = 'day' | 'sunset' | 'night' | 'dawn';
const NAMES: Name[] = ['day', 'sunset', 'night', 'dawn'];

interface Look {
  sky: string; // hemisphere light from above
  ground: string; // and bounced from below
  fill: number;
  sun: string; // the sun, or the moon at night
  power: number;
  rim: string;
  rimPower: number;
  stars: number;
  env: number; // how strongly the HDRI sky lights the scenery
  sea: [string, string, string]; // the cloud sea below: the depths, a cloud's lit side, its shaded side
}

const LOOKS: Record<Name, Look> = {
  day: { sky: '#eaf2ff', ground: '#6d5a58', fill: 0.95, sun: '#fff0da', power: 2.7, rim: '#8fb0ff', rimPower: 0.5, stars: 0, env: 0.3, sea: ['#6d8cc2', '#fbfcff', '#aebfe0'] },
  sunset: { sky: '#ffb07a', ground: '#6a3c40', fill: 0.8, sun: '#ff6a14', power: 2.9, rim: '#9a6cff', rimPower: 0.8, stars: 0.12, env: 0.24, sea: ['#6f5d8c', '#ffc69c', '#ad7890'] },
  night: { sky: '#4a58a8', ground: '#0c0b1c', fill: 0.1, sun: '#8fa6ff', power: 0.14, rim: '#4a57e0', rimPower: 0.16, stars: 1, env: 0.015, sea: ['#10122c', '#2c3259', '#1b1f40'] },
  dawn: { sky: '#ffc49c', ground: '#66404a', fill: 0.8, sun: '#ff8a30', power: 2.8, rim: '#938fff', rimPower: 0.7, stars: 0.1, env: 0.28, sea: ['#7d74a2', '#ffd1ad', '#b389a2'] },
};

export const CYCLE = 240;
/** Where full day begins: the menu and every match start here. */
const MORNING = 28;
/** [seconds into the cycle, sky]: the first half is day, the second night. */
const TIMELINE: [number, Name][] = [
  [0, 'dawn'], [28, 'day'], [88, 'day'], [116, 'sunset'], [148, 'night'], [212, 'night'], [240, 'dawn'],
];

export function skyAt(seconds: number): { a: Name; b: Name; mix: number } {
  const t = ((seconds % CYCLE) + CYCLE) % CYCLE;
  const i = TIMELINE.findIndex(([at]) => at > t) - 1;
  const [from, a] = TIMELINE[i];
  const [to, b] = TIMELINE[i + 1];
  const k = (t - from) / (to - from);
  return { a, b, mix: k * k * (3 - 2 * k) };
}

/** When the sun rises and sets; the moon has the rest of the cycle. */
const SUNRISE = -12;
const SUNSET = 130;

/**
 * Where the sun or moon stands: a half circle from one side of the island to the other, so shadows
 * swing round and stretch as it sinks. `up` falls to 0 at the horizon, where one hands over to the other.
 */
export function orbit(seconds: number) {
  const t = ((((seconds - SUNRISE) % CYCLE) + CYCLE) % CYCLE) + SUNRISE;
  const day = t < SUNSET;
  const k = day ? (t - SUNRISE) / (SUNSET - SUNRISE) : (t - SUNSET) / (CYCLE + SUNRISE - SUNSET);
  const height = Math.sin(Math.PI * k);
  const edge = Math.min(1, Math.min(k, 1 - k) / 0.09);
  return { x: Math.cos(Math.PI * k) * 10, y: 2.6 + height * 8.5, z: 3.5 + height * 2, up: edge * edge * (3 - 2 * edge) };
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
uniform sampler2D uNoise;
uniform vec3 uDeep;
uniform vec3 uCloud;
uniform vec3 uShade;
uniform vec2 uSunAcross;
varying vec3 vDir;

/** How thick the cloud sea is at a spot: broad drifts, heaped up into round billows. */
float heap(vec2 p) {
  float broad = texture2D(uNoise, p * 0.37).r;
  vec2 fine = texture2D(uNoise, p).rg;
  float curl = texture2D(uNoise, p * 3.1 + 0.57).g; // the small bumps that keep an edge crisp close up
  return broad * 0.62 + fine.g * 0.34 + (fine.r - 0.5) * 0.34 + (curl - 0.5) * 0.14;
}

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

void main() {
  vec3 d = normalize(vDir);
  float elevation = degrees(asin(clamp(d.y, -1.0, 1.0)));
  float around = atan(d.z, d.x) / 6.2831853 + 0.5;
  // the camera looks down on a floating island, so the sky is bent up into view
  float raw = 14.0 + (elevation + 60.0) * 0.7;
  float bent = min(raw < 6.0 ? 12.0 - raw : raw, 62.0); // mirrored below the horizon
  vec2 uv = vec2(around + uTime * 0.0011, (bent - 3.0) / 63.0);
  vec3 col = mix(texture2D(uA, uv).rgb, texture2D(uB, uv).rgb, uMix);
  // Looking down, past the island: a sea of cloud far below, seen from above. It is flat, so it shrinks
  // into the distance like a floor, and hazes into the sky before it gets there.
  float under = smoothstep(12.0, 42.0, -elevation);
  vec2 below = d.xz / max(-d.y, 0.3);
  float cover = 0.0;
  if (under > 0.0) {
    vec2 p = below * 1.55 + vec2(uTime * 0.005, uTime * 0.0018);
    p += (texture2D(uNoise, p * 0.55 + 0.31).rg - 0.5) * 0.16; // so no billow is a plain circle
    float thick = heap(p);
    cover = smoothstep(0.5, 0.63, thick);
    float lit = clamp((thick - heap(p + uSunAcross * 0.022)) * 7.0, -1.0, 1.0);
    vec3 cloud = mix(uShade, uCloud, clamp(0.5 + lit * 0.5 + (thick - 0.6) * 1.4, 0.0, 1.0));
    vec3 sea = mix(uDeep, cloud, cover * 0.94);
    float far = 1.0 - smoothstep(30.0, 75.0, -elevation);
    sea = mix(sea, mix(uDeep, uCloud, 0.35), far * 0.3);
    col = mix(col, sea, under);
  }

  vec2 grid = under > 0.5 ? below * 150.0 : vec2(around * 700.0, elevation * 2.6); // stars must not smear either
  vec2 cell = floor(grid);
  float h = hash(cell);
  if (h > 0.985) {
    vec2 at = vec2(hash(cell + 7.0), hash(cell + 19.0)) * 0.6 + 0.2;
    float glow = smoothstep(0.22, 0.0, length(fract(grid) - at));
    float twinkle = 0.65 + 0.35 * sin(uTime * (1.0 + h * 3.0) + h * 90.0);
    col += glow * twinkle * uStars * 0.8 * (1.0 - cover * under);
  }
  gl_FragColor = vec4(col, 254.0 / 255.0); // tells the depth of field that this is sky (focus.ts)
}`;

const envFragment = /* glsl */ `
uniform sampler2D uA;
uniform sampler2D uB;
uniform float uMix;
varying vec3 vDir;
vec2 around(vec3 d) { return vec2(atan(d.z, d.x) / 6.2831853 + 0.5, asin(clamp(d.y, -1.0, 1.0)) / 3.14159265 + 0.5); }
void main() {
  vec2 uv = around(normalize(vDir));
  // the sun disc is clipped: the directional light already plays the sun
  gl_FragColor = vec4(min(mix(texture2D(uA, uv).rgb, texture2D(uB, uv).rgb, uMix), vec3(4.0)), 1.0);
}`;

export class Sky {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private textures = {} as Record<Name, THREE.Texture>;
  private hemi = new THREE.HemisphereLight();
  private sun = new THREE.DirectionalLight();
  private rim = new THREE.DirectionalLight();
  private offset = MORNING; // seconds into the cycle when the clock read 0
  /** The training battle's: the day does not move on. */
  still = false;
  private hdr = {} as Record<Name, THREE.DataTexture>;
  private envScene = new THREE.Scene();
  private envMaterial: THREE.ShaderMaterial;
  private pmrem: THREE.PMREMGenerator;
  private env: THREE.WebGLRenderTarget | null = null;
  private envAt = { key: '', mix: 0, time: 0 };
  private fancy = true;
  private spread = 1; // how much wider than usual the island is
  /** 0 in daylight, 1 in the dead of night: the white of the scenery follows it. */
  night = 0;
  /** How much of the light is that of a sunrise or a sunset, 0 to 1. */
  dusk = 0;
  /** The direction and colour of the sun or moon, for materials that light themselves. */
  readonly sunDirection = new THREE.Vector3(0, 1, 0);
  readonly sunColour = new THREE.Color();

  constructor(private scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envMaterial = new THREE.ShaderMaterial({
      vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: envFragment,
      uniforms: { uA: { value: null }, uB: { value: null }, uMix: { value: 0 } },
      side: THREE.BackSide,
    });
    this.envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), this.envMaterial));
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
          uNoise: { value: cloudNoise() },
          uDeep: { value: new THREE.Color() },
          uCloud: { value: new THREE.Color() },
          uShade: { value: new THREE.Color() },
          uSunAcross: { value: new THREE.Vector2(1, 0) },
        },
        depthTest: false,
        depthWrite: false,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1000;

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 36 });
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.015;
    this.sun.shadow.radius = 2;
    this.rim.position.set(5, 4, -6);
    scene.add(this.mesh, this.hemi, this.sun, this.rim);
  }

  /** Turn the day back to its beginning, `time` being now. */
  restart(time: number) {
    this.offset = MORNING - time;
  }

  /** Make the shadows cover an island this far across from its middle. */
  setReach(reach: number) {
    this.spread = Math.max(1, reach / 8);
    // no wider than the island, so the shadow map's detail goes where it is seen
    const r = reach + 0.8;
    Object.assign(this.sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, far: 36 * this.spread });
    this.sun.shadow.camera.updateProjectionMatrix();
  }

  setFancy(on: boolean) {
    this.fancy = on;
    this.sun.shadow.radius = on ? 2 : 1;
    this.envAt.key = '';
    if (!on) this.scene.environment = null;
  }

  async load(onProgress: (k: number) => void = () => {}) {
    let done = 0;
    const step = () => onProgress(++done / (NAMES.length + Object.keys(LOOKS).length));
    const hdrLoader = new RGBELoader();
    const lighting = Promise.all(
      NAMES.map(async (name) => {
        const texture = await hdrLoader.loadAsync(`sky/${name}.hdr`);
        texture.wrapS = THREE.RepeatWrapping;
        this.hdr[name] = texture;
        step();
      }),
    );
    const loader = new THREE.TextureLoader();
    // computers get the sky at twice the detail; a phone's memory keeps the lighter one
    const fine = window.matchMedia('(pointer: fine)').matches && window.innerWidth >= 900;
    await Promise.all(
      (Object.keys(LOOKS) as Name[]).map(async (name) => {
        const texture = await loader.loadAsync(`sky/${name}${fine ? '-8k' : ''}.jpg`);
        texture.wrapS = THREE.RepeatWrapping;
        // no mipmaps: they would draw a seam where the panorama wraps
        texture.generateMipmaps = false;
        texture.minFilter = THREE.LinearFilter;
        this.textures[name] = texture;
        step();
      }),
    );
    await lighting;
  }

  /** Filter the blended sky into reflections and ambient light. Only when it has visibly changed. */
  private light(a: Name, b: Name, mix: number, time: number) {
    const key = a + b;
    if (!this.fancy || !this.hdr[a] || !this.hdr[b]) return;
    if (key === this.envAt.key && (Math.abs(mix - this.envAt.mix) < 0.07 || time - this.envAt.time < 1.5)) return;
    const u = this.envMaterial.uniforms;
    u.uA.value = this.hdr[a];
    u.uB.value = this.hdr[b];
    u.uMix.value = mix;
    const next = this.pmrem.fromScene(this.envScene);
    this.scene.environment = next.texture;
    this.env?.dispose();
    this.env = next;
    this.envAt = { key, mix, time };
  }

  update(time: number, camera: THREE.PerspectiveCamera) {
    const now = this.still ? MORNING : time + this.offset;
    const { a, b, mix } = skyAt(now);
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
    const arc = orbit(now);
    const env = this.fancy && this.env ? n(from.env, to.env) : 0;
    u.uStars.value = this.night = n(from.stars, to.stars);
    const low = (name: Name) => (name === 'sunset' || name === 'dawn' ? 1 : 0);
    this.dusk = n(low(a), low(b));
    colour(this.hemi.color, from.sky, to.sky);
    colour(this.hemi.groundColor, from.ground, to.ground);
    // the sky's own light takes over part of the flat fill; a low sun leaves a little more of it
    this.hemi.intensity = n(from.fill, to.fill) * (env ? 0.72 : 1) + (1 - arc.up) * 0.2;
    this.scene.environmentIntensity = env;
    colour(this.sun.color, from.sun, to.sun);
    this.sun.intensity = n(from.power, to.power) * arc.up;
    this.sun.position.set(arc.x, arc.y, arc.z).multiplyScalar(this.spread);
    this.sunDirection.copy(this.sun.position).normalize();
    this.sunColour.copy(this.sun.color).multiplyScalar(this.sun.intensity);
    colour(this.rim.color, from.rim, to.rim);
    this.rim.intensity = n(from.rimPower, to.rimPower);
    // the sea's colours go to the screen as written, like the photographs (no colour space turned over)
    [u.uDeep, u.uCloud, u.uShade].forEach((shade, i) => {
      const written = THREE.LinearSRGBColorSpace;
      (shade.value as THREE.Color).setStyle(from.sea[i], written).lerp(scratch.setStyle(to.sea[i], written), mix);
    });
    u.uSunAcross.value.set(arc.x, arc.z).normalize();
    this.light(a, b, mix, time);
  }
}

const scratch = new THREE.Color();
