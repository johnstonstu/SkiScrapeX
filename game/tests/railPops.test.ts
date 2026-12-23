import { describe, expect, it } from 'vitest'
import { FIXED_DT, createSkiState, createSteadySlope, stepSkier, type SkiInput, type SkiState, type TrickEvent } from '../src/sim'
import { FREESTYLE, newPressState, railLineName, railLinePoints, railSpinTarget, newRailLine, type RailState } from '../src/sim/freestyle'
import { railLength, type Rail } from '../src/sim/rails'
import { buildParkOverlay, FEATURES, footprintOf, type PlacedFeature } from '../src/world/park'

/**
 * Stu (2026-12-01), in the terrain park: "press A to jump off the rail and then turn forwards
 * again", no crashing after you leave a rail sideways, switch-ups by popping on the rail, and
 * "2 pretzel 2". The rider below approaches a park rail like a player: lined up, crouching (A
 * held) and pushing the stick to wind up, letting go to pop.
 */

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const deg = (a: number) => (a * 180) / Math.PI

interface Pop {
  /** Metres along the rail to let go at; negative counts back from the end. */
  at: number
  /** Stick pushed while crouched: -1 left, 1 right, 0 none. */
  dir: number
  /** Seconds the stick is held before letting go (0.05 a tap, 0.3 a full wind-up). */
  wind: number
  /** Balance input held from before the crouch to release. */
  balance?: number
}

interface Plan {
  id: string
  pitch?: number
  kmh?: number
  /** A spin on: crouch on the take-on, push `dir` for `wind` seconds, let go `release` metres before the rail. */
  on?: { dir: number; wind: number; release?: number }
  pops?: Pop[]
  /** Hold the stick this way on the rail instead of balancing (to fall off). */
  lean?: number
  /** Off the rail, steer toward forward in the air as a player trying to face down the hill again. */
  airSteer?: boolean
  /** Trick input first pressed in the air after the pop. */
  lateDir?: number
  /** ...this many seconds after it (default controls). */
  lateAt?: number
  channel?: 'body' | 'trick'
  steerScale?: number
}

interface Ride {
  rail: Rail
  /** Each catch: metres along and how the skis sat (degrees off the rail, slides signed). */
  catches: { s: number; style: RailState['style']; offset: number }[]
  trick: TrickEvent | null
  crashed: boolean
  /** Back on the snow: skis off the direction of travel (degrees), and riding switch. */
  offTravel: number
  ridingSwitch: boolean
  popYaw: number
  state: SkiState
}

