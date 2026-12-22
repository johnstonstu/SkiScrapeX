import { expect, it } from 'vitest'
import { createFootprints, STEP } from '../src/render/scenery/footprints'
import { greeting, walkPose } from '../src/render/scenery/guestView'
import { treeShapes } from '../src/render/scenery/treeShapes'

it('turns toward a passing neighbour and looks forward once clear', () => {
  const actor = { x: 0, z: 0, yaw: 0, seed: 1, pose: walkPose(12, 2, 1) }
  const neighbour = { ...actor, x: 1.45, z: 1, yaw: Math.PI }
  expect(greeting(actor, [actor, neighbour])).toBeGreaterThan(0.8)
  expect(greeting(actor, [{ ...neighbour, x: -1.45 }])).toBeLessThan(-0.8)
  expect(greeting(actor, [{ ...neighbour, z: -1 }])).toBe(0)
  expect(greeting(actor, [{ ...neighbour, z: 5 }])).toBe(0)
})

it('alternates prints with the planted foot on a slope, excludes queues and culls distant tracks', () => {
  const lane = { x: 0, z: 0, length: 10, yaw: 0, queue: false, name: 'walk' }
  const ground = (x: number, z: number) => 5 + 0.1*x + 0.13*z
  const prints = createFootprints([lane, { ...lane, queue: true }], ground, true)
  const { geometry } = prints.mesh
  try {
    const p = geometry.getAttribute('position'), t = geometry.getAttribute('aStrike')
    expect(geometry.index!.count / 3).toBe(2 * Math.floor(10 / STEP) * 6)
    for (let i = 0; i < p.count; i++) {
      expect(p.getY(i)).toBeCloseTo(ground(p.getX(i), p.getZ(i)) + 0.023)
    }
    for (const i of [0, 8, 120, 128]) {
      const pose = walkPose(lane.length, t.getX(i) + t.getY(i), 1)
      const sign = Math.cos(pose.yaw)
      const centreX = (p.getX(i) + p.getX(i+7)) / 2
      const centreZ = (p.getZ(i) + p.getZ(i+7)) / 2
      expect(centreX).toBeCloseTo(Math.sign(pose.stride) * sign * 0.108, 2)
      expect(centreZ).toBeCloseTo(pose.along + sign * 0.355, 2)
    }
    prints.update({ x: 0, z: 28 }, 2)
    expect(prints.mesh.visible).toBe(true)
    prints.update({ x: 0, z: 33 }, 3)
    expect(prints.mesh.visible).toBe(false)
  } finally {
    prints.dispose()
  }
})

it('rounds full-detail spruce and fir snow caps within a bounded triangle count', () => {
  const shapes = treeShapes()
  try {
    for (const [index, original] of [220, 280].entries()) {
      const shape = shapes[index]
      const triangles = shape.getAttribute('position').count / 3
      expect(triangles).toBeGreaterThan(original)
      expect(triangles).toBeLessThan(original * 1.25)
      expect(shape.getAttribute('normal').array.every(Number.isFinite)).toBe(true)
    }
  } finally {
    shapes.forEach(g => g.dispose())
  }
})
