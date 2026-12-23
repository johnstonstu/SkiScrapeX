import { describe, expect, it } from 'vitest'
import { FEEL, FIXED_DT, FREESTYLE, createSkiState, createSteadySlope, stepSkier, type SkiEnv, type SkiInput } from '../src/sim'
import { gradeLanding, newAir, stepRotation, throwFlip, type AirState } from '../src/sim/freestyle'
import { buildParkOverlay, FEATURES, PRO_KICKER, BIG_KICKER, footprintOf, type FeatureSpec, type PlacedFeature } from '../src/world/park'
import { snapLipSpeed } from '../src/app/parkPace'
import { popTop } from '../src/world/park'
import { createTwoStick } from '../src/player/twoStick'

/**
 * Air review: the follow-through of a thrown spin, corks from both sticks together, the flip wound
 * up in the crouch (regular controls), and the sim feel's landing assist taking the easiest stop.
 * `tuning/airMatrix.test.ts` prints the wider tables.
 */
const DT = 1 / 120
const deg = (r: number) => (r * 180) / Math.PI
const ARC = { grab: false, feel: FEEL.arcade }

describe('throwFlip', () => {
  it('is nothing below the minimum share of the wind-up', () => {
    const below = FREESTYLE.windupFull * FREESTYLE.windupMinShare * 0.95
    expect(throwFlip(0)).toBe(0)
    expect(throwFlip(below)).toBe(0)
    expect(throwFlip(-below)).toBe(0)
  })
  it('runs from the minimum to the maximum by hold time, signed by the direction', () => {
    const atMin = FREESTYLE.windupFull * FREESTYLE.windupMinShare
    expect(throwFlip(atMin)).toBeCloseTo(FREESTYLE.flipThrowMin, 6)
    expect(throwFlip(FREESTYLE.windupFull)).toBeCloseTo(FREESTYLE.flipThrowMax, 6)
    expect(throwFlip(FREESTYLE.windupFull * 3)).toBeCloseTo(FREESTYLE.flipThrowMax, 6)
    const mid = throwFlip(FREESTYLE.windupFull * 0.575)
    expect(mid).toBeGreaterThan(FREESTYLE.flipThrowMin)
    expect(mid).toBeLessThan(FREESTYLE.flipThrowMax)
    expect(throwFlip(-FREESTYLE.windupFull)).toBeCloseTo(-FREESTYLE.flipThrowMax, 6)
    expect(throwFlip(-atMin)).toBeCloseTo(-FREESTYLE.flipThrowMin, 6)
    expect(throwFlip(-0.1)).toBeCloseTo(-throwFlip(0.1), 9)
  })
})

describe('cork from both sticks together (regular controls)', () => {
  const run = (steps: Array<{ t: number; steer: number; pitch: number }>, total: number) => {
    const air = newAir(0)
    const lip = steps[0]
    if (lip.steer) {
      air.spinRate = lip.steer * 6
      air.lipCork = lip.pitch
    } else air.flipThrow = lip.pitch
    for (let t = 0; t < total; t += DT) {
      const last = [...steps].reverse().find((x) => t >= x.t)
      stepRotation(air, { steer: last?.steer ?? 0, pitch: last?.pitch ?? 0, ...ARC }, DT, false)
    }
    return air
  }
  it('steer and pitch together from rest is a cork, not a flip', () => {
    const air = run([{ t: 0, steer: 1, pitch: -1 }], 0.6)
    expect(Math.abs(air.cork)).toBeGreaterThan(0.5)
    expect(Math.abs(air.flip)).toBeLessThan(0.3)
  })
  it('pitch alone still flips', () => {
    const air = run([{ t: 0, steer: 0, pitch: -1 }], 0.6)
    expect(air.flip).toBeLessThan(-1)
    expect(Math.abs(air.cork)).toBeLessThan(0.05)
  })
  it('steer added once the flip is well under way stays a flip', () => {
    const air = newAir(0)
    air.flipThrow = -1
    let t = 0
    while (Math.abs(air.flipRate) < FREESTYLE.corkFlipRate * 1.3 && t < 2) {
      stepRotation(air, { steer: 0, pitch: -1, ...ARC }, DT, false)
      t += DT
    }
    expect(Math.abs(air.flipRate)).toBeGreaterThan(FREESTYLE.corkFlipRate)
    for (let k = 0; k < 60; k++) stepRotation(air, { steer: 1, pitch: -1, ...ARC }, DT, false)
    expect(Math.abs(air.cork)).toBeLessThan(0.05)
    expect(air.flip).toBeLessThan(-0.3)
  })
})