function ride(plan: Plan): Ride {
  const pitch = plan.pitch ?? 10
  const slope = createSteadySlope(pitch, { width: 400, depth: 3000 })
  const heightAt = (x: number, z: number) => slope.sampleTerrain(x, z)?.height ?? Number.NaN
  const spec = FEATURES[plan.id]
  const feature: PlacedFeature = { spec, x: 200, z: 200, dirX: 0, dirZ: 1, footprint: footprintOf(spec), halfWidth: 5 }
  const park = buildParkOverlay([feature], slope.sampleTerrain, heightAt)
  const rail = park.rails[0]
  const length = railLength(rail)
  const startZ = rail.points[0].z
  const s = createSkiState({ x: 200, z: startZ - 14, heading: 0 })
  s.y = park.sampleTerrain(200, startZ - 14)!.height
  const v = (plan.kmh ?? 25) / 3.6
  const a = (pitch * Math.PI) / 180
  s.vz = Math.cos(a) * v
  s.vy = -Math.sin(a) * v
  s.speed = v
  const catches: Ride['catches'] = []
  let popIndex = 0
  let wasOn = false
  let landedFor = -1
  let trick: TrickEvent | null = null
  let crashed = false
  let popYaw = 0
  for (let t = 0; t < 8; t += FIXED_DT) {
    const input: SkiInput = { steer: 0, brake: 0, tuck: false }
    if (plan.channel === 'body') input.spin = 0
    if (plan.channel === 'trick') {
      input.feel = 'arcade'
      input.airScheme = 'hold'
      input.trick = { x: 0, y: 0 }
    }
    if (s.rail) {
      // Balance as a player would, then crouch, wind up and let go at each pop.
      input.steer = plan.lean ?? Math.max(-1, Math.min(1, -(1.5 * s.rail.balance + 0.4 * s.rail.balanceRate)))
      const next = plan.pops?.[popIndex]
      if (next) {
        const at = next.at < 0 ? length + next.at : next.at
        const speed = Math.abs(s.rail.vs)
        if (next.balance !== undefined && s.rail.s >= at - (next.wind + 0.16) * speed) input.steer = next.balance
        if (s.rail.s >= at) popIndex++
        else if (s.rail.s >= at - (next.wind + 0.08) * speed) {
          input.jump = true
          if (next.dir && s.rail.s >= at - next.wind * speed) {
            if (input.trick) input.trick.x = next.dir * 0.6
            else if (input.spin !== undefined) input.spin = next.dir * 0.6
            else input.steer = next.dir
          }
        }
      }
    } else if (s.grounded && plan.on && !s.railLine) {
      const d = startZ - s.z
      const release = plan.on.release ?? 0.3
      if (d > release && d <= release + (plan.on.wind + 0.1) * v) {
        input.jump = true
        if (plan.on.dir && d <= release + plan.on.wind * v) {
          if (input.trick) input.trick.x = plan.on.dir * 0.6
          else input.steer = plan.on.dir
        }
      }
    } else if (plan.lateDir && input.trick && s.air?.rail?.kind === 'pop') {
      input.trick.x = plan.lateDir
    } else if (plan.lateDir && plan.channel === undefined && s.air?.rail?.kind === 'pop') {
      input.feel = 'arcade'
      if (s.air.time >= (plan.lateAt ?? 0.05)) input.steer = plan.lateDir
    } else if (plan.airSteer && catches.length && !s.grounded) {
      const off = wrap(Math.atan2(-s.vx, s.vz) - s.heading)
      input.steer = Math.abs(off) > 0.15 ? Math.sign(off) : 0
    }
    if (plan.steerScale !== undefined) {
      input.railSteer = input.steer
      input.steer *= plan.steerScale
    }
    stepSkier(s, input, park.sampleTerrain, FIXED_DT, { rails: park.rails })
    if (s.air?.rail?.kind === 'pop') popYaw = Math.max(popYaw, Math.abs(deg(s.air.spin)))
    if (s.rail && !wasOn) catches.push({ s: s.rail.s, style: s.rail.style, offset: Math.round(deg(s.rail.headingOffset)) })
    wasOn = Boolean(s.rail)
    if (s.trick && s.trick !== trick && s.trick.kind === 'rail') trick = s.trick
    if (s.crashed > 0) {
      crashed = true
      break
    }
    // Settled back on the snow after the rail trick scored.
    if (trick && s.grounded && !s.rail) {
      if (landedFor < 0) landedFor = t
      if (t - landedFor > 0.3) break
    }
  }
  const travel = Math.atan2(-s.vx, s.vz)
  return { rail, catches, trick, crashed, offTravel: Math.abs(deg(wrap(s.heading - travel))), ridingSwitch: s.ridingSwitch, popYaw, state: s }
}

const RAILS = ['rail', 'box', 'downRail', 'flatDownRail']

