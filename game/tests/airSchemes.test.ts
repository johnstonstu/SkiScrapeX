import { describe, expect, it } from 'vitest'
import { FIXED_DT, FREESTYLE, createSkiState, createSteadySlope, stepSkier, type SkiInput } from '../src/sim'
import { holdFlipThrow, holdSpinThrow } from '../src/sim/freestyle'
import { buildParkOverlay, FEATURES, PRO_KICKER, BIG_KICKER, MEGA_KICKER, footprintOf, popTop, type FeatureSpec, type PlacedFeature } from '../src/world/park'
import { snapLipSpeed } from '../src/app/parkPace'

/**
 * The test air schemes on the regular controls (`SkiInput.airScheme: 'hold'`, with or without a trick
 * stick of its own): the stick as it stands at the lip is the trick, independent of release timing. Ridden over each kicker at its intended speed, as tests/airReview.test.ts rides the classic one.
 */
const deg = (r: number) => (r * 180) / Math.PI
const FRAME = 1 / 60
const STEPS = Math.round(FRAME / FIXED_DT)

interface Cue { toLip: number; tLip: number; air: number }
interface Intent { steer?: number; pitch?: number; jump?: boolean; brake?: number; trick?: { x: number; y: number }; jumpAhead?: boolean; tuck?: boolean }

function ride(spec: FeatureSpec, script: (c: Cue) => Intent, scheme: 'classic' | 'hold' = 'hold') {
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
  let airAt = -1, landedAt = -1, popUp = 0, flip = 0, spin = 0, crashed = false, drift = 0
  const spinRates: number[] = []
  const flipRates: number[] = []
  for (let frame = 0; frame * FRAME < 14; frame++) {
    const air = airAt >= 0 && landedAt < 0 && !s.grounded ? Math.max(s.time - airAt, 1e-6) : 0
    const v = Math.max(Math.hypot(s.vx, s.vz), 1)
    const intent = landedAt < 0 ? script({ toLip: s.z - lipZ, tLip: -(s.z - lipZ) / v, air }) : {}
    const input: SkiInput = { steer: intent.steer ?? 0, brake: intent.brake ?? 0, tuck: intent.tuck ?? false, feel: 'arcade', jump: intent.jump ?? false, pitch: intent.pitch ?? 0, airScheme: scheme, trick: intent.trick, jumpAhead: intent.jumpAhead }
    for (let k = 0; k < STEPS; k++) {
      // Held at the intended speed until the run-in's last metres, as the park's pace assist would.
      if (airAt < 0 && s.z < lipZ - 5) {
        const kk = speed / Math.hypot(s.vx, s.vy, s.vz)
        s.vx *= kk; s.vy *= kk; s.vz *= kk
      }
      stepSkier(s, input, park.sampleTerrain, FIXED_DT)
      if (!s.grounded && airAt < 0 && s.z > lipZ - 30) {
        airAt = s.time
        drift = s.x - 200
        popUp = s.air?.popUp ?? 0
        snapLipSpeed(s, placed.window!, 1, popTop(placed, popUp))
      } else if (!s.grounded && airAt >= 0 && landedAt < 0 && (s.air?.popUp ?? 0) > popUp + 0.05 && s.time - airAt < 0.25) {
        popUp = s.air?.popUp ?? 0
        snapLipSpeed(s, placed.window!, 1, popTop(placed, popUp))
      }
      if (s.air && landedAt < 0) { flip = deg(s.air.flip); spin = deg(s.air.spin); if (k === 0) { spinRates.push(s.air.spinRate); flipRates.push(s.air.flipRate) } }
      if (airAt >= 0 && landedAt < 0 && s.grounded && !s.air) landedAt = s.time
      if (landedAt >= 0 && s.crashed > 0) crashed = true
    }
    if (landedAt >= 0 && s.time - landedAt > 1.5) break
  }
  const grade = landedAt < 0 ? 'no landing' : crashed ? 'crash' : s.trick?.grade ?? 'none'
  return { air: landedAt - airAt, flip, spin, grade, name: s.trick?.name ?? '-', crashed, drift, spinRates, flipRates, detail: `efh ${s.trick?.efh.toFixed(1)} spinErr ${s.trick?.spinErrDeg?.toFixed(0)} flipErr ${s.trick?.flipErrDeg?.toFixed(0)}` }
}

