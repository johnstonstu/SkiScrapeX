/**
 * Air feel probe, part of `npm run tune` (not CI). Rides scripted regular-control inputs off
 * park kickers and prints what a player feels: how the spin rate builds and changes (the
 * biggest change in one step, any reversal), what the landing assist does to it, where the
 * rider lands, and how far a landing throws them off the line. AIR_TRACE=<scenario>[:<jump>]
 * prints a per-step trace of one scenario (on the first jump unless one is named).
 */
import { it } from 'vitest'
import { FIXED_DT, createSkiState, createSteadySlope, stepSkier, type SkiInput, type SkiState } from '../src/sim'
import { buildParkOverlay, popTop, FEATURES, PRO_KICKER, BIG_KICKER, footprintOf, type FeatureSpec, type PlacedFeature } from '../src/world/park'
import { snapLipSpeed } from '../src/app/parkPace'

const deg = (r: number) => (r * 180) / Math.PI
const out = (s: string) => process.stdout.write(s + '\n')

interface Cue {
  /** Metres to the lip (negative before it), seconds in the air, spin so far (deg), the rider. */
  toLip: number
  air: number
  spin: number
  s: SkiState
}
type Script = (c: Cue) => Partial<SkiInput>

/** Each scenario is what a player does with the regular controls (arcade feel). */
const SCENARIOS: Record<string, Script> = {
  // Wind up right in the crouch for the last 6 m, let go of jump at the lip, hold right until about 270, then let go.
  prewind360: (c) => (c.air === 0 ? { jump: c.toLip > -8 && c.toLip < -0.4, steer: c.toLip > -6 ? 1 : 0 } : { steer: c.spin < 270 ? 1 : 0 }),
  // No wind-up: stick right from the takeoff until about 270, then let go.
  stick360: (c) => (c.air === 0 ? {} : { steer: c.spin < 270 ? 1 : 0 }),
  // Stick right held for the whole air (a player going for as much as they can).
  holdAll: (c) => (c.air === 0 ? {} : { steer: 1 }),
  // A tap: stick right for 0.3 s after takeoff.
  tap: (c) => (c.air === 0 ? {} : { steer: c.air < 0.3 ? 1 : 0 }),
  // Let go of jump 0.15 s early (on the ramp face) with the wind-up held.
  earlyPop: (c) => (c.air === 0 ? { jump: c.toLip > -8 && c.toLip < -0.15 * Math.hypot(c.s.vx, c.s.vz), steer: c.toLip > -6 ? 1 : 0 } : { steer: c.spin < 270 ? 1 : 0 }),
  // Tucking into the jump (Up held) and popping at the lip, no other input.
  tuckPop: (c) => (c.air === 0 ? { tuck: true, pitch: 1, jump: c.toLip > -8 && c.toLip < -0.4 } : { tuck: true, pitch: 1 }),
  // A grab held through a 360.
  grab360: (c) => (c.air === 0 ? { jump: c.toLip > -8 && c.toLip < -0.4, steer: c.toLip > -6 ? 1 : 0 } : { steer: c.spin < 270 ? 1 : 0, grab: c.air > 0.25 && c.air < 1.2, grabKind: 'mute' }),
  // Back flip: pull back for 0.5 s after the pop.
  backflip: (c) => (c.air === 0 ? { jump: c.toLip > -8 && c.toLip < -0.4 } : { pitch: c.air < 0.5 ? -1 : 0 }),
  // Wind-up only: a direction held in the crouch, nothing in the air (the thrown spin rides by itself).
  windOnly: (c) => (c.air === 0 ? { jump: c.toLip > -8 && c.toLip < -0.4, steer: c.toLip > -6 ? 1 : 0 } : {}),
  // Wind-up and the stick held all the way (as much as there is).
  windHold: (c) => (c.air === 0 ? { jump: c.toLip > -8 && c.toLip < -0.4, steer: c.toLip > -6 ? 1 : 0 } : { steer: 1 }),
  // Going for a 540: stick right until about 450, then let go.
  stick540: (c) => (c.air === 0 ? {} : { steer: c.spin < 450 ? 1 : 0 }),
  // A 360 checked: stick right to 200, then left (against it) for the rest.
  check: (c) => (c.air === 0 ? {} : { steer: c.spin < 200 && c.air < 0.9 ? 1 : -1 }),
  // A change of grabs: mute for 0.5 s, then japan.
  grabSwap: (c) => (c.air === 0 ? {} : { grab: c.air > 0.2 && c.air < 1.5, grabKind: c.air < 0.75 ? 'mute' : 'japan' }),
  // A backflip with a grab held through it.
  flipGrab: (c) => (c.air === 0 ? { jump: c.toLip > -8 && c.toLip < -0.4 } : { pitch: c.air < 0.5 ? -1 : 0, grab: c.air > 0.2 && c.air < 1.2, grabKind: 'safety' }),
}