describe('leaving a rail', () => {
  it('rides off the end of a slide facing forward again, never sideways into a crash', () => {
    for (const id of RAILS) {
      for (const dir of [-1, 1]) {
        const r = ride({ id, on: { dir, wind: 0.05 } })
        expect(r.catches[0]?.style, id).toBe('slide')
        expect(r.crashed, id).toBe(false)
        expect(r.trick?.grade, id).toBe('clean')
        expect(r.offTravel, id).toBeLessThan(10)
        expect(r.ridingSwitch, id).toBe(false)
      }
    }
  })

  it('pops off the end of a slide (A, no direction) and turns forward', () => {
    for (const id of RAILS) {
      const r = ride({ id, on: { dir: 1, wind: 0.05 }, pops: [{ at: -0.5, dir: 0, wind: 0 }] })
      expect(r.crashed, id).toBe(false)
      expect(r.offTravel, id).toBeLessThan(10)
      expect(r.ridingSwitch, id).toBe(false)
    }
  })

  it('pops off a slide and steers for forward in the air: the short turn, not on round to switch', () => {
    // Only the crouched wind-up sizes the spin, so holding the stick in the air does not add a half turn.
    for (const id of RAILS) {
      for (const dir of [-1, 1]) {
        const r = ride({ id, on: { dir, wind: 0.05 }, pops: [{ at: -0.5, dir: 0, wind: 0 }], airSteer: true })
        expect(r.crashed, id).toBe(false)
        expect(r.offTravel, id).toBeLessThan(10)
        expect(r.ridingSwitch, id).toBe(false)
      }
    }
  })

  it('slips off the side of a rail and lands on its feet, scored as slipped', () => {
    for (const id of ['rail', 'downRail']) {
      for (const lean of [-1, 1]) {
        const r = ride({ id, lean })
        expect(r.crashed, id).toBe(false)
        expect(r.offTravel, id).toBeLessThan(10)
        expect(r.trick?.slipped, id).toBe(true)
        expect(r.trick?.name, id).toMatch(/\(slipped off\)$/)
      }
    }
  })

  it('spins 180 off the end to land switch, and 360 to land forward', () => {
    for (const id of ['rail', 'box', 'downRail']) {
      const half = ride({ id, pops: [{ at: -1, dir: -1, wind: 0.05 }] })
      expect(half.trick?.name, id).toBe(`50-50 ${id === 'box' ? 'Box' : 'Rail'}, 180 Out`)
      expect(half.ridingSwitch, id).toBe(true)
      const full = ride({ id, pops: [{ at: -1, dir: -1, wind: 0.3 }] })
      expect(full.trick?.name, id).toBe(`50-50 ${id === 'box' ? 'Box' : 'Rail'}, 360 Out`)
      expect(full.ridingSwitch, id).toBe(false)
      expect(full.trick!.points).toBeGreaterThan(half.trick!.points)
      for (const r of [half, full]) {
        expect(r.crashed, id).toBe(false)
        expect(Math.min(r.offTravel, 180 - r.offTravel), id).toBeLessThan(10)
      }
    }
  })
})