const KICKERS: [string, FeatureSpec][] = [
  ['S', FEATURES.kickerS], ['M', FEATURES.kickerM], ['L', FEATURES.kickerL], ['XL', FEATURES.kickerXL],
  ['Pro', PRO_KICKER], ['Big', BIG_KICKER], ['Mega', MEGA_KICKER],
]
const crouch = (c: Cue) => c.air === 0 && c.tLip < 0.4 && c.tLip > 0.025
/**
 * Stu's case: back held (the brake with it, as the stick sends) from `lead` seconds before the crouch,
 * which begins 0.4 s before the lip, until `letGo` seconds into the air. Latched, because braking moves the lip's time away.
 */
const backHeld = (letGo: number, lead = 0.4) => {
  let back = false, down = false
  return (c: Cue): Intent => {
    back ||= c.tLip < 0.4 + lead
    down ||= c.tLip < 0.4
    return { jump: down && c.air === 0 && c.tLip > 0.025, pitch: back && c.air < letGo ? -1 : 0, brake: back && c.air === 0 ? 1 : 0 }
  }
}
const row = (label: string, r: ReturnType<typeof ride>) => `${r.detail} ${label.padEnd(34)} air ${r.air.toFixed(2)} spin ${r.spin.toFixed(0).padStart(5)} flip ${r.flip.toFixed(0).padStart(5)} ${r.grade.padEnd(8)} ${r.name}`

describe('hold through: the throws', () => {
  it('a spin throw grows with the push and is nothing inside the dead zone', () => {
    expect(holdSpinThrow(0.2)).toBe(0)
    expect(holdSpinThrow(1)).toBeCloseTo(FREESTYLE.holdThrowMax, 6)
    expect(holdSpinThrow(-1)).toBeCloseTo(-FREESTYLE.holdThrowMax, 6)
    expect(holdSpinThrow(0.6)).toBeGreaterThan(FREESTYLE.holdThrowMin)
    expect(holdSpinThrow(0.6)).toBeLessThan(FREESTYLE.holdThrowMax)
  })
  it('a flip throw is its usual rate, faster only when the air needs it, and nothing when none fits', () => {
    expect(holdFlipThrow(0.7)).toBe(0)
    expect(holdFlipThrow(2.4)).toBeCloseTo(FREESTYLE.holdFlipBase, 6)
    // Less air asks for a faster flip, never past the cap.
    let last = 0
    let between = 0
    for (let left = 2.4; left > 0.7; left -= 0.02) {
      const rate = holdFlipThrow(left)
      if (rate === 0) break
      expect(rate).toBeGreaterThanOrEqual(last)
      expect(rate).toBeLessThanOrEqual(FREESTYLE.holdFlipMax + 1e-6)
      if (rate > FREESTYLE.holdFlipBase + 0.1) between++
      last = rate
    }
    expect(between).toBeGreaterThan(3)
  })
})

describe('hold through: back held into the lip is a backflip', () => {
  const lines: string[] = []
  for (const [label, spec] of KICKERS) {
    // Stu's case: back held from well before the crouch, through the lip, let go a beat into the air.
    // (The Small is slow enough that 0.4 s of brake before the crouch stops short of its lip.)
    const lead = label === 'S' ? 0.1 : 0.4
    const tap = ride(spec, backHeld(0.15, lead))
    // ...and never let go.
    const held = ride(spec, backHeld(9, lead))
    lines.push(row(`${label} back, let go after lip`, tap), row(`${label} back, held to the snow`, held))
    it(`${label}: lands it, let go or held`, () => {
      expect(tap.crashed, tap.name).toBe(false)
      expect(held.crashed, held.name).toBe(false)
      expect(['clean', 'perfect', 'none'], row(label, tap)).toContain(tap.grade)
      expect(['clean', 'perfect', 'none'], row(label, held)).toContain(held.grade)
    })
    // (The Medium's ride here brakes into the lip and leaves it slow, 0.86 s of air: see the Medium test below.)
    if (label !== 'S' && label !== 'M') {
      it(`${label}: one backflip let go, at least one held`, () => {
        expect(Math.abs(tap.flip + 360), row(label, tap)).toBeLessThan(20)
        expect(held.flip, row(label, held)).toBeLessThan(-340)
        expect(Math.abs(held.flip % 360) < 20 || Math.abs(held.flip % 360) > 340, row(label, held)).toBe(true)
      })
    } else {
      it(`${label}: too small for a flip, so none starts`, () => {
        expect(Math.abs(tap.flip), row(label, tap)).toBeLessThan(15)
        expect(Math.abs(held.flip), row(label, held)).toBeLessThan(15)
      })
    }
  }
  it('prints', () => console.log(lines.join('\n')))
})

