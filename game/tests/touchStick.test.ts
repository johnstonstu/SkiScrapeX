import { describe, expect, it } from 'vitest'
import { dragStick, holdsAt, type HoldTarget } from '../src/player/touchStick'

describe('floating touch stick', () => {
  it('ignores a resting thumb inside the dead zone', () => {
    const s = dragStick(100, 100, 103, 101, 60)
    expect(s.x).toBe(0)
    expect(s.y).toBe(0)
  })

  it('reaches full edge at the range and keeps a light edge for a small push', () => {
    expect(dragStick(100, 100, 160, 100, 60).x).toBeCloseTo(1)
    const light = dragStick(100, 100, 115, 100, 60).x
    expect(light).toBeGreaterThan(0.1)
    expect(light).toBeLessThan(0.3)
  })

  it('drags its centre behind a thumb pushed past full deflection, so the way back is one range', () => {
    const far = dragStick(100, 100, 260, 100, 60)
    expect(far.x).toBeCloseTo(1)
    expect(far.ox).toBeCloseTo(200)
    // Back the other way by one range from where the thumb went: full edge the other way.
    const back = dragStick(far.ox, far.oy, 140, 100, 60)
    expect(back.x).toBeCloseTo(-1)
  })
})

describe('touch buttons by position', () => {
  const r = 30
  const targets: HoldTarget<'jump' | 'grabL' | 'grabR'>[] = [
    { kind: 'jump', cx: 340, cy: 780, r: 37 },
    { kind: 'grabL', cx: 270, cy: 770, r },
    { kind: 'grabR', cx: 330, cy: 700, r },
  ]
  const pair: ['grabL', 'grabR'] = ['grabL', 'grabR']

  it('holds the button under the thumb, with a little slop for a wide thumb', () => {
    expect(holdsAt(340, 780, targets, pair)).toEqual(['jump'])
    expect(holdsAt(330, 700 - r * 1.15, targets, pair)).toEqual(['grabR'])
    expect(holdsAt(100, 100, targets, pair)).toEqual([])
  })

  it('holds both hands on the seam between the grabs (truck driver)', () => {
    expect(holdsAt(300, 735, targets, pair)).toEqual(['grabL', 'grabR'])
    // On a button's own face it is that hand alone.
    expect(holdsAt(285, 755, targets, pair)).toEqual(['grabL'])
  })

  it('a thumb slid from Jump onto a grab holds the grab alone', () => {
    expect(holdsAt(330, 705, targets, pair)).toEqual(['grabR'])
    expect(holdsAt(272, 772, targets, pair)).toEqual(['grabL'])
  })
})