describe('popping on a rail', () => {
  it('keeps a straight pop straight when the trick stick is first pressed in the air', () => {
    const r = ride({ id: 'rail', channel: 'trick', lateDir: 1, pops: [{ at: 3, dir: 0, wind: 0.08 }] })
    expect(r.catches.map((c) => c.offset)).toEqual([0, 0])
    expect(r.popYaw).toBeLessThan(2)
    expect(r.trick?.name).toBe('50-50 Rail')
  })

  it('default controls: a direction pressed just after popping off the end still spins out, a later one does not', () => {
    for (const lateDir of [-1, 1]) {
      const off = (lateAt: number) => ride({ id: 'rail', lateDir, lateAt, pops: [{ at: -0.5, dir: 0, wind: 0.08 }] })
      const soon = off(0.06)
      expect(soon.crashed).toBe(false)
      expect(soon.trick?.name).toBe('50-50 Rail, 180 Out')
      expect(off(0.25).trick?.name).toBe('50-50 Rail')
    }
  })

  it('keeps its heading and plain ride score when a strong balance input carries through a hop', () => {
    for (const channel of [undefined, 'body', 'trick'] as const) {
      const plain = ride({ id: 'rail', channel, pops: [{ at: 3, dir: 0, wind: 0.08, balance: 0 }] })
      const leaning = ride({ id: 'rail', channel, pops: [{ at: 3, dir: 0, wind: 0.08, balance: 0.97 }] })
      expect(leaning.catches.map((c) => c.offset), channel).toEqual([0, 0])
      expect(leaning.popYaw, channel).toBeLessThan(2)
      expect(leaning.trick?.name, channel).toBe('50-50 Rail')
      expect(leaning.trick?.grade, channel).toBe('clean')
      expect(leaning.trick!.points, channel).toBeLessThan(plain.trick!.points + 20)
    }
  })

  it('turns and scores a deliberate throw while leaving steering sensitivity and separate balance available', () => {
    for (const channel of [undefined, 'body', 'trick'] as const) {
      for (const dir of [-1, 1]) {
        const setup = { id: 'rail', channel, steerScale: 0.5 }
        const pop = { at: 3, wind: 0.08, balance: dir * 0.55 }
        const plain = ride({ ...setup, pops: [{ ...pop, dir: 0 }] })
        const thrown = ride({ ...setup, pops: [{ ...pop, dir }] })
        expect(thrown.catches.map((c) => c.offset), channel).toEqual([0, 90 * dir])
        expect(thrown.trick?.name, channel).toBe('50-50 Rail, Switch-Up')
        expect(thrown.trick?.grade, channel).toBe('clean')
        expect(thrown.trick!.points, channel).toBeGreaterThan(plain.trick!.points + 150)
      }
    }
  })

  it('switches up with rail left: a tap turns a quarter, a held push half a turn', () => {
    for (const id of RAILS) {
      const tap = ride({ id, pops: [{ at: 3, dir: 1, wind: 0.05 }] })
      expect(tap.catches.map((c) => c.style), id).toEqual(['5050', 'slide'])
      expect(tap.catches[1].offset, id).toBe(90)
      expect(tap.trick?.name, id).toMatch(/, Switch-Up$/)
      const half = ride({ id, pops: [{ at: 3, dir: 1, wind: 0.3 }] })
      expect(half.catches.map((c) => c.style), id).toEqual(['5050', '5050'])
      expect(half.catches[1].offset, id).toBe(180)
      expect(half.trick?.name, id).toMatch(/, 180 Switch-Up$/)
      // Rode off the end switch, so down on the snow switch.
      expect(half.ridingSwitch, id).toBe(true)
      for (const r of [tap, half]) expect(r.crashed, id).toBe(false)
    }
  })

  it('names a half turn from a slide by the way it faces: frontswap through forward, backswap through switch', () => {
    for (const id of ['rail', 'downRail', 'flatDownRail']) {
      // Skis turned right: on round to the right faces up the rail (back), to the left down it (front).
      const back = ride({ id, on: { dir: 1, wind: 0.05 }, pops: [{ at: 4, dir: 1, wind: 0.3 }] })
      const front = ride({ id, on: { dir: 1, wind: 0.05 }, pops: [{ at: 4, dir: -1, wind: 0.3 }] })
      expect(back.trick?.name, id).toBe('Slide Rail, Backswap')
      expect(front.trick?.name, id).toBe('Slide Rail, Frontswap')
      for (const r of [back, front]) {
        expect(r.catches.map((c) => c.offset), id).toEqual([90, -90])
        expect(r.crashed, id).toBe(false)
        expect(r.offTravel, id).toBeLessThan(10)
      }
    }
  })

  it('keeps you on the rail while you crouch and wind up', () => {
    // Crouched, the stick past half winds up instead of leaning you off: half a second pushed hard.
    const r = ride({ id: 'rail', pops: [{ at: 6, dir: 1, wind: 0.5 }] })
    expect(r.catches.length).toBe(2)
    expect(r.trick?.slipped).toBeFalsy()
  })

  it('pops no higher than the spin needs, so the catch comes soon after', () => {
    const tap = ride({ id: 'rail', pops: [{ at: 3, dir: 1, wind: 0.05 }] })
    const half = ride({ id: 'rail', pops: [{ at: 3, dir: 1, wind: 0.3 }] })
    expect(tap.catches[1].s - 3).toBeLessThan(2.2)
    expect(half.catches[1].s).toBeGreaterThan(tap.catches[1].s)
  })
})

