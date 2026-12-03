import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { createRiderSkin, garmentsFor, type RiderAsset } from '../src/render/rider/riderSkin'

/** A stand-in asset: one tiny skinned triangle per garment, so the skin's show and hide rules can run without the GLB. */
function fakeSkin() {
  const names = garmentsFor({ jacket: 'shell', pants: 'baggy', gloves: 'mitt', headwear: 'helmet' })
  const garments: RiderAsset['garments'] = new Map()
  for (const name of names) {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3))
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3))
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Array(12).fill(0), 4))
    geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4))
    garments.set(name, [{ name, geometry, boneNames: ['hips'], mask: null, normal: null, normalScale: new THREE.Vector2(1, 1), lens: false }])
  }
  const root = new THREE.Group()
  const hips = new THREE.Bone()
  root.add(hips)
  const skin = createRiderSkin({ garments }, root, { hips }, (fn) => fn())
  skin.apply({ jacket: 'shell', pants: 'baggy', gloves: 'mitt', headwear: 'helmet' }, {})
  const shown = (name: string) => (root.getObjectByName(name) as THREE.Mesh).visible
  /** Whether a garment draws only its shadow: what the garment shader is handed when three.js compiles it. */
  const shadowOnly = (name: string) => {
    const shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: '', fragmentShader: '' }
    const material = (root.getObjectByName(name) as THREE.Mesh).material as THREE.Material
    material.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, undefined as unknown as THREE.WebGLRenderer)
    return shader.uniforms.uShadowOnly.value === 1
  }
  return { skin, shown, shadowOnly }
}

describe('rider garments in first person', () => {
  it('keeps the gloves on skis, the jacket only for its shadow, and hides the head', () => {
    const { skin, shown, shadowOnly } = fakeSkin()
    expect(shadowOnly('jacket_shell')).toBe(false)
    skin.setFirstPerson(true)
    expect(shown('jacket_shell')).toBe(true)
    expect(shadowOnly('jacket_shell')).toBe(true)
    expect(shown('gloves_mitt')).toBe(true)
    expect(shadowOnly('gloves_mitt')).toBe(false)
    expect(shown('pants_baggy')).toBe(true)
    expect(shown('head_helmet')).toBe(false)
  })

  it('shows no glove on a board unless it holds a grab', () => {
    const { skin, shown } = fakeSkin()
    skin.setFirstPerson(true)
    skin.setFirstPersonBoard(true)
    expect(shown('gloves_mitt')).toBe(false)
    expect(shown('jacket_shell')).toBe(false)
    expect(shown('pants_baggy')).toBe(false)
    skin.setFirstPersonBoard(true, 1)
    expect(shown('gloves_mitt')).toBe(true)
    expect(shown('jacket_shell')).toBe(false)
    skin.setFirstPersonBoard(true, 0)
    expect(shown('gloves_mitt')).toBe(false)
    // Off the board (a chair, or skis) everything but the head is back.
    skin.setFirstPersonBoard(false)
    expect(shown('gloves_mitt')).toBe(true)
    expect(shown('jacket_shell')).toBe(true)
    expect(shown('pants_baggy')).toBe(true)
  })

  it('draws the whole rider again out of first person', () => {
    const { skin, shown, shadowOnly } = fakeSkin()
    skin.setFirstPerson(true)
    skin.setFirstPersonBoard(true)
    skin.setFirstPerson(false)
    for (const name of ['jacket_shell', 'pants_baggy', 'gloves_mitt', 'head_helmet']) expect(shown(name)).toBe(true)
    expect(shadowOnly('jacket_shell')).toBe(false)
  })
})
