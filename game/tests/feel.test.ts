import { describe, expect, it } from 'vitest'
import { FEEL, FIXED_DT, createSkiState, createSteadySlope, gradeLanding, stepSkier, type FeelName, type SkiInput } from '../src/sim'
import { newAir, stepRotation } from '../src/sim/freestyle'

describe('feel: the regular controls ride arcade, steer + body the simulated baseline', () => {
  const hop = (feel?: FeelName) => {
    const slope = createSteadySlope(8, { width: 4000, depth: 4000 })
    const s = createSkiState({ x: 2000, z: 200, heading: 0 })
    s.y = slope.sampleTerrain(s.x, s.z)!.height
    s.vz = 8
    s.speed = 8
    let top = 0
    for (let t = 0; t < 2.5; t += FIXED_DT) {
      const input: SkiInput = { steer: 0, brake: 0, tuck: false, jump: t > 0.3 && t < 0.9, ...(feel ? { feel } : {}) }
      stepSkier(s, input, slope.sampleTerrain, FIXED_DT, {})
      if (!s.grounded) top = Math.max(top, s.y - slope.sampleTerrain(s.x, s.z)!.height)
    }
    return top
  }

  it('with no feel named the sim is the baseline', () => {
    expect(hop()).toBeCloseTo(hop('sim'), 6)
  })

  it('arcade pops higher', () => {
    expect(hop('arcade')).toBeGreaterThan(hop('sim') * 1.4)
  })

  it('arcade air answers sooner from a standing start', () => {
    const spun = (feel: FeelName) => {
      const air = newAir(0)
      air.timeToLand = 5
      for (let t = 0; t < 0.4; t += FIXED_DT) stepRotation(air, { steer: 1, pitch: 0, grab: false, feel: FEEL[feel] }, FIXED_DT, false)
      return air.spin
    }
    // Since 0.9.86 the arcade push eases in over its first 0.1 s (a spin winds up rather than switching on).
    expect(spun('arcade')).toBeGreaterThan(spun('sim') * 1.15)
  })

  it('arcade forgives a landing the sim calls a crash, and a sketchy one costs less speed', () => {
    const land = (feel: FeelName, flipDeg: number, down: number) => {
      const air = newAir(0)
      air.flip = (flipDeg * Math.PI) / 180
      return gradeLanding({ x: 0, y: -down, z: 12 }, { x: 0, y: 1, z: 0 }, 0, air, false, FEEL[feel])
    }
    expect(land('sim', 70, 4).grade).toBe('crash')
    expect(land('arcade', 70, 4).grade).toBe('sketchy')
    expect(land('arcade', 40, 4).keep).toBeGreaterThan(land('sim', 40, 4).keep)
    // Way off is still a crash.
    expect(land('arcade', 120, 4).grade).toBe('crash')
  })
})