describe('spinning onto a rail', () => {
  it('takes the rail spin-on from the trick stick with separate steering', () => {
    const r = ride({ id: 'rail', channel: 'trick', on: { dir: 1, wind: 0.05 } })
    expect(r.catches[0]).toMatchObject({ style: 'slide', offset: 90 })
    expect(r.trick?.grade).toBe('clean')
  })

  it('spins 90 on with a tap and 270 on with a held push, from either side', () => {
    for (const id of RAILS) {
      for (const dir of [-1, 1]) {
        const quarter = ride({ id, on: { dir, wind: 0.05 } })
        expect(quarter.catches[0], id).toMatchObject({ style: 'slide', offset: 90 * dir })
        expect(quarter.trick?.name, id).toBe(`Slide ${id === 'box' ? 'Box' : 'Rail'}`)
        const three = ride({ id, on: { dir, wind: 0.3 } })
        // Three quarters round: the skis sit the other way across the rail.
        expect(three.catches[0], id).toMatchObject({ style: 'slide', offset: -90 * dir })
        expect(three.trick?.name, id).toBe(`270 On Slide ${id === 'box' ? 'Box' : 'Rail'}`)
        expect(three.trick!.points).toBeGreaterThan(quarter.trick!.points)
        // Spun on early enough to have most of the rail to slide.
        expect(quarter.catches[0].s, id).toBeLessThan(2.5)
        expect(three.catches[0].s, id).toBeLessThan(railLength(three.rail) / 2)
      }
    }
  })

  it('still pops onto the rail when jump is let go just after the take-on throws you up', () => {
    // The take-on's lip lifts the skis a few centimetres before the rail: let go there.
    const r = ride({ id: 'rail', on: { dir: 1, wind: 0.05, release: 0.42 } })
    expect(r.catches[0]).toMatchObject({ style: 'slide', offset: 90 })
  })

  it('winds up on the take-on without steering off the line', () => {
    const r = ride({ id: 'rail', on: { dir: 1, wind: 0.6 } })
    expect(r.catches.length).toBeGreaterThan(0)
    expect(Math.abs(r.state.x - 200)).toBeLessThan(0.5)
  })

  it('does 2 pretzel 2: 270 on, then the other way round 270 off, landing forward', () => {
    for (const id of RAILS) {
      for (const dir of [-1, 1]) {
        const r = ride({ id, on: { dir, wind: 0.3 }, pops: [{ at: -1.4, dir: -dir, wind: 0.3 }] })
        expect(r.trick?.name, `${id} ${dir}`).toBe(`2 Pretzel 2 ${id === 'box' ? 'Box' : 'Rail'}`)
        expect(r.crashed).toBe(false)
        expect(r.offTravel).toBeLessThan(10)
        expect(r.ridingSwitch).toBe(false)
        expect(r.trick!.points).toBeGreaterThan(1000)
      }
    }
  })
})

