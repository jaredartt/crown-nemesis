/** One finished frame of the world, laid down again as it was: far cheaper than drawing the world. */
import * as THREE from 'three';

export class Backdrop {
  private frame: THREE.FramebufferTexture | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: 'uniform sampler2D uMap; varying vec2 vUv; void main() { gl_FragColor = texture2D(uMap, vUv); }',
      uniforms: { uMap: { value: null } },
      blending: THREE.NoBlending,
      depthTest: false,
      depthWrite: false,
    }),
  );
  private width = 2;
  private height = 2;

  constructor() {
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  /** In real pixels, the size of what is on screen. */
  setSize(width: number, height: number) {
    this.width = Math.max(2, Math.floor(width));
    this.height = Math.max(2, Math.floor(height));
    this.frame?.dispose();
    this.frame = null;
  }

  keep(renderer: THREE.WebGLRenderer) {
    this.frame ??= new THREE.FramebufferTexture(this.width, this.height);
    renderer.setRenderTarget(null);
    renderer.copyFramebufferToTexture(this.frame);
  }

  show(renderer: THREE.WebGLRenderer) {
    this.quad.material.uniforms.uMap.value = this.frame;
    renderer.setRenderTarget(null);
    renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.frame?.dispose();
    this.quad.geometry.dispose();
    this.quad.material.dispose();
  }
}
