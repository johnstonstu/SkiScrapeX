import { describe, expect, it } from 'vitest'
import { FIXED_DT, createSkiState, createSteadySlope, stepSkier, type SkiInput } from '../src/sim'
import { RAIL_FEEL, captureRail, enterRail, newAir, railCatchAt, stepRail, stepRotation, tryCaptureRail } from '../src/sim/freestyle'
import { railLength, type Rail } from '../src/sim/rails'
import { createTwoStick } from '../src/player/twoStick'
import { buildParkOverlay, FEATURES, footprintOf, type PlacedFeature } from '../src/world/park'

/**
 * Stu (2026-12-02): rails should react to "the angle and stuff that you're riding onto them",
 * you should "find your balance point pretty easily", and not "clunk right onto the middle of
 * it, no matter what you go to it from"; smoother on and off for skier and snowboarder (one sim).
 * Regular controls are the forgiving 'arcade' feel, steer + body the touchier 'sim'.
 */

type Driver = 'hands-off' | 'balance'
type Feel = 'arcade' | 'sim'

/** Ride straight at a park rail, `offset` metres right of its line at its start (right is -X), heading `angleDeg` to the right. */
function ride(offset: number, angleDeg: number, driver: Driver, feel: Feel, id = 'rail') {
  const pitch = 10
  const slope = createSteadySlope(pitch, { width: 400, depth: 3000 })
  const heightAt = (x: number, z: number) => slope.sampleTerrain(x, z)?.height ?? Number.NaN
  const spec = FEATURES[id]
  const feature: PlacedFeature = { spec, x: 200, z: 200, dirX: 0, dirZ: 1, footprint: footprintOf(spec), halfWidth: 5 }
  const park = buildParkOverlay([feature], slope.sampleTerrain, heightAt)
  const rail = park.rails[0]
  const startZ = rail.points[0].z
  const a = (angleDeg * Math.PI) / 180
  const back = 14
  const x0 = 200 - offset + Math.tan(a) * back
  const s = createSkiState({ x: x0, z: startZ - back, heading: a })
  s.y = park.sampleTerrain(x0, startZ - back)!.height
  const v = 25 / 3.6
  const p = (pitch * Math.PI) / 180
  s.vz = Math.cos(p) * v * Math.cos(a)
  s.vx = -Math.sin(a) * v
  s.vy = -Math.sin(p) * v
  s.speed = v
  let caught = false
  let snap = 0
  let b0 = 0
  let rate0 = 0
  let onFor = 0
  let settledAt = -1
  let metres = 0
  let exitAcross = 0
  let px = s.x
  let pz = s.z
  for (let t = 0; t < 6; t += FIXED_DT) {
    const input: SkiInput = { steer: 0, brake: 0, tuck: false }
    if (s.rail && driver === 'balance') input.steer = Math.max(-1, Math.min(1, -(1.5 * s.rail.balance + 0.4 * s.rail.balanceRate)))
    const balanceBefore = s.rail?.balance ?? 0
    stepSkier(s, input, park.sampleTerrain, FIXED_DT, { rails: park.rails, feel })
    if (s.rail && !caught) {
      caught = true
      b0 = s.rail.balance
      rate0 = s.rail.balanceRate
    }
    if (s.rail) {
      onFor += FIXED_DT
      metres = s.rail.metres
      if (settledAt < 0 && onFor > 0.05 && Math.abs(s.rail.balance) < 0.1 && Math.abs(s.rail.balanceRate) < 0.3) settledAt = onFor
    }
    // Sideways jump this step beyond the ride itself.
    if (caught) snap = Math.max(snap, Math.hypot(s.x - px, s.z - pz) - Math.hypot(s.vx, s.vz) * FIXED_DT)
    if (caught && !s.rail) {
      exitAcross = -s.vx * Math.sign(balanceBefore || 1)
      break
    }
    px = s.x
    pz = s.z
  }
  return { caught, snap, b0, rate0, settledAt, rodeToEnd: metres >= railLength(rail) - 0.6, exitAcross }
}