describe('hold through: the lip sets the spin', () => {
  const lines: string[] = []
  for (const [label, spec] of KICKERS) {
    const runs = [0.02, 0.3, 0.6, 1, 9].map((hold) => ride(spec, (c) => ({ jump: crouch(c), steer: (c.air === 0 && c.tLip < 0.3) || (c.air > 0 && c.air < hold) ? 1 : 0 })))
    runs.forEach((r, i) => lines.push(row(`${label} right, held ${[0.02, 0.3, 0.6, 1, 9][i]} s of air`, r)))
    it(`${label}: every release time yields the same spin, and the run-in stays straight`, () => {
      const initial = runs[0]
      for (const r of runs) {
        expect(r.crashed, row(label, r)).toBe(false)
        expect(['clean', 'perfect'], row(label, r)).toContain(r.grade)
        expect(r.spinRates).toEqual(initial.spinRates)
        expect(Math.abs(r.drift), row(label, r)).toBeLessThan(1)
      }
      expect(Math.abs(initial.spin - Math.round(initial.spin / 180) * 180), row(label, runs[0])).toBeLessThan(15)
      expect(runs[4].spin, row(label, runs[4])).toBeGreaterThanOrEqual(label === 'S' ? 175 : 345)
    })
  }
  it('prints', () => console.log(lines.join('\n')))
})

describe('hold through: what does not trick', () => {
  const xl = FEATURES.kickerXL
  it('back held with no crouch into a lip is a backflip too (second pass: "it feels hard to flip")', () => {
    const r = ride(xl, (c) => ({ pitch: c.toLip > -6 ? -1 : 0, brake: c.air === 0 && c.toLip > -6 ? 1 : 0 }))
    expect(r.crashed).toBe(false)
    expect(Math.abs(r.flip + 360)).toBeLessThan(20)
  })
  it('back held with no crouch into a lip that is not a park jump is the brake, not a flip', () => {
    const r = ride(xl, (c) => ({ pitch: c.toLip > -6 ? -1 : 0, brake: c.air === 0 && c.toLip > -6 ? 1 : 0, jumpAhead: false }))
    expect(Math.abs(r.flip)).toBeLessThan(15)
  })
  it('with the flip inverted the tuck (stick forward, read as back) into a park jump does not flip', () => {
    const r = ride(xl, (c) => ({ pitch: c.toLip > -6 ? -1 : 0, tuck: true, jumpAhead: true }))
    expect(Math.abs(r.flip)).toBeLessThan(15)
  })
  it('forward held with no crouch is the tuck: rolling off the lip does not flip', () => {
    const r = ride(xl, (c) => ({ pitch: c.toLip > -6 ? 1 : 0 }))
    expect(Math.abs(r.flip)).toBeLessThan(15)
  })
  it('both together at the lip is a cork, not a flip', () => {
    const r = ride(BIG_KICKER, (c) => ({ jump: crouch(c), steer: c.tLip < 0.3 && c.air < 0.9 ? 1 : 0, pitch: c.tLip < 0.3 && c.air < 0.9 ? -1 : 0 }))
    expect(r.crashed).toBe(false)
    expect(r.name).toMatch(/Cork/)
  })
  it('the classic scheme is untouched: back held since before the crouch still does not flip', () => {
    const r = ride(xl, backHeld(9), 'classic')
    expect(Math.abs(r.flip)).toBeLessThan(60)
  })
})

