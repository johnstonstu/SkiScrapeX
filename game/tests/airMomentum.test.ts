/**
 * The regular controls' air (arcade feel, `Feel.carry`): rotation with momentum that comes to rest
 * on a landable stop, a pop that waits for the lip, a wind-up that keeps the line, and landings
 * that slide into line. Steer + body (the sim feel) keeps its own stick model.
 */
import { describe, expect, it } from 'vitest'
import { FEEL, FIXED_DT, FREESTYLE, createSkiState, createSteadySlope, stepSkier, trickName, type SkiEnv, type SkiInput, type SkiState } from '../src/sim'
import { grabChain, mainGrab, newAir, stepRotation, throwSpin, trickPoints, type AirState } from '../src/sim/freestyle'
import { buildParkOverlay, popTop, FEATURES, footprintOf, type PlacedFeature } from '../src/world/park'
import { snapLipSpeed } from '../src/app/parkPace'

const ARCADE = FEEL.arcade
const HALF = Math.PI
const offStop = (angle: number, unit = HALF) => Math.abs(angle - Math.round(angle / unit) * unit)

/** One air of `seconds` on the regular controls, with the sticks scripted by the time in the air. */
function fly(seconds: number, sticks: (t: number, air: AirState) => { steer?: number; pitch?: number; grab?: boolean; grabKind?: SkiInput['grabKind'] }, start?: (air: AirState) => void) {
  const air = newAir(0)
  air.timeToLand = seconds
  // Seed the throw on the ground. Later samples are airborne attempts to redirect it.
  const lip = sticks(0, air)
  if (lip.steer) air.spinRate = air.spinCruise = lip.steer * 6
  if (lip.pitch) air.flipThrow = lip.pitch
  start?.(air)
  const spinRates: number[] = []
  const flipRates: number[] = []
  let restBefore = 0
  for (let t = 0; air.timeToLand > FIXED_DT / 2; t += FIXED_DT) {
    const s = sticks(t, air)
    stepRotation(air, { steer: s.steer ?? 0, pitch: s.pitch ?? 0, grab: s.grab ?? false, grabKind: s.grabKind, feel: ARCADE }, FIXED_DT, true)
    spinRates.push(air.spinRate)
    flipRates.push(air.flipRate)
    if (Math.abs(air.spinRate) > 0.01 || Math.abs(air.flipRate) > 0.01) restBefore = air.timeToLand
  }
  const biggestStep = (rates: number[]) => rates.reduce((m, r, i) => (i ? Math.max(m, Math.abs(r - rates[i - 1]) / FIXED_DT) : m), 0)
  const reversals = (rates: number[]) => rates.filter((r, i) => i > 0 && Math.abs(r) > 0.3 && Math.abs(rates[i - 1]) > 0.3 && Math.sign(r) !== Math.sign(rates[i - 1])).length
  return { air, spinRates, flipRates, restBefore, jerk: Math.max(biggestStep(spinRates), biggestStep(flipRates)), reversals: reversals(spinRates) + reversals(flipRates) }
}

