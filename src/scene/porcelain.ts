/**
 * The one material of the white map: pure white, with light that seems to pass through it. It glows at
 * thin edges and against the sun, takes a little blue from below, and rolls off instead of clipping, so
 * it stays white at every hour of the sky without losing its shape.
 */
import * as THREE from 'three';
import type { Dice } from './random';
import { sunLight } from './wind';

/** 0 by day, 1 at night: after dark the white shows only what is shining on it. */
export const porcelainNight = { value: 0 };
/** 0 to 1 round sunrise and sunset: the white takes on the colour of the low sun. */
export const porcelainDusk = { value: 0 };

const SCATTER = `{
  vec3 sunView = normalize((viewMatrix * vec4(uSunDirection, 0.0)).xyz);
  vec3 worldNormal = inverseTransformDirection(normal, viewMatrix);
  // light going in one side and out another: looking into the sun, and round thin edges
  float through = pow(saturate(dot(geometryViewDir, -sunView) * 0.5 + 0.5), 3.0) * saturate(0.6 - dot(normal, sunView) * 0.6);
  float edge = pow(1.0 - saturate(dot(normal, geometryViewDir)), 2.5);
  outgoingLight += vec3(1.0, 0.76, 0.68) * (uSunColour * through * 0.2 + (uSunColour * 0.06 + 0.04) * edge);
  outgoingLight += vec3(0.56, 0.64, 1.0) * saturate(-worldNormal.y) * 0.15;
  // white stays white: most of the colour of the light is drawn out of it, except when the light is the point
  float lum = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722));
  vec3 c = 0.11 * (1.0 - uNight * 0.9) + mix(vec3(lum), outgoingLight, 0.5 + max(uDusk * 0.6, uNight * 0.3)) * 0.82;
  c = c * mix(vec3(1.0), vec3(1.24, 0.94, 0.64), uDusk) + vec3(0.07, 0.022, 0.0) * uDusk;
  vec3 over = max(c - 0.72, 0.0);
  outgoingLight = min(c, vec3(0.72)) + 0.28 * (1.0 - exp(-over / 0.34));
}`;

export function porcelain(extra: THREE.MeshStandardMaterialParameters = {}) {
  const material = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6, metalness: 0, ...extra });
  material.toneMapped = false; // the curve above is its own
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uSunDirection: sunLight.direction, uSunColour: sunLight.colour, uNight: porcelainNight, uDusk: porcelainDusk });
    shader.fragmentShader = `uniform vec3 uSunDirection;\nuniform vec3 uSunColour;\nuniform float uNight;\nuniform float uDusk;\n${shader.fragmentShader.replace('#include <opaque_fragment>', `${SCATTER}\n#include <opaque_fragment>`)}`;
  };
  material.customProgramCacheKey = () => 'porcelain';
  return material;
}

/** Rock that stands in the way on the board: darker than the white scenery, so it can be told apart. */
export const STONE = '#a39eb8';

/** A cut stone: a twelve-sided solid with its corners pushed about. */
export function boulder(rand: Dice, radius: number) {
  const geometry = new THREE.DodecahedronGeometry(radius, 0);
  const at = geometry.attributes.position as THREE.BufferAttribute;
  // faces do not share corners, so the same corner has to be moved the same way each time
  const moved = new Map<string, number>();
  for (let i = 0; i < at.count; i++) {
    const key = [at.getX(i), at.getY(i), at.getZ(i)].map((n) => n.toFixed(3)).join();
    const k = moved.get(key) ?? rand.range(0.78, 1.2);
    moved.set(key, k);
    at.setXYZ(i, at.getX(i) * k, at.getY(i) * k, at.getZ(i) * k);
  }
  geometry.computeVertexNormals();
  return geometry;
}
