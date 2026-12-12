import { describe, expect, it } from 'vitest'
import { FIXED_DT, createSkiState, createSteadySlope, stepSkier, type SkiInput } from '../src/sim'
import { BIG_KICKER, FEATURES, MEGA_KICKER, buildParkOverlay, footprintOf, popTop, type FeatureSpec, type PlacedFeature } from '../src/world/park'
import { snapLipSpeed } from '../src/app/parkPace'
import { createPitchLock } from '../src/app/pitchLock'

/**
 * The game's flip lock (app/pitchLock.ts) in front of the sim, as main.ts runs it: once a frame, with
 * the stick as the player holds it. The sim's own air tests feed it pitch directly, which is how a
 * wound-up flip could pass every test and still be cut short in the game.
 */
const snow = { grounded: true, air: null, flipLock: false }
const flying = (flipLock: boolean) => ({ grounded: false, air: {}, flipLock })

describe('pitch lock', () => {
  it('pitch held off the snow reads as nothing until it is let go and pushed again', () => {
    const lock = createPitchLock()
    expect(lock.apply(1, snow)).toBe(1)
    expect(lock.apply(1, flying(true))).toBe(0)
    // The sim drops its own lock once it sees no pitch: the game's must hold on regardless.
    expect(lock.apply(1, flying(false))).toBe(0)
    expect(lock.apply(0, flying(false))).toBe(0)
    expect(lock.apply(-1, flying(false))).toBe(-1)
  })

  it('pitch the sim took as a wind-up (pushed once crouched, popped) carries into the air', () => {
    const lock = createPitchLock()
    lock.apply(-1, snow)
    expect(lock.apply(-1, flying(false))).toBe(-1)
    expect(lock.apply(-1, flying(false))).toBe(-1)
  })

  it('a first push in the air is never held back', () => {
    const lock = createPitchLock()
    lock.apply(0, snow)
    expect(lock.apply(0, flying(false))).toBe(0)
    expect(lock.apply(-1, flying(false))).toBe(-1)
  })

  it('steer + body keeps the plain rule, and hold-through schemes are never zeroed', () => {
    const two = createPitchLock()
    two.apply(-1, snow, { twoStick: true })
    expect(two.apply(-1, flying(false), { twoStick: true })).toBe(0)
    const hold = createPitchLock()
    hold.apply(-1, snow, { hold: true })
    expect(hold.apply(-1, flying(true), { hold: true })).toBe(-1)
  })

  it('onto a rail it stays locked (the rail has its own press arming)', () => {
    const lock = createPitchLock()
    lock.apply(1, snow)
    expect(lock.apply(1, { grounded: false, air: null, flipLock: false })).toBe(0)
  })
})

const FRAME = 1 / 60
const STEPS = Math.round(FRAME / FIXED_DT)
const deg = (r: number) => (r * 180) / Math.PI

interface Cue { toLip: number; tLip: number; air: number }
type Script = (c: Cue) => { steer?: number; pitch?: number; jump?: boolean; brake?: number; tuck?: boolean }

