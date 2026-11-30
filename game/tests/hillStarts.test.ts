import { describe, expect, it } from 'vitest'
import { HILL_START, againstStart, createHillStarts, type HillStart } from '../src/app/hillStarts'

// A wand at the origin, the run heading +Z.
const wand: HillStart = { id: 'time:Test', kind: 'time', name: 'Test', x: 0, z: 0, dirX: 0, dirZ: 1 }
const rider = (z: number, speed: number, x = 0) => ({ x, z, speed, grounded: true })

describe('start wands on the hill', () => {
  it('measures along and across the run', () => {
    expect(againstStart(wand, 2, -3)).toEqual({ along: -3, across: 2 })
  })

  it('starts the run after a stop in the box and a push through the wand', () => {
    const starts = createHillStarts([wand])
    expect(starts.step(rider(-6, 0.5), true)?.type).toBe('primed')
    expect(starts.step(rider(-2, 3), true)).toBeNull()
    const go = starts.step(rider(0.4, 4), true)
    expect(go).toEqual({ type: 'go', start: wand })
    // Once started it does not fire again until primed again.
    expect(starts.step(rider(1, 4), true)).toBeNull()
  })

  it('ignores a rider skiing straight past at speed', () => {
    const starts = createHillStarts([wand])
    for (const z of [-8, -5, -2, 1, 4]) expect(starts.step(rider(z, 12), true)).toBeNull()
  })

  it('forgets the start when the rider leaves the box', () => {
    const starts = createHillStarts([wand])
    starts.step(rider(-6, 0), true)
    expect(starts.primed).toBe(wand)
    starts.step(rider(-6, 1, HILL_START.halfWidth + HILL_START.slack + 1), true)
    expect(starts.primed).toBeNull()
    expect(starts.step(rider(1, 4), true)).toBeNull()
  })

  it('does nothing outside free ski', () => {
    const starts = createHillStarts([wand])
    expect(starts.step(rider(-6, 0), false)).toBeNull()
    starts.step(rider(-6, 0), true)
    starts.step(rider(-3, 2), false)
    expect(starts.step(rider(1, 4), true)).toBeNull()
  })

  it('passing beside the wand, not through it, starts nothing', () => {
    const starts = createHillStarts([wand])
    starts.step(rider(-6, 0, 4), true)
    expect(starts.step(rider(1, 3, HILL_START.halfWidth + 1), true)).toBeNull()
  })
})
