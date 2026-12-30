/**
 * Depth of field around the play area: the board stays razor sharp and everything else goes softer the
 * further it lies from it, with a round blur like a lens. Zoom in and the edges of the frame let go too.
 *
 * Done the way games do it, after the frame is drawn:
 * 1. a half-size copy in linear light, each pixel noting how soft it should be;
 * 2. a golden-angle disc of samples gathers it, and takes a sample only if that sample is soft enough to
 *    reach, so sharp things never smear into the blur; bright points weigh more and open into discs;
 * 3. a small tent pass smooths the disc;
 * 4. it is laid back over the frame only where needed, so the board keeps its smooth edges.
 */
import * as THREE from 'three';
import { TILE } from './meshes';

/** Things on this layer are drawn last, sharp and over everything: cards on their way or in a fight. */
export const FRONT_LAYER = 2;

const TAPS = 56;

const vertex = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

/** How soft a spot on screen is, 0 to 1: by how far from the board the eye's ray meets the ground. */
const SOFTNESS = /* glsl */ `
uniform mat4 uInverse;
uniform vec3 uEye;
uniform vec2 uBoard;
uniform float uLens;
float softness(vec2 uv, float solid) {
  vec4 far = uInverse * vec4(uv * 2.0 - 1.0, 1.0, 1.0);
  vec3 ray = normalize(far.xyz / far.w - uEye);
  float away = 1.0; // open sky
  if (ray.y < -0.02) {
    vec2 at = uEye.xz + ray.xz * ((0.05 - uEye.y) / ray.y);
    // measured in board widths, so it sits the same on every board and screen
    away = smoothstep(0.3 * uBoard.x, 1.7 * uBoard.x, length(max(abs(at) - uBoard, 0.0)));
  }
  float rim = smoothstep(0.42, 0.74, length(uv - 0.5)) * uLens;
  // the sky marks itself in the alpha, and is left nearly sharp: its clouds are the picture
  return max(away, rim) * (solid < 0.998 ? 0.12 : 1.0);
}`;

const prefilter = /* glsl */ `
uniform sampler2D uMap; uniform vec2 uTexel; varying vec2 vUv;
${SOFTNESS}
vec3 take(vec2 at) { return pow(texture2D(uMap, at).rgb, vec3(2.2)); }
void main() {
  vec3 c = take(vUv + uTexel * vec2(-0.5, -0.5)) + take(vUv + uTexel * vec2(0.5, -0.5))
         + take(vUv + uTexel * vec2(-0.5, 0.5)) + take(vUv + uTexel * vec2(0.5, 0.5));
  gl_FragColor = vec4(c * 0.25, softness(vUv, texture2D(uMap, vUv).a));
}`;

const gather = /* glsl */ `
uniform sampler2D uMap; uniform vec2 uTexel; uniform float uRadius; varying vec2 vUv;
void main() {
  vec4 centre = texture2D(uMap, vUv);
  float radius = centre.a * uRadius;
  if (radius < 0.6) { gl_FragColor = centre; return; }
  vec3 sum = centre.rgb;
  float total = 1.0;
  for (int i = 1; i < ${TAPS}; i++) {
    float r = sqrt(float(i) / ${TAPS}.0) * radius;
    float a = float(i) * 2.39996323; // the golden angle: an even disc with no rings
    vec4 s = texture2D(uMap, vUv + vec2(cos(a), sin(a)) * r * uTexel);
    float reaches = smoothstep(r - 1.5, r + 1.5, s.a * uRadius + 1.0);
    float bright = smoothstep(0.62, 1.0, dot(s.rgb, vec3(0.2126, 0.7152, 0.0722)));
    float w = reaches * (1.0 + bright * bright * 3.0);
    sum += s.rgb * w;
    total += w;
  }
  gl_FragColor = vec4(sum / total, centre.a);
}`;

const smoothing = /* glsl */ `
uniform sampler2D uMap; uniform vec2 uTexel; varying vec2 vUv;
void main() {
  vec4 c = texture2D(uMap, vUv + uTexel * vec2(-0.75, -0.75)) + texture2D(uMap, vUv + uTexel * vec2(0.75, -0.75))
         + texture2D(uMap, vUv + uTexel * vec2(-0.75, 0.75)) + texture2D(uMap, vUv + uTexel * vec2(0.75, 0.75));
  gl_FragColor = c * 0.25;
}`;

const composite = /* glsl */ `
uniform sampler2D uMap; uniform sampler2D uSoft; uniform float uRadius; varying vec2 vUv;
${SOFTNESS}
void main() {
  float k = smoothstep(0.08, 0.5, softness(vUv, texture2D(uMap, vUv).a));
  if (k <= 0.0) discard; // the board keeps the frame exactly as it was drawn
  vec3 sharp = pow(texture2D(uMap, vUv).rgb, vec3(2.2));
  vec3 c = mix(sharp, texture2D(uSoft, vUv).rgb, k);
  gl_FragColor = vec4(pow(c, vec3(1.0 / 2.2)), 1.0);
}`;

export class Focus {
  private frame: THREE.FramebufferTexture | null = null;
  private targets = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }));
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private shared = { uInverse: { value: new THREE.Matrix4() }, uEye: { value: new THREE.Vector3() }, uBoard: { value: new THREE.Vector2(2.5, 3) }, uLens: { value: 0 } };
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
    this.shared.uBoard.value.set((width * TILE) / 2 + 0.22, (height * TILE) / 2 + 0.22);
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

  /**
   * Soften what is already on screen. `strength` fades it all the way out; `closeness` is how far the
   * view is zoomed in, 0 to 1.
   */
  render(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, strength: number, closeness: number) {
    if (strength <= 0.01 || !this.frame) return;
    this.shared.uInverse.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    this.shared.uEye.value.setFromMatrixPosition(camera.matrixWorld);
    this.shared.uLens.value = closeness * 0.36;
    // the widest the disc gets, in half-size pixels: a share of the screen, so every screen looks alike
    const radius = (this.height / 2) * 0.014 * strength;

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