describe('rotation with momentum (regular controls)', () => {
  it('let go, a spin carries on and comes to rest on the next half turn, never turning back', () => {
    for (const seconds of [1.2, 1.6, 2.2]) {
      const r = fly(seconds, (t) => ({ steer: t < 0.35 ? 1 : 0 }))
      expect(offStop(r.air.spin)).toBeLessThan(1e-3)
      expect(r.air.spin).toBeGreaterThan(HALF * 0.99)
      expect(r.reversals).toBe(0)
      expect(r.spinRates.every((rate) => rate >= -1e-9)).toBe(true)
      // Round with a moment to spare: the rider spots the landing.
      expect(r.restBefore).toBeGreaterThanOrEqual(FREESTYLE.spotTime - 0.02)
    }
  })

  it('nothing changes the rate in one step: a spin winds up, slows and checks smoothly', () => {
    // Push, push against it (which does nothing since the trick is set at the lip), let go: no single step
    // changes the rate by more than a hard brake would (the old landing assist set it outright, up to 1,000 rad/s² in one step).
    const r = fly(2, (t) => ({ steer: t < 0.3 ? 1 : t < 0.5 ? -1 : 0 }))
    expect(r.jerk).toBeLessThan(2 * FREESTYLE.holdSpinSettle + 1)
    expect(offStop(r.air.spin)).toBeLessThan(1e-3)
  })

  it.each([-1, 1])('accepts a 200 ms Classic spin in direction %i without amplifying brushes or exceeding the cap', dir => {
    expect(throwSpin(dir * 0.035)).toBe(0)
    expect(Math.abs(throwSpin(dir * 0.1))).toBeLessThan(FREESTYLE.throwMax)
    expect(throwSpin(dir * 0.2)).toBe(dir * FREESTYLE.throwMax)
    expect(throwSpin(dir * 0.5)).toBe(dir * FREESTYLE.throwMax)
  })

  it('a full wind-up throws a spin that rides on to a 360 by itself, a light one to a 180', () => {
    const full = fly(1.6, () => ({}), (air) => { air.spinRate = throwSpin(FREESTYLE.windupFull) })
    expect(Math.round(full.air.spin / HALF)).toBe(2)
    expect(full.reversals).toBe(0)
    const light = fly(1.6, () => ({}), (air) => { air.spinRate = throwSpin(FREESTYLE.windupFull * 0.2) })
    expect(Math.round(light.air.spin / HALF)).toBe(1)
    // A brush of the stick in the crouch throws nothing.
    expect(throwSpin(FREESTYLE.windupFull * FREESTYLE.windupMinShare * 0.5)).toBe(0)
  })

  it('the same takeoff spins more the longer the air, and always lands on a stop', () => {
    let last = 0
    for (const seconds of [0.8, 1.2, 1.6, 2.0, 2.6]) {
      const r = fly(seconds, () => ({ steer: 1 }))
      const halves = Math.round(r.air.spin / HALF)
      expect(offStop(r.air.spin)).toBeLessThan(1e-3)
      expect(halves).toBeGreaterThanOrEqual(last)
      expect(r.reversals).toBe(0)
      last = halves
    }
    expect(last).toBeGreaterThanOrEqual(3)
  })

  it('set at the lip: a spin or a flip asked for after takeoff does not start', () => {
    const spin = fly(1.8, (t) => ({ steer: t > 0 ? 1 : 0 }))
    expect(Math.abs(spin.air.spin)).toBeLessThan(1e-6)
    const flip = fly(2.4, (t) => ({ pitch: t > 0 ? -1 : 0 }))
    expect(Math.abs(flip.air.flip)).toBeLessThan(1e-6)
    // At takeoff both still start from the stick alone.
    expect(fly(1.8, () => ({ steer: 1 })).air.spin).toBeGreaterThan(HALF * 0.99)
    expect(fly(2.4, () => ({ pitch: -1 })).air.flip).toBeLessThan(-2 * Math.PI * 0.99)
  })

  it('set at the lip: the stick against a spin neither stops it nor turns it back', () => {
    const letGo = fly(1.8, (t) => ({ steer: t < 0.3 ? 1 : 0 }))
    const against = fly(1.8, (t) => ({ steer: t < 0.3 ? 1 : -1 }))
    expect(against.air.spin).toBeCloseTo(letGo.air.spin, 3)
    expect(against.spinRates.every((rate) => rate >= -1e-9)).toBe(true)
    // The same for a flip.
    const flipLetGo = fly(2.4, (t) => ({ pitch: t < 0.3 ? -1 : 0 }))
    const flipAgainst = fly(2.4, (t) => ({ pitch: t < 0.3 ? -1 : 1 }))
    expect(flipAgainst.air.flip).toBeCloseTo(flipLetGo.air.flip, 3)
    expect(flipAgainst.flipRates.every((rate) => rate <= 1e-9)).toBe(true)
  })

  it('set at the lip: a spin that has stopped does not start again, either way round', () => {
    for (const again of [1, -1]) {
      const r = fly(2.4, (t) => ({ steer: t < 0.25 ? 0.4 : t > 1.4 ? again : 0 }))
      expect(Math.round(r.air.spin / HALF)).toBe(1)
      expect(offStop(r.air.spin)).toBeLessThan(1e-3)
    }
  })

  it('set at the lip: held on, a spin keeps the launch rate (a grab does not hurry it)', () => {
    const r = fly(3, (t) => ({ steer: 1, grab: t > 0.5 }))
    const at = (t: number) => r.spinRates[Math.round(t / FIXED_DT)]
    const set = at(0.02)
    for (const t of [0.5, 0.8, 1.2, 1.6]) expect(at(t)).toBeLessThan(set + 0.05)
    expect(r.air.spin).toBeGreaterThan(HALF * 2.99)
  })

  it('the stick against a spin does nothing: it comes to rest on the stop it was going to and stays there', () => {
    const r = fly(1.8, (t, air) => ({ steer: air.spin < (200 * Math.PI) / 180 && t < 0.9 ? 1 : -1 }))
    expect(offStop(r.air.spin)).toBeLessThan(1e-3)
    expect(r.spinRates).toEqual(fly(1.8, () => ({ steer: 1 })).spinRates)
    expect(r.reversals).toBe(0)
  })

  it('let go mid flip, it finishes round to the feet', () => {
    const r = fly(1.6, (t) => ({ pitch: t < 0.5 ? -1 : 0 }))
    expect(offStop(r.air.flip, 2 * Math.PI)).toBeLessThan(1e-3)
    expect(Math.round(r.air.flip / (2 * Math.PI))).toBe(-1)
    expect(r.reversals).toBe(0)
  })

  it.each([true, false])('tucking and extending trim an existing spin smoothly and never start one, assist %s', (assist) => {
    function ride(rate: number, posture: number) {
      const a = newAir(0)
      a.timeToLand = 1.75
      a.spinRate = a.spinCruise = rate
      const rates = []
      while (a.timeToLand > 0) {
        stepRotation(a, { steer: -1, pitch: 1, grab: false, posture, feel: ARCADE }, FIXED_DT, assist)
        rates.push(a.spinRate)
      }
      return { spin: a.spin, rates }
    }
    for (const direction of [-1, 1]) {
      const neutral = ride(direction * 5, 0)
      for (const pose of [-1, 1]) {
        const adjusted = ride(direction * 5, pose)
        const delta = (adjusted.spin - neutral.spin) * direction * pose
        expect(delta).toBeGreaterThan(0.05)
        expect(delta).toBeLessThan(0.21)
        expect(adjusted.rates.every((v) => v * direction >= 0 && Math.abs(v) <= 5 * 1.045)).toBe(true)
        expect(Math.abs(adjusted.rates[0] - neutral.rates[0])).toBeLessThan(0.02)
        expect(ride(0, pose).spin).toBe(0)
      }
    }
  })

  it('a change of grabs is named and scores the change', () => {
    const swap = fly(1.6, (t) => ({ grab: t > 0.2 && t < 1.3, grabKind: t < 0.75 ? 'mute' : 'japan' }))
    expect(grabChain(swap.air)).toEqual(['mute', 'japan'])
    expect(trickName(0, 0, mainGrab(swap.air), false, 0, null, '', grabChain(swap.air))).toBe('Mute to Japan')
    const one = fly(1.6, (t) => ({ grab: t > 0.2 && t < 1.3, grabKind: 'mute' }))
    expect(grabChain(one.air)).toEqual(['mute'])
    expect(trickName(0, 0, mainGrab(one.air), false, 0, null, '', grabChain(one.air))).toBe('Mute')
    expect(trickPoints(swap.air, 'clean')).toBeGreaterThan(trickPoints(one.air, 'clean') + FREESTYLE.grabChangePoints * 0.9)
    // A tap of another grab on the way is not a change.
    const tap = fly(1.6, (t) => ({ grab: t > 0.2 && t < 1.3, grabKind: t > 0.7 && t < 0.78 ? 'japan' : 'mute' }))
    expect(grabChain(tap.air)).toEqual(['mute'])
  })

  it('steer + body keeps its own stick: a let-go spin is not carried round', () => {
    const air = newAir(0)
    air.timeToLand = 5
    for (let t = 0; t < 1.5; t += FIXED_DT) stepRotation(air, { steer: t < 0.35 ? 1 : 0, pitch: 0, grab: false, feel: FEEL.sim }, FIXED_DT, false)
    expect(air.spinRate).toBe(0)
    expect(air.spin).toBeLessThan(HALF * 0.9)
  })
})

