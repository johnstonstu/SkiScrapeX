import { describe, expect, it } from 'vitest'
import { FIRST_PERSON, createFirstPersonView, wantedLookDown } from '../src/player/firstPersonView'

const riding = { speed: 8, airTime: null, grab: false }

describe('first-person view', () => {
  it('looks far enough down on the snow that the ski tips are inside the picture', () => {
    // Tips are about 0.9 m ahead of the boots and the camera about 1.6 m up, 0.1 m behind them.
    const toTips = Math.atan2(1.6, 1.0)
    const bottomEdge = wantedLookDown(riding) + (FIRST_PERSON.fov / 2) * (Math.PI / 180)
    expect(bottomEdge).toBeGreaterThan(toTips + 0.12)
    // The horizon stays in the upper part of the picture, not at its edge.
    expect(wantedLookDown(riding)).toBeLessThan((FIRST_PERSON.fov / 2) * (Math.PI / 180) * 0.7)
  })

  it('lifts the eyes a little at speed and never past level', () => {
    const fast = wantedLookDown({ ...riding, speed: 30 })
    expect(fast).toBeLessThan(wantedLookDown(riding))
    expect(fast).toBeGreaterThan(0.2)
  })

  it('ignores a hop over a bump, drops to the skis on a real air, further for a grab', () => {
    expect(wantedLookDown({ ...riding, airTime: 0.1 })).toBe(wantedLookDown(riding))
    const air = wantedLookDown({ ...riding, airTime: 0.5 })
    expect(air).toBeGreaterThan(wantedLookDown(riding) + 0.1)
    expect(wantedLookDown({ ...riding, airTime: 0.5, grab: true })).toBeGreaterThan(air)
  })

  it('looks further down on a snowboard, and no less in the air than on the snow', () => {
    const board = { ...riding, board: true }
    expect(wantedLookDown(board)).toBeGreaterThan(wantedLookDown(riding))
    expect(wantedLookDown({ ...board, airTime: 0.5 })).toBeGreaterThanOrEqual(wantedLookDown(board))
  })

  it('eases between the two without a jump in any frame', () => {
    const view = createFirstPersonView()
    let last = view.step(riding, 1 / 60, true)
    let biggest = 0
    for (let i = 0; i < 180; i++) {
      const airTime = i >= 30 && i < 110 ? (i - 30) / 60 : null
      const next = view.step({ speed: 12, airTime, grab: false }, 1 / 60)
      biggest = Math.max(biggest, Math.abs(next - last))
      last = next
    }
    // Under 1.2 degrees a frame, and settled back on the riding view a second after landing.
    expect(biggest).toBeLessThan(0.021)
    expect(last).toBeCloseTo(wantedLookDown({ speed: 12, airTime: null, grab: false }), 1)
  })
})
