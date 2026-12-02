import * as THREE from 'three'

/**
 * Snow over the skis in deep powder. The skis sink below the snow surface and the
 * surface used to cut straight through them, a hard line that came and went with
 * every bump: in first person it read as the skis clipping through the snow. Now
 * the skis, bindings and boots whiten where they meet the snow, over a soft,
 * broken band that flows along them as the rider moves (the noise is in world
 * space), so the tips look buried under powder, not sliced by it.
 *
 * One set of uniforms per rider, shared by that rider's ski and boot materials.
 */
export const POWDER_COAT = {
  /** Height above the snow surface (m) over which the coat thins out. */
  band: 0.09,
  /** How far the broken edge wanders up and down (m). */
  ragged: 0.07,
  /** Size of the clumps, 1/m. */
  grain: 22,
  /** Sink (m) over which the coat comes in. */
  sinkFrom: 0.02,
  sinkTo: 0.1,
  /** How fast it comes and goes, 1/s. */
  ease: 6,
  /** The tips plane up to show this much (m) above the snow, at most `tipMax` radians. */
  tipShow: 0.03,
  tipMax: 0.14,
}

/**
 * How far the ski tips plane up in powder (radians, about the binding): enough to
 * bring the tip (0.96 m ahead, 0.11 m of rise) back up to the surface the skis sit
 * `0.9 * sink` under, at most `tipMax`. Only the blade turns; the boot stays put.
 */
export function tipPlane(sink: number, knobs = POWDER_COAT): number {
  const under = sink * 0.9 - 0.108 + knobs.tipShow
  return Math.min(knobs.tipMax, Math.max(0, Math.asin(Math.min(1, under / 0.96))))
}

export function powderCoatAmount(sink: number, grounded: boolean, knobs = POWDER_COAT): number {
  if (!grounded) return 0
  const t = Math.min(1, Math.max(0, (sink - knobs.sinkFrom) / (knobs.sinkTo - knobs.sinkFrom)))
  return t * t * (3 - 2 * t)
}

export function createPowderCoat(knobs = POWDER_COAT) {
  const uniforms = {
    /** The snow surface: unit normal (xyz) and its offset along it (w), world space. */
    uPowderPlane: { value: new THREE.Vector4(0, 1, 0, -1e6) },
    uPowderAmount: { value: 0 },
    uPowderBand: { value: knobs.band },
    uPowderRagged: { value: knobs.ragged },
    uPowderGrain: { value: knobs.grain },
  }
  let amount = 0
  return {
    uniforms,
    /** Patch a ski, binding or boot material to take the coat. */
    apply(material: THREE.MeshStandardMaterial) {
      const before = material.onBeforeCompile
      material.onBeforeCompile = (shader, renderer) => {
        before?.call(material, shader, renderer)
        Object.assign(shader.uniforms, uniforms)
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vPowderWorld;')
          .replace('#include <project_vertex>', '#include <project_vertex>\nvPowderWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;')
        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            `#include <common>
varying vec3 vPowderWorld;
uniform vec4 uPowderPlane;
uniform float uPowderAmount;
uniform float uPowderBand;
uniform float uPowderRagged;
uniform float uPowderGrain;
float powderHash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
float powderNoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(powderHash(i), powderHash(i + vec3(1, 0, 0)), f.x), mix(powderHash(i + vec3(0, 1, 0)), powderHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(powderHash(i + vec3(0, 0, 1)), powderHash(i + vec3(1, 0, 1)), f.x), mix(powderHash(i + vec3(0, 1, 1)), powderHash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}`,
          )
          .replace(
            '#include <color_fragment>',
            `#include <color_fragment>
float powderCoat = 0.0;
if (uPowderAmount > 0.001) {
  float above = dot(vPowderWorld, uPowderPlane.xyz) - uPowderPlane.w;
  float clumps = powderNoise(vPowderWorld * uPowderGrain) * 0.65 + powderNoise(vPowderWorld * uPowderGrain * 2.7) * 0.35;
  powderCoat = uPowderAmount * (1.0 - smoothstep(0.0, uPowderBand, above + (clumps - 0.5) * 2.0 * uPowderRagged));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.93, 0.97), powderCoat);
}`,
          )
          .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.92, powderCoat);')
          .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0.0, powderCoat);')
      }
      const key = material.customProgramCacheKey?.bind(material)
      material.customProgramCacheKey = () => `${key ? key() : ''}|rider-powder`
      material.needsUpdate = true
    },
    /**
     * Each frame: the snow surface under the rider (a point on it and its normal,
     * world space) and how deep the skis are in, 0 to 1.
     */
    step(point: { x: number; y: number; z: number }, normal: { x: number; y: number; z: number }, want: number, dt: number) {
      amount += (want - amount) * Math.min(1, dt * knobs.ease)
      if (amount < 0.002) amount = 0
      uniforms.uPowderAmount.value = amount
      uniforms.uPowderPlane.value.set(normal.x, normal.y, normal.z, normal.x * point.x + normal.y * point.y + normal.z * point.z)
    },
    get amount() {
      return amount
    },
  }
}
