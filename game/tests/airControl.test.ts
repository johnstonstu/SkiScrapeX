import { describe, expect, it, vi } from 'vitest'
import { FIXED_DT, FREESTYLE, createSkiState, createSteadySlope, stepSkier, trickName, type SkiInput, type TrickEvent } from '../src/sim'
import { newAir, spinShapeFactor, stepRotation, stepWindup, trickPoints, windupSpin } from '../src/sim/freestyle'
import { CRASH_KEEP, COMBO_FLOW_SPEED, createTrickFeed } from '../src/app/tricks'
import { AIR_MOVES, airMove, createAirLine, holdSpeed } from '../src/tools/labAir'

/**
 * Air control (0.9.67): rotation is momentum set by the wind-up, the body's shape changes how
 * fast it turns, the stick trims, and the landing assist works through shape. The wider table
 * is `npm run tune` (tuning/airControl.test.ts).
 */
type Stick = { steer?: number; pitch?: number; grab?: boolean; tuck?: boolean }
const deg = (r: number) => (r * 180) / Math.PI
/** The rotation landed, to the half turn, degrees. */
const landed = (r: number) => Math.round(Math.abs(r) / Math.PI) * 180

/** Fly `seconds` of air from a wind-up; `plan(t)` is the input. Returns the air and the largest change of rate in one step, rad/s². */
function fly(windup: number, seconds: number, assist: boolean, plan: (t: number) => Stick = () => ({})) {
  const air = newAir(windup)
  let snap = 0
  let last = air.spinRate
  let lastFlip = 0
  for (let t = 0; t < seconds - 1e-9; t += FIXED_DT) {
    air.timeToLand = seconds - t
    const p = plan(t)
    stepRotation(air, { steer: p.steer ?? 0, pitch: p.pitch ?? 0, grab: p.grab ?? false, tuck: p.tuck }, FIXED_DT, assist)
    snap = Math.max(snap, Math.abs(air.spinRate - last) / FIXED_DT, Math.abs(air.flipRate - lastFlip) / FIXED_DT)
    last = air.spinRate
    lastFlip = air.flipRate
  }
  const spinOff = Math.abs(air.spin - Math.round(air.spin / Math.PI) * Math.PI)
  const flipOff = Math.abs(air.flip - Math.round(air.flip / (2 * Math.PI)) * 2 * Math.PI)
  return { air, snap, spinOff, flipOff }
}

describe('wind-up', () => {
  it('builds while a direction is held in the crouch and fades once it is let go', () => {
    let w = 0
    for (let t = 0; t < 0.1; t += FIXED_DT) w = stepWindup(w, 1, true, FIXED_DT)
    const light = w
    expect(light).toBeGreaterThan(0.25)
    expect(light).toBeLessThan(0.5)
    for (let t = 0; t < 0.3; t += FIXED_DT) w = stepWindup(w, 1, true, FIXED_DT)
    expect(w).toBe(1)
    // Let go a tenth of a second before the lip: most of the set is still there.
    for (let t = 0; t < 0.1; t += FIXED_DT) w = stepWindup(w, 0, false, FIXED_DT)
    expect(w).toBeGreaterThan(0.55)
    expect(w).toBeLessThan(0.7)
  })

  it('a light set is a slow spin, a full set a fast one, and no set is a straight air', () => {
    expect(windupSpin(0.05)).toBe(0)
    expect(windupSpin(0.2)).toBeGreaterThan(FREESTYLE.spinBaseMin)
    expect(windupSpin(0.2)).toBeLessThan(FREESTYLE.spinBaseMin + 0.5)
    expect(windupSpin(1)).toBeCloseTo(FREESTYLE.spinBaseMax, 6)
    expect(windupSpin(-1)).toBeCloseTo(-FREESTYLE.spinBaseMax, 6)
  })

  it('setting a spin on the run-in does not carve the rider far off the line', () => {
    const slope = createSteadySlope(20, { width: 4000, depth: 8000 })
    const s = createSkiState({ x: 2000, z: 100, heading: 0 })
    s.y = slope.sampleTerrain(2000, 100)!.height
    s.vz = s.speed = 60 / 3.6
    const idle: SkiInput = { steer: 0, brake: 0, tuck: false }
    for (let t = 0; t < 0.6; t += FIXED_DT) stepSkier(s, { ...idle, jump: true }, slope.sampleTerrain, FIXED_DT)
    for (let t = 0; t < FREESTYLE.windupTime; t += FIXED_DT) stepSkier(s, { ...idle, jump: true, steer: 1 }, slope.sampleTerrain, FIXED_DT)
    stepSkier(s, { ...idle, steer: 1 }, slope.sampleTerrain, FIXED_DT)
    expect(s.grounded).toBe(false)
    expect(s.air!.spinBase).toBeCloseTo(FREESTYLE.spinBaseMax, 1)
    // Travel has turned only a few degrees, and the turn the skis made counts as rotation done.
    expect(Math.abs(deg(Math.atan2(-s.vx, s.vz)))).toBeLessThan(8)
    expect(Math.abs(s.air!.spin)).toBeGreaterThan(0.1)
  })
})

