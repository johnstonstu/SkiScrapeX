import { expect, it } from 'vitest'
import { Mesh, Vector3 } from 'three'
import { edgeResponse, verticalIntent } from '../src/player/padFeel'
import { createHaptics } from '../src/player/haptics'
import { createSkiState, FREESTYLE } from '../src/sim'
import { createSummitFlags } from '../src/render/scenery/summitFlags'

it('makes small pad corrections finer without a dead spot or loss of full edge', () => {
  expect(edgeResponse(0)).toBe(0)
  expect(edgeResponse(0.2)).toBeLessThan(0.17)
  for (let i = 1; i <= 100; i++) {
    const x = i / 100
    expect(edgeResponse(x)).toBeGreaterThan(edgeResponse((i - 1) / 100))
    expect(edgeResponse(-x)).toBe(-edgeResponse(x))
    if (i >= 65) expect(edgeResponse(x)).toBe(x)
  }
})

it('holds a diagonal tuck through noise but requires a deliberate reversal to brake', () => {
  const push = (y: number, held: number) => verticalIntent(0.8, y, held, 28 / 60, 0.7)
  expect(push(-0.51, 0)).toBe(0)
  expect(push(-0.57, 0)).toBe(-1)
  expect(push(-0.51, -1)).toBe(-1)
  expect(push(-0.42, -1)).toBe(0)
  expect(push(0.51, -1)).toBe(0)
  expect(push(0.57, -1)).toBe(1)
})

it('confirms each scored hold once, with a stronger second click below phone vibration', () => {
  const clicks: number[] = []
  const pad = createHaptics((_, strong) => clicks.push(strong))
  const s = createSkiState({ y: 1 })
  s.grounded = false
  s.air = {
    time: 0.5, spin: 0, spinRate: 0, flip: 0, flipRate: 0, cork: 0, corkTime: 0,
    grab: 'nose', grabTime: 0, timeToLand: 1, predictedFrom: 0, grabs: [{ kind: 'nose', time: 0.1 }],
  }
  pad.update(s, 500)
  expect(clicks).toHaveLength(0)
  s.air.grabs![0].time = FREESTYLE.grabMinTime
  pad.update(s, 700)
  pad.update(s, 800)
  s.air.grabs!.push({ kind: 'tail', time: FREESTYLE.grabMinTime })
  pad.update(s, 1100)
  pad.update(s, 1200)
  expect(clicks).toHaveLength(2)
  expect(clicks[1]).toBeGreaterThan(clicks[0])
  expect(clicks[1]).toBeLessThan(0.4)
})

it('keeps the hoist pinned and skips distant summit cloth uploads', () => {
  const flags = createSummitFlags([{
    name: 'Quickdraw', id: 'q', type: 'chair', bottom: [0, 100], top: [0, 0], line: [], towers: [],
  }], () => 0)
  let count = 0
  flags.update(0.1, new Vector3())
  flags.object.traverse((mesh) => {
    if (!(mesh instanceof Mesh) || mesh.parent?.position.y !== 7.4) return
    count++
    const p = mesh.geometry.getAttribute('position')
    let movement = 0
    for (let i = 0; i < p.count; i++) {
      if (p.getX(i) < 0.001) expect(p.getZ(i)).toBeCloseTo(0)
      movement = Math.max(movement, Math.abs(p.getZ(i)))
    }
    expect(movement).toBeGreaterThan(0.04)
    const version = p.version
    flags.update(0.1, new Vector3(200, 0, 0))
    expect(p.version).toBe(version)
  })
  expect(count).toBe(3)
})
