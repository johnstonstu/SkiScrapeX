import { describe, expect, it } from 'vitest'
import { FIXED_DT, createSkiState, createSteadySlope, stepSkier, type SkiInput } from '../src/sim'
import { RAIL_FEEL } from '../src/sim/freestyle'
import { railLength } from '../src/sim/rails'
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