describe('spin speed', () => {
  it('carries its momentum with the stick let go', () => {
    const { air } = fly(1, 2, false)
    expect(air.spinBase).toBeCloseTo(FREESTYLE.spinBaseMax, 6)
    expect(deg(air.spinRate)).toBeGreaterThan(220)
  })

  it('pulling in speeds it up and opening out slows it down, across about 120 to 520 degrees a second', () => {
    const open = fly(0.15, 1.5, false).air
    const tucked = fly(1, 1.5, false, () => ({ tuck: true })).air
    expect(deg(open.spinRate)).toBeGreaterThan(115)
    expect(deg(open.spinRate)).toBeLessThan(135)
    expect(deg(tucked.spinRate)).toBeGreaterThan(505)
    expect(deg(tucked.spinRate)).toBeLessThan(525)
    // A grab pulls the rider in too.
    const grabbed = fly(1, 1.5, false, () => ({ grab: true })).air
    expect(grabbed.spinRate).toBeCloseTo(tucked.spinRate, 3)
    expect(spinShapeFactor(1) / spinShapeFactor(0)).toBeCloseTo(FREESTYLE.shapeTuck / FREESTYLE.shapeOpen, 6)
  })

  it('the stick alone builds less than a full set, trims an existing spin and brakes one', () => {
    const stick = fly(0, 1.5, false, () => ({ steer: 1 })).air
    expect(stick.spinBase).toBeCloseTo(FREESTYLE.spinStickMax, 6)
    expect(stick.spinBase!).toBeLessThan(FREESTYLE.spinBaseMax)
    // Into a full set it adds nothing; against it, it slows the spin.
    expect(fly(1, 1, false, () => ({ steer: 1 })).air.spinBase).toBeCloseTo(FREESTYLE.spinBaseMax, 6)
    expect(fly(1, 0.3, false, () => ({ steer: -1 })).air.spinBase!).toBeLessThan(FREESTYLE.spinBaseMax - 2)
  })

  it('a tap of the stick that barely turns the skis is checked, not left drifting', () => {
    const { air } = fly(0, 1.5, false, (t) => ({ steer: t < 0.08 ? 1 : 0 }))
    expect(air.spinRate).toBe(0)
    expect(Math.abs(air.spin)).toBeLessThan(0.3)
  })
})

describe('blended axes', () => {
  it('pitch on a slow spin flips with a twist; on a fast spin it corks', () => {
    const slow = fly(0.15, 1.2, false, (t) => ({ pitch: t < 0.8 ? -1 : 0 })).air
    expect(Math.abs(slow.flip)).toBeGreaterThan(2)
    expect(Math.abs(slow.spin)).toBeGreaterThan(1.5)
    const fast = fly(1, 1.2, false, (t) => ({ pitch: t < 0.8 ? -1 : 0, tuck: true })).air
    expect(Math.abs(fast.flip)).toBeLessThan(0.3)
    expect(fast.corkTime).toBeGreaterThan(0.4)
  })
})

