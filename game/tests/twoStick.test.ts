import { describe, expect, it } from 'vitest'
import { FLICK, createTwoStick, type Sticks } from '../src/player/twoStick'
import { LEGS } from '../src/sim/legs'

/** Two-stick skis: reading the controller's two sticks as two skis, and flicked pops. */
const centred: Sticks = { lx: 0, ly: 0, rx: 0, ry: 0 }
/** Both sticks at the same fore (+ up, which the pad reports as -y) and sideways. */
const both = (fore: number, side = 0): Sticks => ({ lx: side, ly: -fore, rx: side, ry: -fore })

/** Feed a timeline of stick positions at 60 frames a second; returns every read. */
function run(timeline: (t: number) => Sticks, seconds: number) {
  const reader = createTwoStick()
  const reads: { t: number; read: ReturnType<typeof reader.read> }[] = []
  for (let t = 0; t < seconds; t += 1 / 60) reads.push({ t, read: reader.read(timeline(t), t) })
  return { reader, reads }
}

describe('two-stick skis: the sticks', () => {
  it('each stick is one ski, and together they steer like one stick', () => {
    const reader = createTwoStick()
    const read = reader.read({ lx: 0.6, ly: -0.2, rx: 0.4, ry: 0.2 }, 0)
    expect(read.legs.tip).toEqual([0.6, 0.4])
    expect(read.legs.fore).toEqual([0.2, -0.2])
    expect(read.steer).toBeCloseTo(0.5)
    expect(read.fore).toBeCloseTo(0)
    // Steering sensitivity scales the sideways, as it does for one stick.
    expect(reader.read({ lx: 0.5, ly: 0, rx: 0.5, ry: 0 }, 0.02, 1.5).steer).toBeCloseTo(0.75)
    // Up and down past the dead band flip in the air; both up presses and never tucks (the tuck is on a button).
    expect(reader.read(both(0.3), 0.04).pitch).toBe(0)
    expect(reader.read(both(0.8), 0.06)).toMatchObject({ tuck: false })
  })

  it('a flick down then up pops an ollie, held long enough for a frame with no physics step', () => {
    const { reads } = run((t) => both(t < 0.3 ? -0.9 : t < 0.36 ? -0.9 + ((t - 0.3) / 0.06) * 1.6 : 0.7), 0.6)
    const loaded = reads.filter((r) => r.read.jump)
    expect(loaded[0].t).toBeLessThan(0.02)
    const popped = reads.filter((r) => r.read.legs.pop)
    expect(popped.length).toBeGreaterThan(1)
    expect(popped.every((r) => r.read.legs.pop === 'ollie' && !r.read.jump)).toBe(true)
    expect(popped[popped.length - 1].t - popped[0].t).toBeLessThanOrEqual(FLICK.hold + 1e-9)
  })

  it('a flick up then down pops a nollie', () => {
    const { reads } = run((t) => both(t < 0.3 ? 0.9 : t < 0.36 ? 0.9 - ((t - 0.3) / 0.06) * 1.6 : -0.7), 0.6)
    expect(reads.some((r) => r.read.legs.pop === 'nollie')).toBe(true)
  })

  it('easing back slowly, or letting the sticks spring back, stands up without a pop', () => {
    const slow = run((t) => both(t < 0.3 ? -0.9 : t < 0.9 ? -0.9 + ((t - 0.3) / 0.6) * 1.6 : 0.7), 1.2)
    expect(slow.reads.some((r) => r.read.legs.pop)).toBe(false)
    expect(slow.reads.some((r) => r.read.noPop)).toBe(true)
    const letGo = run((t) => both(t < 0.3 ? -0.9 : 0), 0.8)
    expect(letGo.reads.some((r) => r.read.legs.pop)).toBe(false)
    const stood = letGo.reads.filter((r) => r.read.noPop)
    expect(stood.length).toBeGreaterThan(0)
    // The crouch is held through the window, then let go as a stand-up.
    expect(letGo.reads.find((r) => r.t > 0.32 && r.t < 0.3 + FLICK.window)!.read.jump).toBe(true)
  })

  it('only the tails load crouches: weight on the tips stays standing and a nollie pops from the flick', () => {
    const { reads } = run((t) => (t < 0.3 ? both(0.9) : both(-0.8)), 0.6)
    expect(reads.some((r) => r.read.jump)).toBe(false)
    expect(reads.some((r) => r.read.legs.pop === 'nollie')).toBe(true)
  })

  it('after a pop the sticks must come back before the next load', () => {
    // Flick up and hold up: no second load (it would read as a nollie) until the sticks centre.
    const { reads } = run((t) => both(t < 0.3 ? -0.9 : t < 0.36 ? -0.9 + ((t - 0.3) / 0.06) * 1.6 : t < 1 ? 0.9 : t < 1.2 ? 0 : -0.9), 1.5)
    expect(reads.filter((r) => r.t > 0.5 && r.t < 1).some((r) => r.read.jump || r.read.legs.pop)).toBe(false)
    expect(reads.filter((r) => r.t > 1.25).some((r) => r.read.jump)).toBe(true)
  })

  it('a flick swung sideways throws a spin that way; a straight one does not', () => {
    // Down-left to up-right in one movement of both thumbs.
    const diagonal = run((t) => both(t < 0.3 ? -0.9 : t < 0.36 ? -0.9 + ((t - 0.3) / 0.06) * 1.6 : 0.7, t < 0.3 ? -0.4 : t < 0.36 ? -0.4 + ((t - 0.3) / 0.06) * 1.0 : 0.6), 0.6)
    const thrown = diagonal.reads.find((r) => r.read.legs.pop)!
    expect(thrown.read.legs.throw).toBeGreaterThan(0.9)
    const straight = run((t) => both(t < 0.3 ? -0.9 : t < 0.36 ? -0.9 + ((t - 0.3) / 0.06) * 1.6 : 0.7, 0.6), 0.6)
    expect(straight.reads.find((r) => r.read.legs.pop)!.read.legs.throw).toBeUndefined()
  })

  it('the readout knows which end is loaded; reset forgets it', () => {
    const reader = createTwoStick()
    reader.read(both(-0.9), 0)
    expect(reader.loaded).toBe('tails')
    reader.reset()
    expect(reader.loaded).toBeNull()
    reader.read(both(0.9), 0.1)
    expect(reader.loaded).toBe('tips')
  })

  it('loads on the same line as a press, so a held press is a pop waiting to be flicked', () => {
    expect(FLICK.load).toBe(LEGS.pressLevel)
  })
  it('the weight moved from tips to tails through a carve is not a flick', () => {
    // Hard right the whole way, forward then quickly back: stands up, no pop.
    const carve = run((t) => (t < 0.3 ? both(0.8, 0.8) : both(-0.8, 0.8)), 0.6)
    expect(carve.reads.some((r) => r.read.legs.pop)).toBe(false)
    expect(carve.reads.some((r) => r.read.noPop)).toBe(true)
    // The same move going straight is a nollie.
    const straight = run((t) => (t < 0.3 ? both(0.8) : both(-0.8)), 0.6)
    expect(straight.reads.some((r) => r.read.legs.pop === 'nollie')).toBe(true)
  })
})