/** A rider on a park kicker with the regular controls, scripted by metres to the lip. */
function kicker(script: (toLip: number, s: SkiState, airTime: number) => Partial<SkiInput>, feel: 'arcade' | 'sim' = 'arcade', kmh = 50, env: SkiEnv = {}) {
  const slope = createSteadySlope(12, { width: 400, depth: 3000 })
  const heightAt = (x: number, z: number) => slope.sampleTerrain(x, z)?.height ?? Number.NaN
  const spec = FEATURES.kickerXL
  const placed: PlacedFeature = { spec, x: 200, z: 400, dirX: 0, dirZ: 1, footprint: footprintOf(spec), halfWidth: 5 }
  const park = buildParkOverlay([placed], slope.sampleTerrain, heightAt)
  // The lip: where this speed leaves the snow with no input.
  const lipOf = () => {
    const s = createSkiState({ x: 200, z: 350, heading: 0 })
    s.y = park.sampleTerrain(200, 350)!.height
    s.vz = kmh / 3.6
    for (let t = 0; t < 10; t += FIXED_DT) {
      stepSkier(s, { steer: 0, brake: 0, tuck: false, feel }, park.sampleTerrain, FIXED_DT)
      if (!s.grounded && s.z > 380) return s.z
    }
    return 400
  }
  const lipZ = lipOf()
  const s = createSkiState({ x: 200, z: 350, heading: 0 })
  s.y = park.sampleTerrain(200, 350)!.height
  s.vz = kmh / 3.6
  let takeoff: { z: number; vy: number; x: number; quick: number } | null = null
  let airAt = -1
  let landed: { x: number; t: number; spin: number; flip: number } | null = null
  let maxFlip = 0
  for (let t = 0; t < 12; t += FIXED_DT) {
    if (airAt < 0 && s.z < lipZ - 5) {
      // Hold the approach speed until 5 m out.
      const k = kmh / 3.6 / Math.hypot(s.vx, s.vy, s.vz)
      s.vx *= k
      s.vy *= k
      s.vz *= k
    }
    const airTime = airAt >= 0 ? t - airAt : 0
    const input: SkiInput = { steer: 0, brake: 0, tuck: false, feel, ...(landed ? {} : script(s.z - lipZ, s, airTime)) }
    stepSkier(s, input, park.sampleTerrain, FIXED_DT, env)
    if (!s.grounded && airAt < 0 && s.z > lipZ - 30) {
      airAt = t
      // As it left the lip, before the park's speed trim (which scales the whole launch).
      takeoff = { z: s.z, vy: s.vy, x: s.x, quick: s.air?.quick ?? 0 }
      if (placed.window) snapLipSpeed(s, placed.window, 1, popTop(placed, s.air?.popUp ?? 0))
    }
    if (s.air) maxFlip = Math.max(maxFlip, Math.abs(s.air.flip))
    if (airAt >= 0 && !landed && s.grounded && !s.air) landed = { x: s.x, t: t - airAt, spin: s.trick?.spinDeg ?? 0, flip: maxFlip }
    if (landed && t - airAt - landed.t > 1.5) break
  }
  return { s, lipZ, takeoff: takeoff!, landed: landed!, trick: s.trick }
}