describe('landing assist', () => {
  const plans: Record<string, [number, (t: number, T: number) => Stick]> = {
    'light set': [0.3, () => ({})],
    'full set': [1, () => ({})],
    'full set tucked': [1, () => ({ tuck: true })],
    'full set, grab': [1, (t, T) => ({ grab: t > 0.2 * T && t < 0.7 * T })],
    'stick held': [0, () => ({ steer: 1 })],
    'backflip held': [0, () => ({ pitch: -1 })],
    'backflip held tucked': [0, () => ({ pitch: -1, tuck: true })],
    'cork': [1, (t, T) => ({ pitch: t > 0.1 && t < 0.6 * T ? -1 : 0, tuck: true })],
  }

  it('lines every rotation up, from a park hop to a four second drop, without a snap in the rate', () => {
    for (const [name, [windup, plan]] of Object.entries(plans)) {
      for (const T of [0.8, 1.2, 1.6, 2, 2.5, 3, 4]) {
        const r = fly(windup, T, true, (t) => plan(t, T))
        expect(deg(r.spinOff), `${name} ${T} s spin`).toBeLessThan(3)
        expect(deg(r.flipOff), `${name} ${T} s flip`).toBeLessThan(9)
        expect(Math.abs(r.air.cork), `${name} ${T} s cork`).toBeLessThan(0.15)
        // The old assist overwrote the rate: jumps of 400 to 1000 rad/s² in one step.
        expect(r.snap, `${name} ${T} s snap`).toBeLessThan(130)
      }
    }
  })

  it('works through body shape: opens the rider out to slow a spin, pulls in to finish one', () => {
    // 2.0 s, full set, open: heading for about 450 degrees, so the rider is pulled in to make 540.
    const finish = fly(1, 2, true)
    expect(landed(finish.air.spin)).toBe(540)
    // 2.0 s, full set, held tucked for the first half: heading past 720, opened out to land it.
    let least = 1
    const slow = fly(1, 2, true, (t) => ({ tuck: t < 1 }))
    const air = newAir(1)
    for (let t = 0; t < 2 - 1e-9; t += FIXED_DT) {
      air.timeToLand = 2 - t
      stepRotation(air, { steer: 0, pitch: 0, grab: false, tuck: t < 1 }, FIXED_DT, true)
      if (t > 1.2) least = Math.min(least, air.shape!)
    }
    expect(landed(slow.air.spin)).toBe(720)
    expect(least).toBeLessThan(0.3)
  })

  it('the rider’s own shape picks the landing: the same set is a 360 opened out and a 540 pulled in', () => {
    expect(landed(fly(1, 1.2, true).air.spin)).toBe(360)
    expect(landed(fly(1, 1.2, true, () => ({ tuck: true })).air.spin)).toBe(540)
  })

  it('does not start a flip there is no time to finish, and with the assist off nothing is corrected', () => {
    const refused = fly(0, 0.8, true, () => ({ pitch: -1 }))
    expect(Math.abs(refused.air.flip)).toBeLessThan(0.05)
    const raw = fly(0, 0.8, false, () => ({ pitch: -1 }))
    expect(Math.abs(raw.air.flip)).toBeGreaterThan(1.5)
    const spun = fly(1, 2, false)
    expect(deg(spun.spinOff)).toBeGreaterThan(20)
  })
})

