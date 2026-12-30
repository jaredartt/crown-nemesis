/**
 * Depth of field as a lens does it: an oval round the board, drawn through the banners, stays razor
 * sharp, and everything outside it goes gradually softer the further out it is. The sky is left as it
 * is: its clouds are the picture.
 *
 * Done the way games do it, after the frame is drawn:
 * 1. a half-size copy in linear light, each pixel noting how soft it should be (the sky notes -1);
 * 2. a golden-angle disc of samples gathers it, and takes a sample only if that sample is soft enough to
 *    reach, so sharp things never smear into the blur, while soft ones spill over the sky behind them;
 * 3. a small tent pass smooths the disc;
 * 4. it is laid back over the frame only where needed, so the board keeps its smooth edges.
 */
import * as THREE from 'three';
import { TILE } from './meshes';

/** Things on this layer are drawn last, sharp and over everything: cards on their way or in a fight. */
export const FRONT_LAYER = 2;

const TAPS = 56;

const vertex = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

/** How soft a spot on screen is, 0 to 1: by how far it lies outside the oval drawn round the board. */
const SOFTNESS = /* glsl */ `
uniform vec4 uOval; // its middle and its two radii, in screen coordinates
uniform float uLens;
float softness(vec2 uv) {
  float away = smoothstep(1.02, 2.1, length((uv - uOval.xy) / uOval.zw));
  float rim = smoothstep(0.42, 0.74, length(uv - 0.5)) * uLens;
  return max(away, rim);
}`;

const prefilter = /* glsl */ `
uniform sampler2D uMap; uniform vec2 uTexel; varying vec2 vUv;
${SOFTNESS}
vec3 take(vec2 at) { return pow(texture2D(uMap, at).rgb, vec3(2.2)); }
void main() {
  vec3 c = take(vUv + uTexel * vec2(-0.5, -0.5)) + take(vUv + uTexel * vec2(0.5, -0.5))
         + take(vUv + uTexel * vec2(-0.5, 0.5)) + take(vUv + uTexel * vec2(0.5, 0.5));
  bool sky = texture2D(uMap, vUv).a < 0.998; // the sky marks itself so (sky.ts)
  gl_FragColor = vec4(c * 0.25, sky ? -1.0 : softness(vUv));
}`;

const gather = /* glsl */ `
uniform sampler2D uMap; uniform vec2 uTexel; uniform float uRadius; varying vec2 vUv;
void main() {
  vec4 centre = texture2D(uMap, vUv);
  bool sky = centre.a < 0.0;
  float soft = max(centre.a, 0.0);
  if (sky) // is something soft near enough to spill over this bit of sky?
    for (int i = 0; i < 16; i++) {
      float a = float(i) * 2.39996323;
      float r = sqrt((float(i) + 1.0) / 16.0) * uRadius;
      soft = max(soft, texture2D(uMap, vUv + vec2(cos(a), sin(a)) * r * uTexel).a);
    }
  float radius = soft * uRadius;
  if (radius < 0.6) { gl_FragColor = vec4(centre.rgb, soft); return; }
  vec3 sum = centre.rgb;
  float total = 1.0;
  float spilt = 0.0;
  for (int i = 1; i < ${TAPS}; i++) {
    float r = sqrt(float(i) / ${TAPS}.0) * radius;
    float a = float(i) * 2.39996323; // the golden angle: an even disc with no rings
    vec4 s = texture2D(uMap, vUv + vec2(cos(a), sin(a)) * r * uTexel);
    float reaches = s.a < 0.0 ? 1.0 : smoothstep(r - 1.5, r + 1.5, s.a * uRadius + 1.0);
    float bright = smoothstep(0.62, 1.0, dot(s.rgb, vec3(0.2126, 0.7152, 0.0722)));
    float w = reaches * (1.0 + bright * bright * 3.0);
    sum += s.rgb * w;
    total += w;
    if (s.a > 0.0) spilt += reaches;
  }
  // over the sky it is only laid on as far as something really spills there
  gl_FragColor = vec4(sum / total, sky ? soft * clamp(spilt / 6.0, 0.0, 1.0) : soft);
}`;

const smoothing = /* glsl */ `
uniform sampler2D uMap; uniform vec2 uTexel; varying vec2 vUv;
void main() {
  vec4 c = texture2D(uMap, vUv + uTexel * vec2(-0.75, -0.75)) + texture2D(uMap, vUv + uTexel * vec2(0.75, -0.75))
         + texture2D(uMap, vUv + uTexel * vec2(-0.75, 0.75)) + texture2D(uMap, vUv + uTexel * vec2(0.75, 0.75));
  gl_FragColor = c * 0.25;
}`;