describe('the pop, the wind-up and the landing on a kicker (regular controls)', () => {
  it('let go of jump a beat before the lip, the pop waits for the lip', () => {
    const plain = kicker(() => ({}))
    const early = kicker((toLip, s) => ({ jump: toLip > -8 && toLip < -0.12 * Math.hypot(s.vx, s.vz) }))
    // Leaves at the lip, not off the ramp face, and with the pop on top of the kicker's throw.
    expect(early.takeoff.z).toBeGreaterThan(early.lipZ - 1)
    expect(early.takeoff.vy).toBeGreaterThan(plain.takeoff.vy + 1)
    expect(early.landed.t).toBeGreaterThan(plain.landed.t)
  })

  it('a full crouch and a direction into the lip is a jump spun by hand, never a hop 180', () => {
    const r = kicker((toLip, s, air) => (air === 0 ? { jump: toLip > -8 && toLip < -0.4, steer: toLip > -6 ? 1 : 0 } : {}))
    expect(r.takeoff.quick).toBe(0)
    expect(r.trick?.spinDeg).toBeGreaterThanOrEqual(360)
    expect(r.trick?.grade).not.toBe('crash')
  })

  it('a wind-up into the lip keeps the line instead of turning off the jump', () => {
    const r = kicker((toLip, s, air) => (air === 0 ? { jump: toLip > -8 && toLip < -0.4, steer: toLip > -6 ? 1 : 0 } : {}))
    expect(Math.abs(r.takeoff.x - 200)).toBeLessThan(1)
  })

  it('a quick touch of the stick in the crouch still steers', () => {
    const touched = kicker((toLip) => ({ jump: toLip > -8 && toLip < -0.4, steer: toLip > -3 && toLip < -2.4 ? 1 : 0 }))
    const straight = kicker((toLip) => ({ jump: toLip > -8 && toLip < -0.4 }))
    expect(Math.abs(touched.takeoff.x - straight.takeoff.x)).toBeGreaterThan(0.02)
  })

  it('the tuck held into a popped jump does not flip; pulled back once crouched, it backflips', () => {
    const tuck = kicker((toLip, s, air) => (air === 0 ? { tuck: true, pitch: 1, jump: toLip > -8 && toLip < -0.4 } : { tuck: true, pitch: 1 }))
    expect(tuck.landed.flip).toBeLessThan(0.3)
    const pull = kicker((toLip, s, air) => (air === 0 ? { jump: toLip > -8 && toLip < -0.4, ...(toLip > -3 ? { pitch: -1, brake: 1 } : {}) } : { pitch: air < 0.5 ? -1 : 0 }))
    expect(pull.trick?.flips).toBe(1)
    expect(pull.trick?.name).toContain('Backflip')
  })

  it('let go of jump just after leaving the lip, it still pops', () => {
    // Held all the way down is no pop at all.
    const held = kicker((toLip) => ({ jump: toLip > -8 }))
    const late = kicker((toLip, s, air) => ({ jump: toLip > -8 && air < 0.05 }))
    expect(late.landed.t).toBeGreaterThan(held.landed.t + 0.1)
  })

  it('a landing a little off the line slides into line on the regular controls, not on steer + body or off a short hop', () => {
    const offLine = (feel: 'arcade' | 'sim', up = 4) => {
      const slope = createSteadySlope(14, { width: 400, depth: 3000 })
      const s = createSkiState({ x: 200, z: 300, heading: 0 })
      s.y = slope.sampleTerrain(200, 300)!.height + 0.05
      s.vz = 12
      s.vy = up
      s.grounded = false
      s.heading = (14 * Math.PI) / 180
      let after = Infinity
      let pivotRate: number | undefined
      for (let t = 0; t < 4; t += FIXED_DT) {
        const wasAir = !s.grounded
        stepSkier(s, { steer: 0, brake: 0, tuck: false, feel }, slope.sampleTerrain, FIXED_DT)
        if (wasAir && s.grounded) {
          pivotRate = s.pivotRate
          after = t
        }
        if (t > after + 0.4) break
      }
      const travel = Math.atan2(-s.vx, s.vz)
      return { pivotRate, off: Math.abs(Math.atan2(Math.sin(s.heading - travel), Math.cos(s.heading - travel))), grade: s.trick?.grade }
    }
    const arcade = offLine('arcade')
    expect(arcade.pivotRate).toBe(FREESTYLE.lineUpRate)
    expect(arcade.off).toBeLessThan((3 * Math.PI) / 180)
    expect(arcade.grade).not.toBe('crash')
    expect(offLine('sim').pivotRate).toBeUndefined()
    // Off a mogul the skis are off the line because you are turning: left as they are.
    expect(offLine('arcade', -2).pivotRate).toBeUndefined()
  })
})

describe('grab names on skis and on a board', () => {
  it("on a snowboard the back hand's grabs are an Indy and a Stalefish, on skis a Critical and a Safety", () => {
    expect(trickName(Math.PI * 2, 0, 'critical', false, 0, null, '', [], true)).toBe('360 Indy')
    expect(trickName(0, 0, 'safety', false, 0, null, '', ['mute', 'safety'], true)).toBe('Mute to Stalefish')
    expect(trickName(Math.PI * 2, 0, 'critical', false)).toBe('360 Critical')
    expect(trickName(0, 0, 'mute', false, 0, null, '', [], true)).toBe('Mute')
    // Through the sim: the board's flag rides in on the ski model.
    const grabbed = (toLip: number, _s: SkiState, air: number): Partial<SkiInput> => ({ jump: toLip > -8 && toLip < -0.4, grab: air > 0.2 && air < 1.1, grabKind: 'critical' })
    expect(kicker(grabbed, 'arcade', 50, { ski: { sidecutRadius: 8, floatScale: 1.35, board: true } }).trick?.name).toBe('Indy')
    expect(kicker(grabbed).trick?.name).toBe('Critical')
  })
})