describe('grab tweak', () => {
  const tweaked = (t: number): Stick => ({ grab: t > 0.2 && t < 1.4, steer: t > 0.7 && t < 1.3 ? 1 : 0 })

  it('letting the stick go and pushing it again with the grab on is a tweak: named, worth more, and the spin carries on', () => {
    const plain = fly(1, 1.6, true, (t) => ({ grab: t > 0.2 && t < 1.4 })).air
    const { air } = fly(1, 1.6, true, tweaked)
    expect(air.tweakTime).toBeGreaterThan(FREESTYLE.tweakMinTime)
    expect(trickName(air.spin, air.flip, air.grab, false, air.corkTime, air.tweakTime)).toMatch(/Tweaked Mute$/)
    expect(trickPoints(air, 'clean')).toBeGreaterThan(trickPoints(plain, 'clean'))
    expect(landed(air.spin)).toBe(landed(plain.spin))
  })

  it('a stick already held when the grab goes on keeps trimming the spin and is not a tweak', () => {
    const { air } = fly(0, 1.6, true, (t) => ({ steer: 1, grab: t > 0.2 && t < 1.4 }))
    expect(air.tweakTime ?? 0).toBe(0)
    expect(Math.abs(air.spin)).toBeGreaterThan(Math.PI * 1.9)
  })
})

describe('line combo', () => {
  const air = (seq: number, name: string, grade: TrickEvent['grade'] = 'clean'): TrickEvent => ({
    seq, kind: 'air', name, points: 400, grade, efh: 1, airTime: 1.2, spinDeg: 360, flips: 0, grab: null, grabTime: 0, switchLanding: false, railMetres: 0,
  })
  const feed = () => {
    vi.stubGlobal('window', { setTimeout: vi.fn(), clearTimeout: vi.fn() })
    vi.stubGlobal('navigator', {})
    const banked: number[] = []
    return { tricks: createTrickFeed({ className: '', innerHTML: '' } as HTMLElement, { onBank: (p) => banked.push(p) }), banked }
  }

  it('stays open while the rider keeps moving and banks once they stop', () => {
    const { tricks, banked } = feed()
    try {
      tricks.onTrick(air(1, '360'))
      tricks.onTrick(air(2, 'Mute'))
      // A minute of riding at speed between features: still one combo.
      for (let t = 0; t < 60; t += 0.1) tricks.update(0.1, true, false, COMBO_FLOW_SPEED + 4)
      expect(banked).toEqual([])
      tricks.onTrick(air(3, 'Backflip'))
      // Stopped: banked after three seconds.
      for (let t = 0; t < 3.2; t += 0.1) tricks.update(0.1, true, false, 0.5)
      expect(banked).toEqual([1200 * 3])
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('a crash keeps part of the plain points and loses the multiplier', () => {
    const { tricks, banked } = feed()
    try {
      tricks.onTrick(air(1, '360'))
      tricks.onTrick(air(2, 'Mute'))
      tricks.onTrick(air(3, '540', 'crash'))
      expect(banked).toEqual([800 * CRASH_KEEP])
      expect(tricks.total).toBe(800 * CRASH_KEEP)
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

describe('rider lab long-air line', () => {
  it('every scripted move flies about two and a half seconds and lands clean', () => {
    const line = createAirLine()
    const expected: Record<string, RegExp> = { slow360: /^360$/, fast: /^(720|900|1080)$/, grab: /Tweaked Mute$/, backflip: /^Backflip$/, cork: /^(Double )?Cork \d+$/, stick: /^(360|540)$/, straight: /^Air$/ }
    for (const move of AIR_MOVES) {
      const s = createSkiState({ x: 2000, z: 100, heading: 0 })
      s.y = line.sampleTerrain(2000, 100)!.height
      let airTime = -1
      for (let t = 0; t < 40 && !s.trick; t += FIXED_DT) {
        airTime = s.grounded ? -1 : airTime < 0 ? 0 : airTime + FIXED_DT
        stepSkier(s, airMove(move, line.toLip(s.z), s.speed, airTime), line.sampleTerrain, FIXED_DT)
        holdSpeed(s, 17, FIXED_DT)
      }
      expect(s.trick, move).toBeTruthy()
      expect(s.trick!.airTime, move).toBeGreaterThan(2.2)
      expect(s.trick!.airTime, move).toBeLessThan(2.9)
      expect(s.trick!.name, move).toMatch(expected[move])
      expect(['clean', 'perfect'], `${move}: ${s.trick!.name}`).toContain(s.trick!.grade)
    }
  })
})
