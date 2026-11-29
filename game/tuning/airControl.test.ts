import { describe, it } from 'vitest'
import { appendFileSync, writeFileSync } from 'node:fs'
import { FIXED_DT } from '../src/sim'
import { newAir, stepRotation } from '../src/sim/freestyle'

/**
 * Air control table (0.9.67): what each way of spinning gives over airs from a park hop to a
 * long backcountry drop. Columns: the rotation landed, the slowest and fastest rate on the way,
 * the largest change of rate in one step (a snap shows up here), and how far off a clean
 * landing the rider touched down. Run with `npm run tune`; output in /tmp/aircontrol.txt.
 */
const OUT = '/tmp/aircontrol.txt'
writeFileSync(OUT, '')
const log = (m: string) => appendFileSync(OUT, m + '\n')
const deg = (r: number) => (r * 180) / Math.PI

interface Plan { windup?: number; steer?: (t: number, T: number) => number; pitch?: (t: number, T: number) => number; tuck?: (t: number, T: number) => boolean; grab?: (t: number, T: number) => boolean }
const PLANS: Record<string, Plan> = {
  'light set, open': { windup: 0.3 },
  'light set, tucked': { windup: 0.3, tuck: () => true },
  'full set, open': { windup: 1 },
  'full set, tucked': { windup: 1, tuck: () => true },
  'full set, tuck then open': { windup: 1, tuck: (t, T) => t < T * 0.5 },
  'full set, grab mid-air': { windup: 1, grab: (t, T) => t > T * 0.2 && t < T * 0.7 },
  'stick only, held': { steer: () => 1 },
  'stick only, held, grab': { steer: () => 1, grab: (t) => t > 0.15 },
  'stick tap 0.2 s': { steer: (t) => (t < 0.2 ? 1 : 0) },
  'backflip held, open': { pitch: () => -1 },
  'backflip held, tucked': { pitch: () => -1, tuck: () => true },
  'backflip tap 0.5 s': { pitch: (t) => (t < 0.5 ? -1 : 0) },
  'full set + pitch (cork)': { windup: 1, pitch: (t, T) => (t > 0.1 && t < T * 0.6 ? -1 : 0), tuck: () => true },
  'light set + pitch (blend)': { windup: 0.3, pitch: (t) => (t < 0.6 ? -1 : 0) },
}

function fly(plan: Plan, T: number, assist: boolean) {
  const air = newAir(plan.windup ?? 0)
  let min = Infinity, max = 0, jump = 0, last = air.spinRate, lastFlip = 0
  for (let t = 0; t < T - 1e-9; t += FIXED_DT) {
    air.timeToLand = T - t
    stepRotation(air, { steer: plan.steer?.(t, T) ?? 0, pitch: plan.pitch?.(t, T) ?? 0, grab: plan.grab?.(t, T) ?? false, tuck: plan.tuck?.(t, T) ?? false }, FIXED_DT, assist)
    const rate = Math.hypot(air.spinRate, air.flipRate)
    if (t > 0.3) min = Math.min(min, rate)
    max = Math.max(max, rate)
    jump = Math.max(jump, Math.abs(air.spinRate - last), Math.abs(air.flipRate - lastFlip))
    last = air.spinRate
    lastFlip = air.flipRate
  }
  const spinErr = Math.abs(air.spin - Math.round(air.spin / Math.PI) * Math.PI)
  const flipErr = Math.abs(air.flip - Math.round(air.flip / (2 * Math.PI)) * 2 * Math.PI) + Math.abs(air.cork) * 1.22
  return { air, min, max, jump, spinErr, flipErr }
}

describe('air control table', () => {
  it('prints', () => {
    for (const assist of [true, false]) {
      log(`\n=== landing assist ${assist ? 'on' : 'off'} ===`)
      for (const [name, plan] of Object.entries(PLANS)) {
        log(name)
        for (const T of [0.8, 1.2, 2, 3, 4]) {
          const r = fly(plan, T, assist)
          log(
            `  ${T.toFixed(1)} s  spin ${deg(r.air.spin).toFixed(0).padStart(5)}°  flip ${deg(r.air.flip).toFixed(0).padStart(5)}°  rate ${deg(r.min).toFixed(0).padStart(4)}..${deg(r.max).toFixed(0).padStart(4)}°/s  ` +
              `biggest step ${deg(r.jump / FIXED_DT).toFixed(0).padStart(5)}°/s²  off by spin ${deg(r.spinErr).toFixed(0).padStart(3)}° flip ${deg(r.flipErr).toFixed(0).padStart(3)}°  cork ${r.air.corkTime.toFixed(2)} s`,
          )
        }
      }
    }
  })
})