const ENTRIES: [number, number][] = [
  [0, 0],
  [0.4, 0],
  [-0.5, 0],
  [0, 15],
  [0.3, 25],
  [-0.3, -25],
  [0.6, 35],
]

describe('rail entries', () => {
  const flatRail: Rail = { id: 'flat', kind: 'rail', width: 0.08, points: [{ x: 200, y: 1, z: 100 }, { x: 200, y: 1, z: 110 }] }

  it('keeps position, velocity and heading continuous as an air meets a rail', () => {
    const slope = createSteadySlope(0, { width: 400, depth: 300 })
    const state = createSkiState({ x: 199.65, z: 103, heading: 0.25 })
    Object.assign(state, { y: 1.08, vx: -1.2, vy: -1, vz: 8, grounded: false })
    const input = { steer: 0, brake: 0, tuck: false }
    const env = { rails: [flatRail] }
    stepSkier(state, input, slope.sampleTerrain, FIXED_DT, env)
    expect(state.rail?.style).toBe('5050')
    expect(state.heading).toBeCloseTo(0.25, 6)
    expect(state.vx).toBeCloseTo(-1.2, 2)
    expect(state.vy).toBeLessThan(-1)
    expect(state.x).toBeCloseTo(199.65 + state.vx * FIXED_DT, 6)
    expect(state.y).toBeCloseTo(1.08 + state.vy * FIXED_DT, 6)
    expect(state.z).toBeCloseTo(103 + state.vz * FIXED_DT, 6)

    for (let i = 0; i < 80; i++) stepSkier(state, input, slope.sampleTerrain, FIXED_DT, env)
    expect(state.rail).not.toBeNull()
    expect(state.heading).toBeCloseTo(0, 2)
    expect(state.x).toBeCloseTo(200, 2)
    expect(state.y).toBeCloseTo(1, 2)
    expect(state.vx).toBeCloseTo(0, 1)
  })

  it.each([0, Math.PI / 2, Math.PI, -Math.PI / 2])('eases both the sideways pull and turn onto stance %s', stance => {
    const point = { x: 199.6, y: 1.02, z: 103 }
    const speed = { x: 0, y: -1, z: 8 }
    const rail = tryCaptureRail([flatRail], point, speed, stance + 0.32)!
    enterRail(rail, point, speed, RAIL_FEEL.arcade)
    const angles = [rail.headingRemainder!]
    const offsets = [rail.settle!.x]
    for (let i = 0; i < 60; i++) {
      expect(stepRail(rail, 0, FIXED_DT, 0)).toBe('riding')
      angles.push(rail.headingRemainder ?? 0)
      offsets.push(rail.settle?.x ?? 0)
    }
    expect(angles[6]).toBeGreaterThan(0.32 * 0.91)
    expect(-offsets[6]).toBeGreaterThan(0.4 * 0.94)
    for (const values of [angles, offsets]) {
      const changes = values.slice(1).map((x, i) => (values[i] - x) / values[0])
      expect(Math.min(...changes)).toBeGreaterThanOrEqual(0)
      expect(Math.max(...changes)).toBeLessThan(0.05)
      expect(values.at(-1)).toBeCloseTo(0, 5)
    }
  })

  it.each([-1, 1])('feathers a quarter turn into rail contact in direction %i', dir => {
    const air = newAir(0)
    air.timeToLand = 0.4
    air.quickRail = true
    air.quick = dir * Math.PI / 2
    air.rail = { kind: 'on', from: null, catches: true, dir, full: false, rel: 0, spinOn: true, last: 0.42 }
    const rates: number[] = []
    for (let i = 0; i < 48; i++) {
      stepRotation(air, { steer: 0, pitch: 0, grab: false }, FIXED_DT, true)
      rates.push(dir * air.spinRate)
    }
    expect(air.spin).toBeCloseTo(air.quick, 5)
    expect(Math.min(...rates)).toBeGreaterThanOrEqual(-1e-6)
    expect(rates.at(-1)).toBeLessThan(0.05)
    expect(Math.max(...rates.slice(1).map((v, i) => rates[i] - v))).toBeLessThan(0.6)
  })

  it('needs a line that meets the rail, including from the far end', () => {
    const edge = { x: 199.28, y: 1.02, z: 103 }
    const inward = { x: 3, y: -1, z: 8 }
    const outward = { ...inward, x: -3 }
    expect(tryCaptureRail([flatRail], edge, inward, 0)).not.toBeNull()
    expect(railCatchAt([flatRail], edge, inward)).not.toBeNull()
    expect(tryCaptureRail([flatRail], edge, outward, 0)).toBeNull()
    expect(railCatchAt([flatRail], edge, outward)).toBeNull()
    expect(tryCaptureRail([flatRail], { x: 200, y: 1.4, z: 103 }, inward, 0)).toBeNull()
    expect(tryCaptureRail([flatRail], { x: 200, y: 1.02, z: 99.8 }, inward, 0)).toBeNull()
    expect(tryCaptureRail([flatRail], { x: 200, y: 1.02, z: 109.9 }, { ...inward, z: -8 }, Math.PI)?.vs).toBeLessThan(0)
  })

  it('slides onto the rail from where you met it instead of snapping to its middle', () => {
    for (const feel of ['arcade', 'sim'] as Feel[])
      for (const [offset, angle] of ENTRIES) {
        const r = ride(offset, angle, 'balance', feel)
        expect(r.caught, `${feel} ${offset} m ${angle} deg`).toBe(true)
        // The old catch moved the skier up to 0.45 m sideways in one step.
        expect(r.snap, `${feel} ${offset} m ${angle} deg`).toBeLessThan(0.08)
      }
  })

  it('leans the way you came at it: off the line that side, across it the way you were going', () => {
    const right = ride(0.4, 0, 'balance', 'arcade')
    const left = ride(-0.5, 0, 'balance', 'arcade')
    expect(right.b0).toBeGreaterThan(0.1)
    expect(left.b0).toBeLessThan(-0.1)
    expect(ride(0, 15, 'balance', 'arcade').rate0).toBeGreaterThan(0.3)
    expect(ride(-0.3, -25, 'balance', 'arcade').rate0).toBeLessThan(-0.3)
    // Lined up and on the middle, nothing to save.
    const straight = ride(0, 0, 'balance', 'arcade')
    expect(Math.abs(straight.b0)).toBeLessThan(0.02)
    expect(Math.abs(straight.rate0)).toBeLessThan(0.05)
  })

  it('kicks harder with steer + body than with the regular controls', () => {
    const arcade = ride(0.3, 25, 'balance', 'arcade')
    const sim = ride(0.3, 25, 'balance', 'sim')
    expect(Math.abs(sim.b0)).toBeGreaterThan(Math.abs(arcade.b0))
    expect(Math.abs(sim.rate0)).toBeGreaterThan(Math.abs(arcade.rate0))
  })

  it('finds the balance point quickly and rides every entry to the end when you balance', () => {
    for (const feel of ['arcade', 'sim'] as Feel[])
      for (const [offset, angle] of ENTRIES) {
        const r = ride(offset, angle, 'balance', feel)
        expect(r.rodeToEnd, `${feel} ${offset} m ${angle} deg`).toBe(true)
        expect(r.settledAt, `${feel} ${offset} m ${angle} deg`).toBeGreaterThan(0)
        expect(r.settledAt, `${feel} ${offset} m ${angle} deg`).toBeLessThan(feel === 'arcade' ? 1.1 : 1.4)
      }
  })

  it('forgives a hands-off off-centre entry on the regular controls, not on steer + body', () => {
    expect(ride(0.4, 0, 'hands-off', 'arcade').rodeToEnd).toBe(true)
    expect(ride(-0.5, 0, 'hands-off', 'arcade').rodeToEnd).toBe(true)
    expect(ride(0.3, 25, 'hands-off', 'sim').rodeToEnd).toBe(false)
    expect(ride(0.4, 0, 'hands-off', 'sim').rodeToEnd).toBe(false)
  })

  it('drifts off the end the way you lean', () => {
    const r = ride(0.4, 0, 'hands-off', 'arcade')
    expect(r.rodeToEnd).toBe(true)
    expect(r.exitAcross).toBeGreaterThan(0.05)
  })

  it('keeps the arcade feel gentler than the sim in every knob that decides a fall', () => {
    expect(RAIL_FEEL.arcade.maxLean).toBeLessThan(RAIL_FEEL.sim.maxLean)
    expect(RAIL_FEEL.arcade.well).toBeGreaterThan(RAIL_FEEL.sim.well)
    expect(RAIL_FEEL.arcade.hold).toBeGreaterThan(RAIL_FEEL.sim.hold)
  })
})

