import { describe, expect, it } from 'vitest'
import { RENDER_SCALE, createRenderScale, minScaleFor } from '../src/app/renderScale'

const HZ120 = 1000 / 120
const HZ60 = 1000 / 60

/**
 * Play `seconds` on a screen with `refreshMs` between refreshes. `lateShare`
 * says what share of frames miss a refresh at the scale in use (the stand-in
 * for the graphics chip). Returns each change of scale with the second it came.
 */
function play(
  scaler: ReturnType<typeof createRenderScale>,
  seconds: number,
  lateShare: (scale: number, t: number) => number,
  refreshMs = HZ120,
  playing = true,
) {
  const changes: { t: number; scale: number }[] = []
  let owed = 0
  for (let t = 0; t < seconds; ) {
    owed += lateShare(scaler.scale, t)
    const lateFrame = owed >= 1
    if (lateFrame) owed -= 1
    const frameMs = lateFrame ? refreshMs * 2 : refreshMs
    t += frameMs / 1000
    const next = scaler.sample(frameMs, playing)
    if (next !== null) changes.push({ t: Math.round(t), scale: Number(next.toFixed(4)) })
  }
  return changes
}

const STEP = RENDER_SCALE.step
const twoDown = Number((STEP * STEP).toFixed(4))

describe('render scale (Auto holds the refresh rate)', () => {
  it('leaves a game that holds its refresh rate alone, at 120 Hz and at 60 Hz', () => {
    expect(play(createRenderScale(), 120, () => 0)).toEqual([])
    expect(play(createRenderScale(), 120, () => 0, HZ60)).toEqual([])
  })

  it('steps the resolution down until the late frames stop (the M1 Max on High)', () => {
    // 2x: 38% of frames late. 1.7x: 17%. 1.45x and under: none.
    const chip = (scale: number) => (scale > 0.9 ? 0.38 : scale > 0.8 ? 0.17 : 0)
    const scaler = createRenderScale()
    const changes = play(scaler, 15, chip)
    expect(changes.map((c) => c.scale)).toEqual([STEP, twoDown])
    expect(changes.at(-1)!.t).toBeLessThanOrEqual(7)
    expect(scaler.scale).toBeCloseTo(twoDown)
  })

  it('never goes under its floor', () => {
    const scaler = createRenderScale({ minScale: 0.75 })
    // Each step helps, but never enough.
    play(scaler, 60, (scale) => scale - 0.5)
    expect(scaler.scale).toBeCloseTo(0.75)
  })

  it('takes a step down back when it did not help, and waits before lowering again', () => {
    // A busy processor: half the frames are late whatever the resolution.
    const scaler = createRenderScale()
    const changes = play(scaler, 40, () => 0.5)
    expect(changes.map((c) => c.scale)).toEqual([STEP, 1])
    expect(scaler.scale).toBe(1)
    // After the hold it may look once more, and takes that back too.
    const later = play(scaler, 60, () => 0.5)
    expect(later.map((c) => c.scale)).toEqual([STEP, 1])
  })

  it('tries one step back up after a clean spell, and waits twice as long after a try that fails', () => {
    const chip = (scale: number) => (scale > 0.9 ? 0.38 : scale > 0.8 ? 0.17 : 0)
    const scaler = createRenderScale()
    const changes = play(scaler, 200, chip).slice(2)
    // Up, back down; then the same again, further apart each time.
    expect(changes.map((c) => c.scale)).toEqual([STEP, twoDown, STEP, twoDown, STEP, twoDown])
    const tries = changes.filter((c) => c.scale === STEP).map((c) => c.t)
    expect(tries[1] - tries[0]).toBeGreaterThan(tries[0] - 7)
    expect(tries[2] - tries[1]).toBeGreaterThan((tries[1] - tries[0]) * 1.5)
  })

  it('goes back to full resolution when the scene gets lighter', () => {
    const scaler = createRenderScale()
    play(scaler, 15, (scale) => (scale > 0.9 ? 0.3 : 0))
    expect(scaler.scale).toBeCloseTo(STEP)
    const changes = play(scaler, 60, () => 0)
    expect(changes.map((c) => c.scale)).toEqual([1])
  })

  it('does not judge menus, pauses and lift rides', () => {
    const scaler = createRenderScale()
    expect(play(scaler, 60, () => 0.5, HZ120, false)).toEqual([])
  })

  it('learns the refresh rate from the menus, then judges play against it', () => {
    const scaler = createRenderScale()
    // The title screen runs at 120 Hz; play then runs at a steady 60 on the same screen.
    play(scaler, 5, () => 0, HZ120, false)
    // Every frame is two refreshes long: an even 60, which is left alone once the recent frames say so.
    const changes = play(scaler, 60, () => 0, HZ60)
    expect(changes.length).toBeLessThanOrEqual(2)
    expect(scaler.scale).toBe(1)
  })

  it('ignores stalls and hidden-tab gaps', () => {
    const scaler = createRenderScale()
    for (let n = 0; n < 2000; n++) expect(scaler.sample(n % 2 ? 400 : HZ120, true)).toBeNull()
    expect(scaler.sample(0, true)).toBeNull()
    expect(scaler.sample(Number.NaN, true)).toBeNull()
  })

  it('changes nothing when the floor is the full resolution', () => {
    const scaler = createRenderScale({ minScale: 1 })
    expect(play(scaler, 60, () => 0.5)).toEqual([])
  })
})

describe('minScaleFor', () => {
  it('keeps at least 0.6 of the base and one device pixel per CSS pixel', () => {
    expect(minScaleFor(2)).toBeCloseTo(0.6)
    expect(minScaleFor(1.75)).toBeCloseTo(0.6)
    expect(minScaleFor(1.5)).toBeCloseTo(1 / 1.5)
    expect(minScaleFor(1.25)).toBeCloseTo(0.8)
  })
  it('leaves a 1x screen, and a resolution already cut below it, alone', () => {
    expect(minScaleFor(1)).toBe(1)
    expect(minScaleFor(0.84)).toBe(1)
    expect(minScaleFor(Number.NaN)).toBe(1)
  })
})
