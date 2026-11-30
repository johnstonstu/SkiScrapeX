import { describe, expect, it } from 'vitest'
import { HILL_START, againstStart, createHillStarts, wandDistance, type HillStart } from '../src/app/hillStarts'

// A wand at the origin, the run heading +Z.
const wand: HillStart = { id: 'time:Test', kind: 'time', name: 'Test', x: 0, z: 0, dirX: 0, dirZ: 1 }
const rider = (z: number, speed: number, x = 0) => ({ x, z, speed, grounded: true })
/** Stand still at a spot for longer than the dwell. */
const stand = (starts: ReturnType<typeof createHillStarts>, z: number, x = 0) => {
  starts.step(rider(z, 0.3, x), true, HILL_START.dwell / 2)
  return starts.step(rider(z, 0.3, x), true, HILL_START.dwell / 2 + 0.01)
}

describe('start wands on the hill', () => {
  it('measures along and across the run', () => {
    expect(againstStart(wand, 2, -3)).toEqual({ along: -3, across: 2 })
  })

  it('starts the run after a stop in the box and a push through the wand', () => {
    const starts = createHillStarts([wand])
    expect(starts.step(rider(-6, 0.5), true, 0.2)).toBeNull()
    expect(stand(starts, -6)?.type).toBe('primed')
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
    stand(starts, -6)
    expect(starts.primed).toBe(wand)
    starts.step(rider(-6, 1, HILL_START.halfWidth + HILL_START.slack + 1), true)
    expect(starts.primed).toBeNull()
    expect(starts.step(rider(1, 4), true)).toBeNull()
  })

  it('does nothing outside free ski', () => {
    const starts = createHillStarts([wand])
    expect(starts.step(rider(-6, 0), false, 1)).toBeNull()
    stand(starts, -6)
    expect(starts.primed).toBe(wand)
    starts.step(rider(-3, 2), false)
    expect(starts.step(rider(1, 4), true)).toBeNull()
  })

  it('passing beside the wand, not through it, starts nothing', () => {
    const starts = createHillStarts([wand])
    stand(starts, -6, 4)
    expect(starts.step(rider(1, 3, HILL_START.halfWidth + 1), true)).toBeNull()
  })

  it('a slow glide through the box, as off a chair or a T-bar, starts nothing', () => {
    for (const speed of [2.1, 1.5]) {
      const starts = createHillStarts([wand])
      for (let z = -HILL_START.box - 1; z < 2; z += (speed * 1) / 60) expect(starts.step(rider(z, speed), true, 1 / 60)).toBeNull()
    }
  })

  it('a stop shorter than the dwell starts nothing', () => {
    const starts = createHillStarts([wand])
    for (let i = 0; i < Math.floor((HILL_START.dwell * 60) / 2); i++) starts.step(rider(-6, 0.4), true, 1 / 60)
    expect(starts.primed).toBeNull()
    for (const z of [-4, -2, 0.5, 2]) expect(starts.step(rider(z, 3), true, 1 / 60)).toBeNull()
  })

  it('stands wands clear of lift tops, so stepping off a lift never puts you in a start box', () => {
    const line: [number, number][] = [[0, 0], [0, 100], [0, 300]]
    // No lift near: the wand stands just below the head of the line.
    expect(wandDistance(line, [[500, 500]])).toBe(HILL_START.minAlong)
    // A lift top 15 m above the head: the box (9 m above the wand) keeps 25 m from it.
    const along = wandDistance(line, [[0, -15]])
    expect(along).toBeGreaterThanOrEqual(HILL_START.liftClear - 15 + HILL_START.box)
    expect(along).toBeLessThan(HILL_START.liftClear - 15 + HILL_START.box + 2)
    // A short line keeps its wand near the top rather than half way down.
    expect(wandDistance([[0, 0], [0, 30]], [[0, -2]])).toBe(HILL_START.minAlong)
  })
})