/**
 * Rail feel review, 2026-12-08: an entry met leaning and tipping the same way must leave time to catch it
 * (steer + body at 40 km/h fell in 0.38 s, before a hand can answer); a slammed stick on regular controls
 * must not throw you straight off the other side; and on steer + body the right stick's lean balances
 * without winding up a spin (half of plain pops off a rail came out as switch-ups nobody asked for).
 */
describe('rail feel review', () => {
  const line: Rail = { id: 't', kind: 'rail', width: 0.08, points: [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 40 }] }
  const caughtAt = (offset: number, across: number, feel: 'arcade' | 'sim') => {
    // Right of a rail running +Z is -X.
    const rail = captureRail({ rail: line, s: 5, tangent: { x: 0, y: 0, z: 1 }, top: 0, offset: Math.abs(offset) }, { x: -across, y: 0, z: 8 }, 0)
    enterRail(rail, { x: -offset, y: 0, z: 5 }, { x: -across, y: 0, z: 8 }, RAIL_FEEL[feel])
    return rail
  }

  it('leaves time to save an entry that leans and tips the same way', () => {
    for (const feel of ['arcade', 'sim'] as const)
      for (const offset of [0.2, 0.5, 0.8])
        for (const across of [1, 3, 6]) {
          const rail = caughtAt(offset, across, feel)
          expect(rail.balance, `${feel} ${offset}`).toBeGreaterThan(0)
          expect(rail.balanceRate, `${feel} ${offset} ${across}`).toBeGreaterThan(0)
          expect((1 - rail.balance) / rail.balanceRate, `${feel} ${offset} m ${across} m/s`).toBeGreaterThanOrEqual(RAIL_FEEL[feel].save - 1e-9)
        }
    // Crossing back over the rail the tip is against the lean and is left alone.
    const crossing = caughtAt(0.6, -6, 'sim')
    expect(crossing.balanceRate).toBeCloseTo(-RAIL_FEEL.sim.maxRate, 6)
  })

  it('takes a held stick longer to throw you off on regular controls than on steer + body', () => {
    const fallTime = (feel: 'arcade' | 'sim') => {
      const rail = caughtAt(0, 0, feel)
      for (let t = FIXED_DT; t < 5; t += FIXED_DT) if (stepRail(rail, 1, FIXED_DT, 0, 0, RAIL_FEEL[feel]) === 'fell') return t
      return Infinity
    }
    const arcade = fallTime('arcade')
    const sim = fallTime('sim')
    expect(sim).toBeLessThan(0.6)
    expect(arcade).toBeGreaterThan(sim + 0.15)
  })

  it('steer + body: the right stick leans the balance on a rail without being a spin wind-up', () => {
    const read = createTwoStick().read({ lx: 0, ly: 0, rx: 0.9, ry: 0 }, 0, 1, 'body', 'rail')
    expect(read.steer).toBeGreaterThan(0.5)
    expect(read.spin).toBe(0)
    const left = createTwoStick().read({ lx: 0.9, ly: 0, rx: 0, ry: 0 }, 0, 1, 'body', 'rail')
    expect(left.spin).toBeCloseTo(0.9, 6)
  })
})