/** Ride one jump on the regular controls with the game's lock in front of the sim. */
function ride(spec: FeatureSpec, script: Script) {
  const slope = createSteadySlope(12, { width: 400, depth: 3000 })
  const heightAt = (x: number, z: number) => slope.sampleTerrain(x, z)?.height ?? Number.NaN
  const placed: PlacedFeature = { spec, x: 200, z: 400, dirX: 0, dirZ: 1, footprint: footprintOf(spec), halfWidth: 5 }
  const park = buildParkOverlay([placed], slope.sampleTerrain, heightAt)
  const [lo, hi] = placed.window!
  const speed = (lo + hi) / 2
  const start = () => {
    const s = createSkiState({ x: 200, z: 350, heading: 0 })
    s.y = park.sampleTerrain(200, 350)!.height
    s.vz = speed
    return s
  }
  const probe = start()
  let lipZ = 400
  for (let t = 0; t < 10; t += FIXED_DT) {
    stepSkier(probe, { steer: 0, brake: 0, tuck: false, feel: 'arcade' }, park.sampleTerrain, FIXED_DT)
    if (!probe.grounded && probe.z > 380) { lipZ = probe.z; break }
  }
  const s = start()
  const lock = createPitchLock()
  let airAt = -1, landedAt = -1, flip = 0, spin = 0, crashed = false
  for (let frame = 0; frame * FRAME < 14; frame++) {
    const airing = airAt >= 0 && landedAt < 0 && !s.grounded
    const v = Math.max(Math.hypot(s.vx, s.vz), 1)
    const intent = landedAt < 0 ? script({ toLip: s.z - lipZ, tLip: -(s.z - lipZ) / v, air: airing ? Math.max(s.time - airAt, 1e-6) : 0 }) : {}
    const input: SkiInput = { steer: intent.steer ?? 0, brake: intent.brake ?? 0, tuck: intent.tuck ?? false, feel: 'arcade', jump: intent.jump ?? false, pitch: intent.pitch ?? 0 }
    input.pitch = lock.apply(input.pitch ?? 0, s)
    for (let k = 0; k < STEPS; k++) {
      if (airAt < 0 && s.z < lipZ - 5) {
        const kk = speed / Math.hypot(s.vx, s.vy, s.vz)
        s.vx *= kk; s.vy *= kk; s.vz *= kk
      }
      stepSkier(s, input, park.sampleTerrain, FIXED_DT)
      if (!s.grounded && airAt < 0 && s.z > lipZ - 30) {
        airAt = s.time
        snapLipSpeed(s, placed.window!, 1, popTop(placed, s.air?.popUp ?? 0))
      }
      if (s.air && landedAt < 0) { flip = deg(s.air.flip); spin = deg(s.air.spin) }
      if (airAt >= 0 && landedAt < 0 && s.grounded && !s.air) landedAt = s.time
      if (landedAt >= 0 && s.crashed > 0) crashed = true
    }
    if (landedAt >= 0 && s.time - landedAt > 1.5) break
  }
  return { flip, spin, crashed, name: s.trick?.name ?? '-', grade: crashed ? 'crash' : s.trick?.grade ?? 'none' }
}

const crouch = (c: Cue) => c.air === 0 && c.toLip > -8 && c.tLip > 0.025

describe('the regular controls through the game lock', () => {
  it('a backflip wound up and held all the way off the Mega goes round twice', () => {
    const r = ride(MEGA_KICKER, (c) => {
      const back = c.air > 0 || (c.toLip > -8 && c.tLip < 0.275)
      return { jump: crouch(c), pitch: back ? -1 : 0, brake: back && c.air === 0 ? 1 : 0 }
    })
    expect(r.crashed).toBe(false)
    expect(r.name).toMatch(/Double Backflip/)
  })

  it('spin and flip wound up together and held off the lip is a cork', () => {
    const r = ride(BIG_KICKER, (c) => {
      const on = c.air > 0 ? c.air < 1.7 : c.toLip > -8 && c.tLip < 0.275
      return { jump: crouch(c), steer: on ? 1 : 0, pitch: on ? -1 : 0, brake: on && c.air === 0 ? 1 : 0 }
    })
    expect(r.crashed).toBe(false)
    expect(r.name).toMatch(/Cork/)
    expect(r.name).not.toMatch(/flip/)
  })

  it('the tuck held into a jump and all the way through the air is still a straight air', () => {
    const r = ride(FEATURES.kickerXL, (c) => ({ jump: crouch(c), pitch: 1, tuck: c.air === 0 }))
    expect(r.crashed).toBe(false)
    expect(Math.abs(r.flip)).toBeLessThan(20)
  })

  it('the brake held into a jump with no pop, and through the air, does not flip', () => {
    const r = ride(FEATURES.kickerXL, () => ({ pitch: -1 }))
    expect(Math.abs(r.flip)).toBeLessThan(20)
  })
})
