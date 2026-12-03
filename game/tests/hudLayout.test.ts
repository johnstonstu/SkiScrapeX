import { describe, expect, it } from 'vitest'
import { BOTTOM, dropBelow, FIXED, GAP, riseAbove, TOP } from '../src/ui/hudLayout'

const box = (l: number, t: number, r: number, b: number) => ({ l, t, r, b })

describe('HUD slots', () => {
  it('a card with a free spot stays put', () => {
    expect(dropBelow(box(100, 80, 300, 160), [box(0, 0, 90, 60), box(320, 0, 400, 300)])).toBe(0)
    expect(riseAbove(box(100, 600, 300, 640), [box(0, 600, 90, 700)])).toBe(0)
  })

  it('the Steep pitch tip drops below a map in its way', () => {
    // Phone portrait, full HUD: the map sits under the pause button, the tip spans the width.
    const map = box(250, 70, 375, 230)
    const tip = box(15, 200, 375, 290)
    const dy = dropBelow(tip, [map])
    expect(tip.t + dy).toBe(map.b + GAP)
  })

  it('a card drops past a chain of cards, not just the first', () => {
    const cue = box(100, 15, 300, 95)
    const note = box(120, 100, 280, 140)
    const tip = box(80, 60, 320, 150)
    expect(tip.t + dropBelow(tip, [cue, note])).toBe(note.b + GAP)
  })

  it('the lift bar rises above the speed readout instead of covering it', () => {
    const speed = box(18, 470, 160, 540)
    const ride = box(150, 500, 610, 545)
    const dy = riseAbove(ride, [speed])
    expect(ride.b - dy).toBe(speed.t - GAP)
  })

  it('every centre card is also checked against the corners', () => {
    for (const sel of ['#map-panel', '#speedo', '#hud', '#buttons']) expect(FIXED).toContain(sel)
    expect(TOP).toEqual(expect.arrayContaining(['#coach', '#hint', '#trick']))
    expect(BOTTOM).toEqual(expect.arrayContaining(['#ride', '#run-card', '#help']))
  })
})