interface Row {
  air: number
  spinDeg: number
  flipDeg: number
  grade: string
  spinErr: number
  maxJerk: number
  reversals: number
  rateAtAssist: number
  rateAfterAssist: number
  /** Seconds before touchdown the rotation was already at rest (spotting the landing). */
  spot: number
  /** Degrees the spin was off a landable stop at touchdown. */
  landErr: number
  drift: number
  /** How hard it came down: the landing's equivalent fall height, m (perfect under 1.3 on the regular controls). */
  efh: number
  offLine: number
  kmhOut: number
  name: string
}

function ride(spec: FeatureSpec, kmh: number, script: Script, trace = false): Row {
  const slope = createSteadySlope(12, { width: 400, depth: 3000 })
  const heightAt = (x: number, z: number) => slope.sampleTerrain(x, z)?.height ?? Number.NaN
  const placed: PlacedFeature = { spec, x: 200, z: 400, dirX: 0, dirZ: 1, footprint: footprintOf(spec), halfWidth: 5 }
  const park = buildParkOverlay([placed], slope.sampleTerrain, heightAt)
  const lipZ = findLip(park.sampleTerrain, kmh)
  const s = createSkiState({ x: 200, z: 350, heading: 0 })
  s.y = park.sampleTerrain(200, 350)!.height
  s.vz = kmh / 3.6
  let airAt = -1
  let landedAt = -1
  let landX = 0
  let lastRate = 0
  let maxJerk = 0
  let reversals = 0
  let rateAtAssist = NaN
  let rateAfterAssist = NaN
  let spinDeg = 0
  let flipDeg = 0
  let kmhOut = 0
  let offLine = 0
  let restSince = -1
  let spot = 0
  let landErr = 0
  for (let t = 0; t < 14; t += FIXED_DT) {
    // Hold the approach speed until 5 m before the lip, as the feel probe does.
    if (airAt < 0 && s.z < lipZ - 5) {
      const v = Math.hypot(s.vx, s.vy, s.vz)
      const k = kmh / 3.6 / v
      s.vx *= k
      s.vy *= k
      s.vz *= k
    }
    const air = airAt >= 0 && landedAt < 0 ? t - airAt : 0
    const spin = s.air ? Math.abs(deg(s.air.spin)) : 0
    const cue: Cue = { toLip: s.z - lipZ, air: s.air ? Math.max(air, 1e-6) : 0, spin, s }
    const input: SkiInput = { steer: 0, brake: 0, tuck: false, feel: 'arcade', ...(landedAt < 0 ? script(cue) : {}) }
    const before = s.air ? { rate: s.air.spinRate, ttl: s.air.timeToLand } : null
    stepSkier(s, input, park.sampleTerrain, FIXED_DT)
    if (!s.grounded && airAt < 0 && s.z > lipZ - 30) {
      airAt = t
      // The park assist trims the lip speed into the landing window at takeoff, as in the game.
      if (placed.window) snapLipSpeed(s, placed.window, 1, popTop(placed, s.air?.popUp ?? 0))
    }
    if (s.air) {
      spinDeg = deg(s.air.spin)
      flipDeg = deg(s.air.flip)
      const rate = s.air.spinRate
      if (before) {
        maxJerk = Math.max(maxJerk, Math.abs(deg(rate - lastRate)) / FIXED_DT)
        if (Math.abs(lastRate) > 0.3 && Math.abs(rate) > 0.3 && Math.sign(rate) !== Math.sign(lastRate)) reversals++
        if (Number.isNaN(rateAtAssist) && before.ttl < 0.85 && airAt >= 0) {
          rateAtAssist = deg(lastRate)
          rateAfterAssist = deg(rate)
        }
      }
      lastRate = rate
      const still = Math.abs(rate) < 0.2 && Math.abs(s.air.flipRate) < 0.2
      if (!still) restSince = -1
      else if (restSince < 0) restSince = t
      if (trace && airAt >= 0) out(`  t ${(t - airAt).toFixed(3)} spin ${deg(s.air.spin).toFixed(1)} rate ${deg(rate).toFixed(0)} flip ${deg(s.air.flip).toFixed(0)} ttl ${s.air.timeToLand.toFixed(2)} steer ${input.steer.toFixed(2)}`)
    }
    if (airAt >= 0 && landedAt < 0 && s.grounded && !s.air) {
      landedAt = t
      spot = restSince >= 0 ? t - restSince : 0
      landErr = Math.abs(spinDeg - Math.round(spinDeg / 180) * 180)
      landX = s.x
      kmhOut = Math.hypot(s.vx, s.vz) * 3.6
    }
    if (landedAt >= 0) {
      offLine = Math.max(offLine, Math.abs(s.x - 200))
      if (t - landedAt > 2) break
    }
  }
  const trick = s.trick
  const travel = Math.atan2(-s.vx, s.vz)
  return {
    air: landedAt - airAt,
    spinDeg,
    flipDeg,
    grade: s.crashed > 0 ? 'crash' : trick?.grade ?? 'none',
    spinErr: deg(Math.abs(Math.atan2(Math.sin(s.heading - travel), Math.cos(s.heading - travel)))),
    maxJerk,
    reversals,
    rateAtAssist,
    rateAfterAssist,
    spot,
    landErr,
    drift: s.x - landX,
    efh: trick?.efh ?? Number.NaN,
    offLine,
    kmhOut,
    name: trick?.name ?? '-',
  }
}

