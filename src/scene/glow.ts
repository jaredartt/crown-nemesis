/**
 * Bloom, for the things that give off light and nothing else: fire, embers, gems and crystals sit on
 * their own layer, which is drawn small, blurred down and up again, and added over the picture. White
 * stone and card art never glow, and the colours of the frame underneath are left alone. Everything
 * solid in the scene first leaves its depth behind, so that a light shows only where it can be seen:
 * a banner in front of the board's edge hides it, as it should.
 */
import * as THREE from 'three';

export const GLOW_LAYER = 1;

/** Give a solid object a glow: a plain copy of it that only the glow pass sees. */
export function glowing(object: THREE.Mesh, colour: string, strength = 1) {
  const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(colour).multiplyScalar(strength), toneMapped: false });
  const copy = new THREE.Mesh(object.geometry, material);
  copy.layers.set(GLOW_LAYER);
  object.add(copy);
  return object;
}

/** Let a solid object hide the glows behind it. */
export function shading(object: THREE.Mesh) {
  const copy = new THREE.Mesh(object.geometry, new THREE.MeshBasicMaterial({ color: '#000000' }));
  copy.layers.set(GLOW_LAYER);
  object.add(copy);
  return object;
}

const vertex = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

// the two halves of the dual Kawase blur
const down = /* glsl */ `
uniform sampler2D uMap; uniform vec2 uStep; varying vec2 vUv;
void main() {
  vec3 c = texture2D(uMap, vUv).rgb * 4.0;
  c += texture2D(uMap, vUv + vec2(uStep.x, uStep.y)).rgb + texture2D(uMap, vUv - vec2(uStep.x, uStep.y)).rgb;
  c += texture2D(uMap, vUv + vec2(uStep.x, -uStep.y)).rgb + texture2D(uMap, vUv - vec2(uStep.x, -uStep.y)).rgb;
  gl_FragColor = vec4(c / 8.0, 1.0);
}`;

const up = /* glsl */ `
uniform sampler2D uMap; uniform vec2 uStep; uniform float uStrength; varying vec2 vUv;
void main() {
  vec3 c = texture2D(uMap, vUv + vec2(uStep.x * 2.0, 0.0)).rgb + texture2D(uMap, vUv - vec2(uStep.x * 2.0, 0.0)).rgb;
  c += texture2D(uMap, vUv + vec2(0.0, uStep.y * 2.0)).rgb + texture2D(uMap, vUv - vec2(0.0, uStep.y * 2.0)).rgb;
  c += (texture2D(uMap, vUv + uStep).rgb + texture2D(uMap, vUv - uStep).rgb
      + texture2D(uMap, vUv + vec2(uStep.x, -uStep.y)).rgb + texture2D(uMap, vUv - vec2(uStep.x, -uStep.y)).rgb) * 2.0;
  gl_FragColor = vec4(c / 12.0 * uStrength, 1.0);
}`;

const LEVELS = 5;

export class Glow {
  /** Draws nothing but depth. Sway in the wind is left out: the glow is far too soft to show it. */
  private solid = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
  private set: THREE.Object3D[] = []; // what is put aside while the depth is laid down
  private targets = Array.from({ length: LEVELS }, (_, i) => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: i === 0 }));
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private down: THREE.ShaderMaterial;
  private up: THREE.ShaderMaterial;

  constructor() {
    const make = (fragmentShader: string, blending: THREE.Blending) =>
      new THREE.ShaderMaterial({
        vertexShader: vertex,
        fragmentShader,
        uniforms: { uMap: { value: null }, uStep: { value: new THREE.Vector2() }, uStrength: { value: 1 } },
        blending,
        depthTest: false,
        depthWrite: false,
        transparent: blending !== THREE.NoBlending,
      });
    this.down = make(down, THREE.NoBlending);
    this.up = make(up, THREE.AdditiveBlending);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.down);
    this.quad.frustumCulled = false;
  }

  setSize(width: number, height: number) {
    this.targets.forEach((t, i) => t.setSize(Math.max(1, width >> (i + 1)), Math.max(1, height >> (i + 1))));
  }

  private pass(renderer: THREE.WebGLRenderer, material: THREE.ShaderMaterial, from: THREE.WebGLRenderTarget, to: THREE.WebGLRenderTarget | null, strength = 1) {
    material.uniforms.uMap.value = from.texture;
    material.uniforms.uStep.value.set(0.5 / from.width, 0.5 / from.height);
    material.uniforms.uStrength.value = strength;
    this.quad.material = material;
    renderer.setRenderTarget(to);
    renderer.render(this.quad, this.camera);
  }

  /** Call after the frame has been drawn to the screen. */
  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, strength: number) {
    if (strength <= 0) return;
    const [first] = this.targets;
    const mask = camera.layers.mask;
    const auto = renderer.autoClear;
    const shadows = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false; // the frame before this has just drawn them
    renderer.setRenderTarget(first);
    renderer.clear();
    renderer.autoClear = false;

    // the depth of everything solid: the sky, water, sprites and coloured squares let light through
    scene.traverseVisible((o) => {
      const m = o instanceof THREE.Mesh ? (o.material as THREE.Material) : null;
      const see = o instanceof THREE.Sprite || o instanceof THREE.Points || o instanceof THREE.Line || (!!m && (m.transparent || !m.depthWrite));
      if (see) this.set.push(o);
    });
    for (const o of this.set) o.visible = false;
    camera.layers.set(0);
    scene.overrideMaterial = this.solid;
    renderer.render(scene, camera);
    scene.overrideMaterial = null;
    for (const o of this.set) o.visible = true;
    this.set.length = 0;

    camera.layers.set(GLOW_LAYER);
    renderer.render(scene, camera);
    camera.layers.mask = mask;
    renderer.shadowMap.autoUpdate = shadows;
    for (let i = 1; i < LEVELS; i++) this.pass(renderer, this.down, this.targets[i - 1], this.targets[i]);
    for (let i = LEVELS - 1; i > 0; i--) this.pass(renderer, this.up, this.targets[i], this.targets[i - 1]);
    this.pass(renderer, this.up, first, null, strength);
    renderer.autoClear = auto;
  }

  dispose() {
    for (const t of this.targets) t.dispose();
    this.solid.dispose();
    this.down.dispose();
    this.up.dispose();
    this.quad.geometry.dispose();
  }
}
