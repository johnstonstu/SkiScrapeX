/**
 * On-snow feel guards: where grip runs short the regular controls (arcade feel) run wide instead of
 * swinging the skis across the travel, a snowboard holds an edge as long as skis do, and a full
 * edge on a groomer rides the same in both feels.
 */
import { describe, expect, it } from 'vitest'
import { FIXED_DT, SURFACES, createSkiState, createSteadySlope, stepSkier, type SkiEnv, type SkiInput } from '../src/sim'

const SKIS = { sidecutRadius: 14, floatScale: 1 }
const BOARD = { sidecutRadius: 8, floatScale: 1.35, board: true }
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

/** Full stick held for `seconds` from `kmh` straight down a 15 degree pitch. */
function heldTurn(kmh: number, env: SkiEnv, input: Partial<SkiInput>, seconds = 3) {
  const slope = createSteadySlope(15, { width: 4000, depth: 40000 })
  const s = createSkiState({ x: 2000, z: 100, heading: 0 })
  s.y = slope.sampleTerrain(2000, 100)!.height
  s.vz = kmh / 3.6
  let lead = 0
  for (let t = 0; t < seconds; t += FIXED_DT) {
    stepSkier(s, { steer: 1, brake: 0, tuck: false, ...input }, slope.sampleTerrain, FIXED_DT, env)
    if (s.grounded && s.speed > 6) lead = Math.max(lead, Math.abs(wrap(s.heading - Math.atan2(-s.vx, s.vz))))
  }
  return { leadDeg: (lead * 180) / Math.PI, kmh: s.speed * 3.6, heading: s.heading, x: s.x, z: s.z }
}

describe('on-snow feel', () => {
  const ice = { sampleSurface: () => SURFACES.ice }
  const groomed = { sampleSurface: () => SURFACES.groomed }

  it('regular controls run wide on ice instead of spinning the skis across the travel', () => {
    for (const ski of [SKIS, BOARD]) for (const kmh of [50, 70, 90, 110]) {
      const turn = heldTurn(kmh, { ...ice, ski }, { feel: 'arcade' })
      expect(turn.leadDeg, `${kmh} km/h`).toBeLessThan(32)
      expect(turn.kmh, `${kmh} km/h`).toBeGreaterThan(30)
    }
  })

  it('a keyboard turn at speed keeps the skis within the washout limit', () => {
    const turn = heldTurn(110, { ...groomed, ski: SKIS }, { feel: 'arcade', directionalSteering: true })
    expect(turn.leadDeg).toBeLessThan(32)
  })

  it('a snowboard holds a fast groomer turn as skis do', () => {
    for (const feel of ['arcade', 'sim'] as const) for (const kmh of [70, 90]) {
      const board = heldTurn(kmh, { ...groomed, ski: BOARD }, { feel })
      const skis = heldTurn(kmh, { ...groomed, ski: SKIS }, { feel })
      expect(board.leadDeg, `${feel} ${kmh}`).toBeLessThan(20)
      expect(Math.abs(board.kmh - skis.kmh), `${feel} ${kmh}`).toBeLessThan(3)
    }
  })

  it('a full edge on a groomer rides the same on both feels', () => {
    for (const kmh of [30, 60, 90]) {
      const arcade = heldTurn(kmh, { ...groomed, ski: SKIS }, { feel: 'arcade' }, 2)
      const sim = heldTurn(kmh, { ...groomed, ski: SKIS }, { feel: 'sim' }, 2)
      expect(Math.hypot(arcade.x - sim.x, arcade.z - sim.z), `${kmh} km/h`).toBeLessThan(0.5)
    }
  })

  it('steer + body still lets the skis come round on ice', () => {
    const turn = heldTurn(90, { ...ice, ski: SKIS }, { feel: 'sim' })
    expect(turn.leadDeg).toBeGreaterThan(45)
  })
})
