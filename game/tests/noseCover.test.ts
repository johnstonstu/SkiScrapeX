import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { noseCover } from '../src/render/rider/noseCover'
import { readRiderAsset } from './riderGlb'

describe('neck warmer over the nose', () => {
  const face = readRiderAsset().garments.get('head_face')![0]
  face.geometry.computeBoundingBox()
  const headY = face.geometry.boundingBox!.min.y + 0.08
  const cover = noseCover(headY, face.boneNames.indexOf('head'))
  const mesh = new THREE.Mesh(cover, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))

  it('lies in front of every part of the nose', () => {
    const position = face.geometry.getAttribute('position')
    const ray = new THREE.Raycaster()
    let checked = 0
    for (let i = 0; i < position.count; i++) {
      const [x, y, z] = [position.getX(i), position.getY(i) - headY, position.getZ(i)]
      // The nose is the only thing standing out past 0.11 m above the lips.
      if (z < 0.111 || y < 0.1 || Math.abs(x) > 0.018) continue
      ray.set(new THREE.Vector3(x, headY + y, 0.3), new THREE.Vector3(0, 0, -1))
      const hit = ray.intersectObject(mesh)[0]
      expect(hit, `nose at ${x.toFixed(3)}, ${y.toFixed(3)}`).toBeDefined()
      expect(hit.point.z).toBeGreaterThan(z)
      checked++
    }
    expect(checked).toBeGreaterThan(5)
  })

  it('is small and faces outward', () => {
    expect(cover.index!.count / 3).toBeLessThan(300)
    const normal = cover.getAttribute('normal')
    for (let i = 0; i < normal.count; i++) expect(normal.getZ(i)).toBeGreaterThan(-0.75)
  })
})
