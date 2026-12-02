import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { POWDER_COAT, createPowderCoat, powderCoatAmount, tipPlane } from '../src/render/rider/powderCoat'

describe('snow over the skis in deep powder', () => {
  it('comes in with the sink, and only on the snow', () => {
    expect(powderCoatAmount(0, true)).toBe(0)
    expect(powderCoatAmount(POWDER_COAT.sinkTo, true)).toBe(1)
    expect(powderCoatAmount(0.3, false)).toBe(0)
    const half = powderCoatAmount((POWDER_COAT.sinkFrom + POWDER_COAT.sinkTo) / 2, true)
    expect(half).toBeGreaterThan(0.3)
    expect(half).toBeLessThan(0.7)
  })

  it('patches every hook it needs in the standard material shader', () => {
    const coat = createPowderCoat()
    const material = new THREE.MeshStandardMaterial()
    coat.apply(material)
    const shader = {
      uniforms: {} as Record<string, THREE.IUniform>,
      vertexShader: THREE.ShaderLib.physical.vertexShader,
      fragmentShader: THREE.ShaderLib.physical.fragmentShader,
    }
    material.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, undefined as unknown as THREE.WebGLRenderer)
    expect(shader.vertexShader).toContain('vPowderWorld = (modelMatrix')
    expect(shader.fragmentShader).toContain('float powderCoat = 0.0;')
    expect(shader.fragmentShader).toContain('roughnessFactor = mix(roughnessFactor, 0.92, powderCoat);')
    expect(shader.fragmentShader).toContain('metalnessFactor = mix(metalnessFactor, 0.0, powderCoat);')
    expect(shader.uniforms.uPowderAmount).toBe(coat.uniforms.uPowderAmount)
    expect(material.customProgramCacheKey()).toContain('rider-powder')
  })

  it('eases in and holds the snow surface as a plane through the rider', () => {
    const coat = createPowderCoat()
    for (let i = 0; i < 60; i++) coat.step({ x: 10, y: 5, z: -2 }, { x: 0, y: 1, z: 0 }, 1, 1 / 60)
    expect(coat.amount).toBeGreaterThan(0.95)
    const plane = coat.uniforms.uPowderPlane.value
    expect(plane.w).toBeCloseTo(5)
    for (let i = 0; i < 120; i++) coat.step({ x: 10, y: 5, z: -2 }, { x: 0, y: 1, z: 0 }, 0, 1 / 60)
    expect(coat.amount).toBe(0)
  })

  it('planes the tips up to the surface in deep snow, and leaves them flat on a skim', () => {
    expect(tipPlane(0.05)).toBe(0)
    const deep = tipPlane(0.2)
    expect(deep).toBeGreaterThan(0.08)
    // The tip (0.96 m out, 0.108 m of rise) comes up to just over the surface the skis sit under.
    expect(0.108 + 0.96 * Math.sin(deep) - 0.2 * 0.9).toBeCloseTo(POWDER_COAT.tipShow, 2)
    expect(tipPlane(0.6)).toBe(POWDER_COAT.tipMax)
  })
})