describe('follow-through of a thrown spin (regular controls)', () => {
  const thrown = (): AirState => ({ ...newAir(0), spinRate: 5, timeToLand: 1.2 })
  const final = (hold: number) => {
    const air = thrown()
    for (let t = 0; air.timeToLand > 0 && t < 3; t += DT) {
      stepRotation(air, { steer: t < hold ? 1 : 0, pitch: 0, ...ARC }, DT, true)
    }
    return air
  }
  it('the stick held the same way for 0.1 s after the lip ends on the same spin as letting go at once', () => {
    const none = final(0)
    const held = final(0.1)
    expect(held.spin).toBeCloseTo(none.spin, 3)
  })
  it('held for 0.6 s it cannot add another half turn', () => {
    const air = final(0.6)
    expect(air.spin).toBeCloseTo(final(0).spin, 6)
  })
  it('held on past the follow-through and let go, it never ends on fewer turns than letting go at the lip', () => {
    const none = final(0)
    for (const hold of [0.3, 0.4, 0.5, 0.7]) expect(final(hold).spin).toBeGreaterThan(none.spin - 0.15)
  })
})

// ---- riding a kicker ----------------------------------------------------------------------------
const FRAME = 1 / 60
const STEPS = Math.round(FRAME / FIXED_DT)
const REL = 0.025

interface Cue { toLip: number; tLip: number; air: number }
interface Intent { steer?: number; pitch?: number; jump?: boolean; brake?: number }

function ride(spec: FeatureSpec, kmh: number, feel: 'arcade' | 'sim', script: (c: Cue) => Intent, env: SkiEnv = {}) {
  const slope = createSteadySlope(12, { width: 400, depth: 3000 })
  const heightAt = (x: number, z: number) => slope.sampleTerrain(x, z)?.height ?? Number.NaN
  const placed: PlacedFeature = { spec, x: 200, z: 400, dirX: 0, dirZ: 1, footprint: footprintOf(spec), halfWidth: 5 }
  const park = buildParkOverlay([placed], slope.sampleTerrain, heightAt)
  const probe = createSkiState({ x: 200, z: 350, heading: 0 })
  probe.y = park.sampleTerrain(200, 350)!.height
  probe.vz = kmh / 3.6
  let lipZ = 400
  for (let t = 0; t < 10; t += FIXED_DT) {
    stepSkier(probe, { steer: 0, brake: 0, tuck: false, feel: 'arcade' }, park.sampleTerrain, FIXED_DT)
    if (!probe.grounded && probe.z > 380) { lipZ = probe.z; break }
  }
  const s = createSkiState({ x: 200, z: 350, heading: 0 })
  s.y = park.sampleTerrain(200, 350)!.height
  s.vz = kmh / 3.6
  const reader = createTwoStick()
  let airAt = -1, landedAt = -1, turnedAt = -1, flightPopUp = 0, flip = 0, spin = 0, crashed = false
  let prevJump = false, flickT0 = -1
  for (let frame = 0, t = 0; t < 14; frame++) {
    t = frame * FRAME
    const airing = airAt >= 0 && landedAt < 0 && !s.grounded
    const air = airing ? Math.max(s.time - airAt, 1e-6) : 0
    const v = Math.max(Math.hypot(s.vx, s.vz), 1)
    const lead = feel === 'sim' ? 2 * FRAME : 0
    const cue: Cue = { toLip: s.z - lipZ, tLip: -(s.z - lipZ) / v - lead, air }
    const intent = landedAt < 0 ? script(cue) : {}
    let input: SkiInput
    if (feel === 'arcade') {
      input = { steer: intent.steer ?? 0, brake: intent.brake ?? 0, tuck: false, feel: 'arcade', jump: intent.jump ?? false, pitch: intent.pitch ?? 0 }
    } else {
      const pitch = intent.pitch ?? 0
      let ry = 0
      if (intent.jump) { ry = 1; prevJump = true; flickT0 = -1 } else {
        if (prevJump) { flickT0 = t; prevJump = false }
        if (flickT0 >= 0 && t - flickT0 < FRAME * 1.5) ry = -1
        else if (flickT0 >= 0 && t - flickT0 < 0.1 && pitch > 0) ry = 0
        else ry = -pitch
      }
      const read = reader.read({ lx: intent.steer ?? 0, ly: 0, rx: 0, ry }, t, 1, 'body', s.grounded ? 'snow' : 'air')
      input = { steer: read.steer, brake: 0, tuck: read.tuck, jump: read.jump, noPop: read.noPop, pitch: read.pitch, legs: read.legs }
    }
    for (let k = 0; k < STEPS; k++) {
      if (airAt < 0 && s.z < lipZ - 5) {
        const kk = kmh / 3.6 / Math.hypot(s.vx, s.vy, s.vz)
        s.vx *= kk; s.vy *= kk; s.vz *= kk
      }
      stepSkier(s, input, park.sampleTerrain, FIXED_DT, env)
      if (!s.grounded && airAt < 0 && s.z > lipZ - 30) {
        airAt = s.time
        flightPopUp = s.air?.popUp ?? 0
        if (placed.window) snapLipSpeed(s, placed.window, 1, popTop(placed, flightPopUp))
      } else if (!s.grounded && airAt >= 0 && landedAt < 0) {
        const popUp = s.air?.popUp ?? 0
        if (popUp > flightPopUp + 0.05 && s.time - airAt < 0.25 && placed.window) {
          flightPopUp = popUp
          snapLipSpeed(s, placed.window, 1, popTop(placed, popUp))
        }
      }
      if (s.air && landedAt < 0) {
        flip = deg(s.air.flip); spin = deg(s.air.spin)
        if (Math.abs(s.air.spinRate) + Math.abs(s.air.flipRate) > 0.3) turnedAt = s.time
      }
      if (airAt >= 0 && landedAt < 0 && s.grounded && !s.air) landedAt = s.time
      if (landedAt >= 0 && s.crashed > 0) crashed = true
    }
    if (landedAt >= 0 && s.time - landedAt > 1.5) break
  }
  const grade = landedAt < 0 ? 'no landing' : crashed ? 'crash' : s.trick?.grade ?? 'none'
  return { air: landedAt - airAt, /** Seconds in the air after the last of the rotation. */ hang: landedAt - turnedAt, flip, spin, grade, name: s.trick?.name ?? '-', crashed }
}

