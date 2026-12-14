import { expect, it } from 'vitest'
import * as THREE from 'three'
import { createSteadySlope } from '../src/sim'
import { practiceValley } from '../src/render/scenery/practiceValley'

const slope = createSteadySlope(12, { width: 600, depth: 2600, originX: -9000, originZ: 0 })

it.each([true, false])('keeps demo scenery clear of the course in compact mode %s', compact => {
  const valley = practiceValley(slope, compact)
  const [peaks, ...groves] = valley.children
  expect(valley.children.length).toBeLessThanOrEqual(4)
  const geometry = (peaks as THREE.Mesh).geometry
  expect(geometry.index!.count / 3).toBeLessThan(compact ? 21000 : 53000)
  const vertices = geometry.getAttribute('position')
  let nearest = Infinity
  for (let i = 0; i < vertices.count; i++) {
    nearest = Math.min(nearest, Math.hypot(vertices.getX(i), vertices.getZ(i)))
  }
  expect(nearest).toBeGreaterThanOrEqual(Math.hypot(slope.width, slope.depth) / 2 - 0.001)
  const m = new THREE.Matrix4(), p = new THREE.Vector3()
  let clearance = Infinity, error = 0, count = 0
  for (const grove of groves as THREE.InstancedMesh[]) {
    count += grove.count
    for (let i = 0; i < grove.count; i++) {
      grove.getMatrixAt(i, m)
      p.setFromMatrixPosition(m)
      clearance = Math.min(clearance, Math.abs(p.x - peaks.position.x))
      error = Math.max(error, Math.abs(p.y + 0.22 - slope.sampleTerrain(p.x, p.z)!.height))
    }
  }
  expect(count).toBeGreaterThan(1000)
  expect(clearance).toBeGreaterThan(26)
  expect(error).toBeLessThan(0.001)
})