describe('rail spin stops', () => {
  const q = Math.PI / 2
  it('stops a 50-50 pop on the rail at each quarter, and on the snow only at half turns', () => {
    expect(railSpinTarget(0, 1, false, true, false, 1)).toBeCloseTo(q)
    expect(railSpinTarget(0, 1, true, true, false, 1)).toBeCloseTo(2 * q)
    expect(railSpinTarget(0, -1, false, false, false, 1)).toBeCloseTo(-2 * q)
    expect(railSpinTarget(0, -1, true, false, false, 1)).toBeCloseTo(-4 * q)
    expect(railSpinTarget(0, 0, false, false, false, 1)).toBeCloseTo(0)
  })

  it('spins onto a rail into a slide only: 90 or 270', () => {
    expect(railSpinTarget(0, 1, false, true, true, 1)).toBeCloseTo(q)
    expect(railSpinTarget(0, 1, true, true, true, 1)).toBeCloseTo(3 * q)
    expect(railSpinTarget(0, 0, false, true, true, 1)).toBeCloseTo(0)
  })

  it('turns a slide the short way to forward with no direction, and lines up a skewed one exactly', () => {
    expect(railSpinTarget(q, 0, false, false, false, 1)).toBeCloseTo(-q)
    expect(railSpinTarget(-q, 0, false, false, false, 1)).toBeCloseTo(q)
    expect(railSpinTarget(q + 0.2, 0, false, false, false, 1)).toBeCloseTo(-q - 0.2)
    // A slide's exits with a direction: 90 to forward or 270 past it the other way.
    expect(railSpinTarget(q, 1, false, false, false, 1)).toBeCloseTo(q)
    expect(railSpinTarget(q, -1, true, false, false, 1)).toBeCloseTo(-3 * q)
  })

  it('falls back to the stop before when there is not the air for it', () => {
    const short = 3 * q / FREESTYLE.railSpinRateMax
    expect(railSpinTarget(0, 1, true, true, true, short)).toBeCloseTo(q)
    expect(railSpinTarget(0, 1, true, true, true, short + FREESTYLE.railSpinEarly + 0.01)).toBeCloseTo(3 * q)
    // Part of the way round already: only what is left counts against the time.
    expect(railSpinTarget(0, 1, true, true, true, 0.25, 2 * q)).toBeCloseTo(3 * q)
  })
})

describe('rail trick names and points', () => {
  const rail: Rail = { id: 'r', kind: 'rail', width: 0.08, points: [{ x: 0, y: 1, z: 0 }, { x: 0, y: 1, z: 10 }] }
  const box: Rail = { ...rail, kind: 'box', width: 0.5 }
  const caught = (on: Rail, style: RailState['style'] = 'slide'): RailState => ({
    rail: on, s: 1, vs: 7, balance: 0, balanceRate: 0, style, headingOffset: style === 'slide' ? Math.PI / 2 : 0, entrySpeed: 7, metres: 0, ...newPressState(true),
  })

  it('reads a spin on, switch-ups and a spin out in the order they happened', () => {
    const line = newRailLine(caught(rail), 3)
    line.ups.push({ turn: -2, side: 'front' })
    line.lastTurn = -1
    expect(railLineName(line, 3)).toBe('270 On Slide Rail, Frontswap, Pretzel 270 Out')
    expect(railLineName(line, -3)).toBe('270 On Slide Rail, Frontswap, 270 Out')
  })

  it('calls 270 on and the other way 270 off "2 Pretzel 2"', () => {
    const line = newRailLine(caught(box), -3)
    expect(railLineName(line, 3)).toBe('2 Pretzel 2 Box')
    expect(railLineName(line, -3)).toBe('270 On Slide Box, 270 Out')
    expect(railLinePoints(line, 3)).toBeGreaterThan(railLinePoints(line, -3))
  })

  it('scores a plain 50-50 as before, and more for every spin', () => {
    const plain = newRailLine(caught(rail, '5050'))
    plain.metres = 8
    expect(railLineName(plain)).toBe('50-50 Rail')
    expect(railLinePoints(plain)).toBe(150 + 60 * 8)
    const spun = { ...plain, ups: [{ turn: 1, side: null }] }
    expect(railLineName(spun, 2, true)).toBe('50-50 Rail, Switch-Up, 180 Out')
    expect(railLinePoints(spun, 2, true)).toBeGreaterThan(railLinePoints(plain))
    expect(railLinePoints({ ...plain, fell: true })).toBeLessThan(railLinePoints(plain) / 2)
  })
})