function intendedKmh(spec: FeatureSpec): number {
  const slope = createSteadySlope(12, { width: 400, depth: 3000 })
  const heightAt = (x: number, z: number) => slope.sampleTerrain(x, z)?.height ?? Number.NaN
  const placed: PlacedFeature = { spec, x: 200, z: 400, dirX: 0, dirZ: 1, footprint: footprintOf(spec), halfWidth: 5 }
  buildParkOverlay([placed], slope.sampleTerrain, heightAt)
  const [lo, hi] = placed.window!
  return ((lo + hi) / 2) * 3.6
}

const crouch = (c: Cue) => c.air === 0 && c.toLip > -8 && c.tLip > REL
/** Pitch -1 (with brake, as the Down key sends) from `pre` s before the lip (crouch began 8 m out), all air. */
const wound = (pre: number, brake = 1): ((c: Cue) => Intent) => (c) => ({
  jump: crouch(c),
  pitch: c.air > 0 || (c.toLip > -8 && c.tLip < pre + REL) ? -1 : 0,
  brake: c.air === 0 && c.toLip > -8 && c.tLip < pre + REL ? brake : 0,
})

describe('flip wound up in the crouch (regular controls)', () => {
  const xl = FEATURES.kickerXL
  const xlKmh = intendedKmh(xl)

  it('pitch -1 pushed 0.25 s before the lip, once crouched, popped, lands a backflip clean or perfect', () => {
    const r = ride(xl, xlKmh, 'arcade', wound(0.25))
    expect(r.air).toBeGreaterThan(1.3)
    expect(r.air).toBeLessThan(1.6)
    expect(r.crashed).toBe(false)
    expect(Math.abs(r.flip)).toBeGreaterThan(330)
    expect(r.flip).toBeLessThan(0)
    expect(r.name).toMatch(/Backflip/)
    expect(['clean', 'perfect']).toContain(r.grade)
  })

  it('the same pitch held since before the crouch does not flip', () => {
    // Pitch is on from 20 m out, the crouch begins at 8 m, and the pitch drops at takeoff.
    const r = ride(xl, xlKmh, 'arcade', (c) => ({ jump: crouch(c), pitch: c.air === 0 && c.toLip > -20 ? -1 : 0 }))
    expect(r.crashed).toBe(false)
    expect(Math.abs(r.flip)).toBeLessThan(60)
  })

  it('on a Small tabletop the wound flip is not thrown', () => {
    const r = ride(FEATURES.kickerS, intendedKmh(FEATURES.kickerS), 'arcade', wound(0.25))
    expect(r.crashed).toBe(false)
    expect(Math.abs(r.flip)).toBeLessThan(30)
  })

  it('with Spin finishing off a wound flip still only goes when a whole one fits (it used to go off the Small and crash)', () => {
    // Let go at the lip: the throw alone, with nothing timed to the landing.
    const thrown = (c: Cue): Intent => ({ jump: crouch(c), pitch: c.air === 0 && c.toLip > -8 && c.tLip < 0.25 + REL ? -1 : 0, brake: 0 })
    const small = ride(FEATURES.kickerS, intendedKmh(FEATURES.kickerS), 'arcade', thrown, { assist: false })
    expect(small.crashed).toBe(false)
    expect(Math.abs(small.flip)).toBeLessThan(30)
    // Where one fits it is still thrown with the assist off.
    const big = ride(xl, xlKmh, 'arcade', thrown, { assist: false })
    expect(Math.abs(big.flip)).toBeGreaterThan(200)
  })

  it('a late pop (jump released 0.08 s after leaving the lip crouched) still throws the flip on a big kicker', () => {
    for (const spec of [PRO_KICKER, BIG_KICKER]) {
      const late = (c: Cue): Intent => ({
        jump: (c.air === 0 && c.toLip > -8) || (c.air > 0 && c.air < 0.08),
        pitch: c.air > 0 || (c.toLip > -8 && c.tLip < 0.25 + REL) ? -1 : 0,
        brake: c.air === 0 && c.toLip > -8 && c.tLip < 0.25 + REL ? 1 : 0,
      })
      const r = ride(spec, intendedKmh(spec), 'arcade', late)
      expect(r.crashed, spec.label).toBe(false)
      // Held on through the big one's longer air it goes round twice, as it does popped on time.
      expect(Math.abs(Math.abs(r.flip) - (r.air > 2 ? 720 : 360)), spec.label).toBeLessThan(40)
    }
  })
})