/** The lip: where a rider at this speed leaves the snow with no input. */
function findLip(sample: ReturnType<typeof buildParkOverlay>['sampleTerrain'], kmh: number): number {
  const s = createSkiState({ x: 200, z: 350, heading: 0 })
  s.y = sample(200, 350)!.height
  s.vz = kmh / 3.6
  for (let t = 0; t < 10; t += FIXED_DT) {
    stepSkier(s, { steer: 0, brake: 0, tuck: false, feel: 'arcade' }, sample, FIXED_DT)
    if (!s.grounded && s.z > 380) return s.z
  }
  return 400
}

it('air feel', () => {
  const jumps: [string, FeatureSpec, number][] = [
    ['XL', FEATURES.kickerXL, 50],
    ['Pro', PRO_KICKER, 58],
    ['Big', BIG_KICKER, 72],
  ]
  const [traced, tracedJump] = (process.env.AIR_TRACE ?? '').split(':')
  for (const [label, spec, kmh] of jumps) {
    out(`\n${label} at ${kmh} km/h`)
    for (const [name, script] of Object.entries(SCENARIOS)) {
      const r = ride(spec, kmh, script, traced === name && label === (tracedJump || jumps[0][0]))
      out(
        `  ${name.padEnd(11)} air ${r.air.toFixed(2)} s  spin ${r.spinDeg.toFixed(0).padStart(5)}  flip ${r.flipDeg.toFixed(0).padStart(4)}  ${r.grade.padEnd(7)} off ${r.spinErr.toFixed(0).padStart(3)}°  ` +
          `max rate step ${(r.maxJerk / 1000).toFixed(1).padStart(5)}k°/s²  rev ${r.reversals}  assist ${Number.isNaN(r.rateAtAssist) ? '-' : `${r.rateAtAssist.toFixed(0)}→${r.rateAfterAssist.toFixed(0)}`}°/s  ` +
          `spot ${r.spot.toFixed(2)} s  err ${r.landErr.toFixed(0)}°  efh ${r.efh.toFixed(2)} m  ` +
          `out ${r.kmhOut.toFixed(0)} km/h  drift ${r.drift.toFixed(1)} m  "${r.name}"`,
      )
    }
  }
})
