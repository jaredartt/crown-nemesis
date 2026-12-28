/**
 * Contact shadows (ambient occlusion): where a thing meets the ground, the ground round it is darker.
 * Worked out once for the still scenery, by looking up at it from underneath: the lower a thing is, the
 * more it shades what is below. The picture is softened and laid on the ground.
 */
import * as THREE from 'three';

const REACH = 0.6; // how high off the ground a thing still shades it
const SIZE = 640; // pixels along the longer side
const TINT = '#3f3766';

const heightVertex = /* glsl */ `
uniform float uGround; uniform vec2 uHalf; varying float vUp;
void main() {
  vec4 p = vec4(position, 1.0);
  #ifdef USE_INSTANCING
    p = instanceMatrix * p;
  #endif
  p = modelMatrix * p;
  vUp = (p.y - uGround) / ${REACH.toFixed(2)};
  gl_Position = vec4(p.x / uHalf.x, p.z / uHalf.y, vUp, 1.0); // the lowest surface wins
}`;
const heightFragment = /* glsl */ `varying float vUp; void main() { gl_FragColor = vec4(1.0 - clamp(vUp, 0.0, 1.0)); }`;

const blurVertex = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const blurFragment = /* glsl */ `
uniform sampler2D uMap; uniform vec2 uStep; varying vec2 vUv;
void main() {
  float sum = 0.0;
  float total = 0.0;
  for (int i = -6; i <= 6; i++) {
    float w = exp(-float(i * i) / 14.0);
    sum += texture2D(uMap, vUv + uStep * float(i)).r * w;
    total += w;
  }
  gl_FragColor = vec4(sum / total);
}`;

const layVertex = /* glsl */ `
uniform vec2 uHalf; varying vec2 vAt;
void main() {
  vec4 at = modelMatrix * vec4(position, 1.0);
  vAt = at.xz / uHalf * 0.5 + 0.5;
  gl_Position = projectionMatrix * viewMatrix * at;
}`;
const layFragment = /* glsl */ `
uniform sampler2D uMap; uniform vec3 uTint; varying vec2 vAt;
void main() {
  gl_FragColor = vec4(uTint, texture2D(uMap, vAt).r * 0.72);
  #include <colorspace_fragment>
}`;

/** Things that drift are left out: their shade would stay behind when they moved. */
const adrift = (o: THREE.Object3D): boolean => !!o.userData.adrift || (!!o.parent && adrift(o.parent));

export function contactShade(renderer: THREE.WebGLRenderer, root: THREE.Object3D, ground: number, halfW: number, halfD: number) {
  const half = new THREE.Vector2(halfW, halfD);
  const width = Math.round((SIZE * halfW) / Math.max(halfW, halfD));
  const height = Math.round((SIZE * halfD) / Math.max(halfW, halfD));
  const [target, spare] = [0, 1].map((i) => new THREE.WebGLRenderTarget(width, height, { depthBuffer: i === 0 }));

  const measure = new THREE.ShaderMaterial({ vertexShader: heightVertex, fragmentShader: heightFragment, uniforms: { uGround: { value: ground }, uHalf: { value: half } }, side: THREE.DoubleSide });
  const under = new THREE.Scene();
  const box = new THREE.Box3();
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || !o.castShadow || adrift(o)) return;
    if (box.setFromObject(o).min.y < ground - 0.04) return; // the ground itself
    const copy = o instanceof THREE.InstancedMesh ? new THREE.InstancedMesh(o.geometry, measure, o.count) : new THREE.Mesh(o.geometry, measure);
    if (o instanceof THREE.InstancedMesh) (copy as THREE.InstancedMesh).instanceMatrix = o.instanceMatrix;
    copy.matrixAutoUpdate = false;
    copy.matrix.copy(o.matrixWorld);
    copy.frustumCulled = false;
    under.add(copy);
  });

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ vertexShader: blurVertex, fragmentShader: blurFragment, uniforms: { uMap: { value: null }, uStep: { value: new THREE.Vector2() } }, depthTest: false }));
  quad.frustumCulled = false;

  const before = { target: renderer.getRenderTarget(), colour: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha() };
  renderer.setClearColor(0x000000, 0);
  renderer.setRenderTarget(target);
  renderer.clear();
  renderer.render(under, camera);
  // a soft halo, the same size on the ground whichever way it runs: across, then along
  const blur = (from: THREE.WebGLRenderTarget, to: THREE.WebGLRenderTarget, x: number, y: number) => {
    quad.material.uniforms.uMap.value = from.texture;
    quad.material.uniforms.uStep.value.set(x, y);
    renderer.setRenderTarget(to);
    renderer.render(quad, camera);
  };
  blur(target, spare, 0.018 / halfW, 0);
  blur(spare, target, 0, 0.018 / halfD);
  renderer.setRenderTarget(before.target);
  renderer.setClearColor(before.colour, before.alpha);

  spare.dispose();
  measure.dispose();
  quad.geometry.dispose();
  quad.material.dispose();

  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(halfW * 2, halfD * 2).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({ vertexShader: layVertex, fragmentShader: layFragment, uniforms: { uMap: { value: target.texture }, uHalf: { value: half }, uTint: { value: new THREE.Color(TINT) } }, transparent: true, depthWrite: false }),
  );
  mesh.position.y = ground + 0.006;
  mesh.renderOrder = 1;
  return { mesh, dispose: () => target.dispose() };
}
