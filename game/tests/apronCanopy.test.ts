import { expect, it } from 'vitest'
import type { DataTexture } from 'three'
import { createLighting } from '../src/render/lighting'
import { createApronView } from '../src/render/terrain/apronView'
import type { Apron } from '../src/world/apron'

it('keeps a single horizon cell open between forested cells on a rectangular apron', () => {
  const apron: Apron = {
    xs: [-12000, 15000],
    zs: [-12000, 14400],
    heights: new Float32Array(4),
    outside: () => 1,
    heightAt: () => 0,
    coverAt: (x, z) => x >= -60 && x < 0 && z >= 120 && z < 180 ? 0 : 1,
  }
  const view = createApronView(apron, createLighting())
  try {
    const map = view.mesh.material.uniforms.uCanopy.value as DataTexture
    const { width, height, data } = map.image
    expect([width, height]).toEqual([450, 440])
    const gap = 202 * width + 199
    expect(data[gap]).toBe(0)
    for (const offset of [-1, 1, -width, width]) expect(data[gap + offset]).toBe(255)
    expect(view.mesh.geometry.getAttribute('position').count).toBe(4)
  } finally {
    view.dispose()
  }
})