describe('hold through: the rate is set at the throw', () => {
  const steady = (rates: number[]) => {
    // The share of the turning spent within 2% of one rate (the rest is starting and stopping).
    const top = Math.max(...rates.map(Math.abs))
    const run = rates.map(Math.abs).filter((r) => r > top * 0.98)
    return { top, share: run.length / rates.filter((r) => r !== 0).length }
  }
  it('a held spin neither speeds up nor slows down in the air, half push or full', () => {
    for (const push of [0.6, 1]) {
      const r = ride(MEGA_KICKER, (c) => ({ jump: crouch(c), steer: c.tLip < 0.3 ? push : 0 }))
      const s = steady(r.spinRates)
      expect(r.crashed).toBe(false)
      // The throw, plus the little a turning run-in carries into it.
      expect(s.top).toBeGreaterThanOrEqual(holdSpinThrow(push) - 0.01)
      expect(s.top).toBeLessThan(holdSpinThrow(push) + 0.6)
      expect(s.share).toBeGreaterThan(0.8)
    }
  })
  it('a grab does not speed the spin up, and the stick against it does not slow it', () => {
    const plain = ride(BIG_KICKER, (c) => ({ jump: crouch(c), steer: c.tLip < 0.3 && c.air < 0.5 ? 1 : 0 }))
    const fought = ride(BIG_KICKER, (c) => ({ jump: crouch(c), steer: c.tLip < 0.3 && c.air < 0.5 ? 1 : c.air > 0.6 ? -1 : 0 }))
    expect(fought.spin).toBeCloseTo(plain.spin, 0)
    expect(Math.max(...fought.spinRates)).toBeCloseTo(Math.max(...plain.spinRates), 2)
  })
  it('a flip turns at one rate', () => {
    const r = ride(BIG_KICKER, backHeld(9))
    const s = steady(r.flipRates)
    expect(s.share).toBeGreaterThan(0.45)
  })
  it('back pushed just after the lip cannot add a flip', () => {
    const r = ride(FEATURES.kickerXL, (c) => ({ jump: crouch(c), pitch: c.air > 0.1 && c.air < 0.4 ? -1 : 0 }))
    expect(r.crashed).toBe(false)
    expect(Math.abs(r.flip)).toBeLessThan(1)
  })
  it('back pushed once the window has closed does nothing, though a whole flip would still fit (Stu, 2026-12-09)', () => {
    const r = ride(FEATURES.kickerXL, (c) => ({ jump: crouch(c), pitch: c.air > 0.45 && c.air < 0.8 ? -1 : 0 }))
    expect(r.crashed).toBe(false)
    expect(Math.abs(r.flip)).toBeLessThan(5)
  })
  it('a spin pushed once the window has closed does nothing either', () => {
    const r = ride(FEATURES.kickerXL, (c) => ({ jump: crouch(c), steer: c.air > 0.45 ? 1 : 0 }))
    expect(r.crashed).toBe(false)
    expect(Math.abs(r.spin)).toBeLessThan(5)
  })
  it('back pushed too late for a whole flip does nothing', () => {
    const r = ride(FEATURES.kickerXL, (c) => ({ jump: crouch(c), pitch: c.air > 0.9 ? -1 : 0 }))
    expect(r.crashed).toBe(false)
    expect(Math.abs(r.flip)).toBeLessThan(5)
  })
  it('the Medium fits a backflip, popped at its speed', () => {
    const r = ride(FEATURES.kickerM, (c) => ({ jump: crouch(c), pitch: c.tLip < 0.3 ? -1 : 0 }))
    console.log(row('M back, crouched, no brake', r))
    expect(r.crashed).toBe(false)
    expect(Math.abs(r.flip + 360)).toBeLessThan(20)
  })
  it('a light pull back (0.45) is enough', () => {
    const r = ride(FEATURES.kickerXL, (c) => ({ jump: crouch(c), pitch: c.tLip < 0.3 && c.air < 0.2 ? -0.45 : 0 }))
    expect(Math.abs(r.flip + 360)).toBeLessThan(20)
  })
})

describe('trick stick: the right stick alone spins and flips', () => {
  const xl = FEATURES.kickerXL
  it('back on the trick stick at the lip, no crouch, is a backflip', () => {
    const r = ride(xl, (c) => ({ trick: { x: 0, y: c.toLip > -6 && c.air < 0.15 ? -1 : 0 } }))
    expect(r.crashed).toBe(false)
    expect(Math.abs(r.flip + 360)).toBeLessThan(20)
    expect(r.name).toMatch(/Backflip/)
  })
  it('a fresh right-stick input on the first airborne frame cannot initiate any rotation', () => {
    for (const [x, y] of [[1, 0], [0, -1], [-1, 1]]) {
      const r = ride(xl, (c) => ({ jump: crouch(c), trick: c.air ? { x, y } : { x: 0, y: 0 } }))
      expect([r.spin, r.flip]).toEqual([0, 0])
      expect(r.name).not.toMatch(/Cork/)
    }
  })
  it('the steering stick held over or back through the air does nothing', () => {
    const r = ride(xl, (c) => ({ jump: crouch(c), steer: c.air > 0 ? 1 : 0, pitch: c.air > 0 ? -1 : 0, trick: { x: 0, y: 0 } }))
    expect(Math.abs(r.spin)).toBeLessThan(10)
    expect(Math.abs(r.flip)).toBeLessThan(10)
  })
  it('steering to the lip with the left stick while the right calls a 360 keeps the line and spins', () => {
    const r = ride(xl, (c) => ({ jump: crouch(c), trick: { x: c.tLip < 0.3 && c.air < 0.6 ? 1 : 0, y: 0 } }))
    expect(r.crashed).toBe(false)
    expect(r.spin).toBeGreaterThanOrEqual(345)
    expect(Math.abs(r.drift)).toBeLessThan(0.2)
  })
})