const composite = /* glsl */ `
uniform sampler2D uMap; uniform sampler2D uSoft; varying vec2 vUv;
void main() {
  vec4 soft = texture2D(uSoft, vUv);
  float k = smoothstep(0.03, 0.3, soft.a);
  if (k <= 0.0) discard; // the board and the open sky keep the frame exactly as it was drawn
  vec3 sharp = pow(texture2D(uMap, vUv).rgb, vec3(2.2));
  vec3 c = mix(sharp, soft.rgb, k);
  gl_FragColor = vec4(pow(c, vec3(1.0 / 2.2)), 1.0);
}`;

export class Focus {
  private frame: THREE.FramebufferTexture | null = null;
  private targets = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }));
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private shared = { uOval: { value: new THREE.Vector4(0.5, 0.5, 0.4, 0.4) }, uLens: { value: 0 } };
  private board = new THREE.Vector2(2.5, 3); // half its size, in the world
  private passes: Record<'prefilter' | 'gather' | 'smoothing' | 'composite', THREE.ShaderMaterial>;
  private width = 1;
  private height = 1;

  constructor() {
    const make = (fragmentShader: string) =>
      new THREE.ShaderMaterial({
        vertexShader: vertex,
        fragmentShader,
        uniforms: { uMap: { value: null }, uSoft: { value: null }, uTexel: { value: new THREE.Vector2() }, uRadius: { value: 0 }, ...this.shared },
        blending: THREE.NoBlending,
        depthTest: false,
        depthWrite: false,
      });
    this.passes = { prefilter: make(prefilter), gather: make(gather), smoothing: make(smoothing), composite: make(composite) };
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.passes.prefilter);
    this.quad.frustumCulled = false;
  }

  /** The board that must stay sharp, in tiles. */
  setBoard(width: number, height: number) {
    this.board.set((width * TILE) / 2, (height * TILE) / 2);
  }

  /** In real pixels, the size of what is on screen. */
  setSize(width: number, height: number) {
    this.width = Math.max(2, Math.floor(width));
    this.height = Math.max(2, Math.floor(height));
    this.frame?.dispose();
    this.frame = new THREE.FramebufferTexture(this.width, this.height);
    this.frame.magFilter = this.frame.minFilter = THREE.LinearFilter;
    for (const t of this.targets) t.setSize(this.width >> 1, this.height >> 1);
  }

  private pass(renderer: THREE.WebGLRenderer, name: keyof Focus['passes'], from: THREE.Texture, to: THREE.WebGLRenderTarget | null, radius: number) {
    const material = this.passes[name];
    material.uniforms.uMap.value = from;
    material.uniforms.uRadius.value = radius;
    this.quad.material = material;
    renderer.setRenderTarget(to);
    renderer.render(this.quad, this.camera);
  }

  /** The oval on screen that takes in the board and the banners at its corners. */
  private oval(camera: THREE.PerspectiveCamera) {
    const low = new THREE.Vector2(Infinity, Infinity);
    const high = new THREE.Vector2(-Infinity, -Infinity);
    const at = new THREE.Vector3();
    for (const x of [-1, 1])
      for (const z of [-1, 1])
        for (const y of [-0.3, 0.6]) {
          at.set(x * (this.board.x + 0.7), y, z * this.board.y).project(camera);
          const uv = new THREE.Vector2(at.x * 0.5 + 0.5, at.y * 0.5 + 0.5);
          low.min(uv);
          high.max(uv);
        }
    // a box's corners stand outside the oval that only touches its sides, so the oval is drawn wider
    this.shared.uOval.value.set((low.x + high.x) / 2, (low.y + high.y) / 2, Math.max(0.05, (high.x - low.x) * 0.64), Math.max(0.05, (high.y - low.y) * 0.64));
  }

  /**
   * Soften what is already on screen. `strength` fades it all the way out; `closeness` is how far the
   * view is zoomed in, 0 to 1.
   */
  render(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, strength: number, closeness: number) {
    if (strength <= 0.01 || !this.frame) return;
    this.oval(camera);
    this.shared.uLens.value = closeness * 0.36;
    // the widest the disc gets, in half-size pixels: a share of the screen, so every screen looks alike
    const radius = (this.height / 2) * 0.016 * strength;

    renderer.setRenderTarget(null);
    renderer.copyFramebufferToTexture(this.frame);
    const [a, b] = this.targets;
    this.passes.prefilter.uniforms.uTexel.value.set(1 / this.width, 1 / this.height);
    for (const name of ['gather', 'smoothing'] as const) this.passes[name].uniforms.uTexel.value.set(1 / a.width, 1 / a.height);

    const auto = renderer.autoClear;
    renderer.autoClear = false;
    this.pass(renderer, 'prefilter', this.frame, a, radius);
    this.pass(renderer, 'gather', a.texture, b, radius);
    this.pass(renderer, 'smoothing', b.texture, a, radius);
    this.passes.composite.uniforms.uSoft.value = a.texture;
    this.pass(renderer, 'composite', this.frame, null, radius);
    renderer.autoClear = auto;
  }

  dispose() {
    this.frame?.dispose();
    for (const t of this.targets) t.dispose();
    for (const m of Object.values(this.passes)) m.dispose();
    this.quad.geometry.dispose();
  }
}