describe('sim feel landing assist takes the easiest stop', () => {
  const simStep = (air: AirState) => stepRotation(air, { steer: 0, pitch: 0, grab: false, momentum: true, feel: FEEL.sim }, DT, true)

  it('a spin at 3.5 rad/s, 0.7 rad round, entering the window at 0.6 s lands on 180 and never goes backwards', () => {
    const air: AirState = { ...newAir(0), spin: 0.7, spinRate: 3.5, timeToLand: 0.6 + DT }
    air.time = 0.06
    let minRate = Infinity
    for (let n = 0; n < 200 && air.timeToLand > 0.0; n++) {
      simStep(air)
      minRate = Math.min(minRate, air.spinRate)
    }
    expect(minRate).toBeGreaterThanOrEqual(0)
    // The assist is round within a few degrees at touchdown, as it always was.
    expect(Math.abs(deg(air.spin) - 180)).toBeLessThan(5)
  })

  it('a spin 20 degrees past 360 at 7.9 rad/s goes on to 540 without reversing', () => {
    const air: AirState = { ...newAir(0), spin: ((360 + 20) * Math.PI) / 180, spinRate: 7.9, timeToLand: 0.6 + DT }
    air.time = 0.06
    let minRate = Infinity
    for (let n = 0; n < 200 && air.timeToLand > 0.0; n++) {
      simStep(air)
      minRate = Math.min(minRate, air.spinRate)
    }
    expect(minRate).toBeGreaterThanOrEqual(0)
    expect(Math.abs(deg(air.spin) - 540)).toBeLessThan(5)
  })
})

