import { Object3D } from 'three'
import { expect, it } from 'vitest'
import { createSkiState, type TrickEvent } from '../src/sim'
import { createReplayTape } from '../src/app/replayTape'

function setup() {
  const root = new Object3D(), ski = new Object3D()
  root.add(ski)
  const state = createSkiState({ x: 0, z: 0, heading: 0 })
  return { tape: createReplayTape([root, ski]), root, ski, state }
}

it('keeps only the latest 16 seconds at 30 Hz, including after the ring wraps', () => {
  const { root, tape, state } = setup()
  for (let i = 0; i <= 7200; i++) {
    root.position.x = i / 120
    tape.capture(i / 120, state)
  }
  expect(tape.count).toBe(481)
  expect(tape.duration()).toBeCloseTo(16)
  tape.draw(0)
  expect(root.position.x).toBeCloseTo(44)
  tape.draw(tape.duration())
  expect(root.position.x).toBeCloseTo(60)
  expect(tape.step(16, 1)).toBeCloseTo(16)
  expect(tape.step(0, -1)).toBe(0)
  expect(tape.step(2, -1)).toBeCloseTo(2 - 1 / 30)
  expect(tape.step(2, 1)).toBeCloseTo(2 + 1 / 30)
  expect(tape.step(3.37, -1)).toBeCloseTo(3 + 10 / 30)
  expect(tape.step(3.33, 1)).toBeCloseTo(3 + 11 / 30)
})

it('interpolates a wrapped rotation on the short arc and keeps the live state untouched', () => {
  const { root, ski, tape, state } = setup()
  ski.rotation.y = Math.PI - 0.1
  tape.capture(0, state)
  ski.rotation.y = -Math.PI + 0.1
  ski.scale.y = 0.8
  ski.visible = false
  root.position.x = 4
  state.speed = 12
  tape.capture(0.1, state)
  expect(tape.draw(0.05).speed).toBeCloseTo(6)
  expect(root.position.x).toBeCloseTo(2)
  expect(Math.abs(ski.quaternion.y)).toBeCloseTo(1)
  expect(ski.scale.y).toBeCloseTo(0.9)
  expect(state.speed).toBe(12)
  tape.draw(0)
  expect(ski.visible).toBe(true)
  tape.draw(0.1)
  expect(ski.visible).toBe(false)
})

it('marks one trick per result, seeks to its approach and clears stale poses after a discontinuity', () => {
  const { tape, state } = setup()
  for (let i = 0; i <= 120; i++) {
    state.grounded = i < 60 || i >= 105
    if (i === 105) state.trick = { seq: 1, name: '540' } as TrickEvent
    tape.capture(i / 30, state)
  }
  expect(tape.markers()).toEqual([{ name: '540', time: 3.5, lead: 1.25 }])
  expect(tape.draw(2.5).phase).toBe('Air')
  state.trick = null
  tape.capture(10, state)
  expect(tape.count).toBe(1)
  expect(tape.markers()).toEqual([])
  tape.reset()
  expect(tape.duration()).toBe(0)
  expect(tape.count).toBe(0)
})