// ---- the default controls, through the real takeoff ----------------------------------------------
describe('spins on the default controls, lip to landing', () => {
  /** Right held from `on` to `off` seconds after the lip (before it, negative), with a crouch and a pop. */
  const press = (on: number, off: number, axis: 'steer' | 'pitch' = 'steer'): ((c: Cue) => Intent) => (c) => {
    const t = c.air > 0 ? c.air : -c.tLip
    const way = axis === 'steer' ? 1 : -1
    return { jump: crouch(c), [axis]: t >= on && t < off ? way : 0 }
  }
  const fly = (spec: FeatureSpec, on: number, off: number, axis: 'steer' | 'pitch' = 'steer', extra = 0) => {
    const r = ride(spec, intendedKmh(spec) + extra, 'arcade', press(on, off, axis))
    expect(r.crashed).toBe(false)
    expect(['clean', 'perfect']).toContain(r.grade)
    return r
  }

  it('a wind-up held on spins past a 360 where the air allows it', () => {
    expect(fly(FEATURES.kickerXL, -0.3, 9, 'steer', 6).spin).toBeGreaterThan(530)
    expect(fly(PRO_KICKER, -0.3, 9).spin).toBeGreaterThan(530)
    expect(fly(BIG_KICKER, -0.3, 9).spin).toBeGreaterThan(890)
    // Let go at the lip, it floats round one turn instead of adding more.
    expect(Math.abs(fly(BIG_KICKER, -0.3, 0).spin - 360)).toBeLessThan(10)
  })

  it('spins and flips keep turning until just before the landing, whatever the size of the jump', () => {
    // Stu (2026-12-22): big spins, no stopping in the air. A 360 off the biggest jump used to hang still for over a second.
    for (const spec of [FEATURES.kickerM, FEATURES.kickerL, FEATURES.kickerXL, PRO_KICKER, BIG_KICKER]) {
      for (const off of [0, 9]) for (const axis of ['steer', 'pitch'] as const) {
        const r = fly(spec, -0.3, off, axis)
        if (Math.abs(axis === 'steer' ? r.spin : r.flip) > 300) expect(r.hang, `${spec.label} ${axis} ${off}`).toBeLessThan(0.3)
      }
    }
  })

  it('a well timed trick on the biggest jump can land perfect', () => {
    // As the Mega comes down at mid speed: a 1.75 m equivalent drop after three seconds.
    const down = { x: 0, y: -Math.sqrt(2 * 9.81 * 1.75), z: 18 }
    const grade = (time: number, feel = FEEL.arcade) => gradeLanding(down, { x: 0, y: 1, z: 0 }, 0, { ...newAir(0), time }, false, feel).grade
    expect(grade(3)).toBe('perfect')
    expect(grade(1.2)).toBe('clean')
    expect(grade(3, FEEL.sim)).toBe('clean')
  })

  it('a tap stays a 180, on every size', () => {
    for (const spec of [FEATURES.kickerS, FEATURES.kickerM, FEATURES.kickerL, FEATURES.kickerXL]) {
      expect(Math.abs(fly(spec, -0.1, 0).spin - 180)).toBeLessThan(10)
    }
  })

  it('a direction pressed on the lip or just after it still spins; a later one does not', () => {
    for (const spec of [FEATURES.kickerS, FEATURES.kickerM, FEATURES.kickerL, FEATURES.kickerXL]) {
      for (const on of [-0.02, 0, 0.02, 0.05, 0.1]) expect(fly(spec, on, on + 0.15).spin, `${spec.label} ${on}`).toBeGreaterThan(170)
      expect(Math.abs(fly(spec, 0.35, 0.9).spin)).toBeLessThan(5)
    }
  })

  it('back pressed just after the lip still flips where one fits; a later one does not', () => {
    expect(fly(FEATURES.kickerXL, 0.05, 0.5, 'pitch').flip).toBeLessThan(-345)
    expect(fly(PRO_KICKER, 0.1, 0.5, 'pitch').flip).toBeLessThan(-345)
    expect(Math.abs(fly(FEATURES.kickerXL, 0.35, 0.9, 'pitch').flip)).toBeLessThan(5)
  })

  it('back held off the biggest jump is a double at most, however long it was wound up', () => {
    for (const wind of [-0.1, -0.2, -0.3]) expect(Math.abs(fly(FEATURES.kickerMega, wind, 9, 'pitch', 6).flip + 720), `${wind}`).toBeLessThan(15)
  })

  it('a full wind-up off the small jump gets round to the 360 at any sensible speed', () => {
    for (let extra = -3; extra <= 6; extra += 0.5) {
      for (const wind of [-0.3, -0.25]) expect(fly(FEATURES.kickerS, wind, 9, 'steer', extra).spin, `${extra} ${wind}`).toBeGreaterThan(350)
    }
  })
})
