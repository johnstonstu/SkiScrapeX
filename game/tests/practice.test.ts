import { describe, expect, it } from 'vitest'
import { createPractice, DRILLS, meetsDrill, practiceStart } from '../src/app/practice'
import { createParkPace } from '../src/app/parkPace'
import { buildParkOverlay, DEMO_LINEUP, placeLineup } from '../src/world/park'
import { createSteadySlope, FIXED_DT, stepSkier, SURFACES, type SkiInput, type TrickEvent } from '../src/sim'

const base = createSteadySlope(12, { width: 600, depth: 2600, originX: -9000, originZ: 0 })
const line = placeLineup([[-8700, 40], [-8700, 2560]], DEMO_LINEUP, 30)
const park = buildParkOverlay(line, base.sampleTerrain, (x, z) => base.sampleTerrain(x, z)!.height)
const slope = { ...base, sampleTerrain: park.sampleTerrain }

describe('freestyle drills on the demo terrain', () => {
  for (const [id] of DRILLS) {
    it.each(['trick', 'left'] as const)(`${id} with %s stick reaches the requested feature and rides away`, (layout) => {
      const run = practiceStart(slope, park.features, id)
      const f = park.features.find((f) => f.spec.label === run.what)!
      const s = run.state
      expect(s.z).toBeLessThan(f.z)
      expect(s.speed).toBeGreaterThan(4)
      const pace = createParkPace()
      const env = { rails: park.rails, sampleSurface: () => SURFACES.park }
      const stick = { x: 0, y: 0 }
      const input: SkiInput = { steer: 0, brake: 0, tuck: false, feel: 'arcade', airScheme: 'hold',
        ...(layout === 'left' ? { popStick: stick } : { trick: stick }) }
      let caught = false
      for (let t = 0; t < 9 && !s.trick; t += FIXED_DT) {
        const distance = (f.lip?.z ?? f.z) - s.z
        input.jump = !caught && s.grounded && distance < 7 && distance > (f.lip ? 0.5 : 2.5)
        input.grab = id === 'kickerM' && Boolean(s.air && s.air.time > 0.08 && s.air.timeToLand > 0.16)
        input.grabKind = 'mute'
        if (id === 'kickerL' || id === 'kickerXL') {
          const throwAtLip = id === 'kickerL' ? 0.42 : layout === 'left' ? 1 : 0.65
          stick.x = distance < 4 && !s.air ? throwAtLip : 0
          if (layout === 'left') input.steer = stick.x
        }
        stepSkier(s, input, slope.sampleTerrain, FIXED_DT, env)
        pace.step(s, input, park.features, park.rails, FIXED_DT, 1)
        caught ||= Boolean(s.rail)
      }
      expect(s.crashed).toBe(0)
      expect(s.trick?.kind).toBe(f.lip ? 'air' : 'rail')
      expect(meetsDrill(id, s.trick!), JSON.stringify(s.trick)).toBe(true)
      expect(s.z).toBeGreaterThan(f.z)
      expect(s.z).toBeLessThan(f.z + f.footprint + 15)
    })
  }
  it('only awards a goal for the intended clean feature, once per retry', () => {
    const p = createPractice()
    const event = { kind: 'rail', railMetres: 8, grade: 'clean' } as TrickEvent
    p.choose('box')
    p.retry()
    p.finish(event, 'Flat rail')
    p.finish(event, 'Flat box')
    expect(p.completed.size).toBe(0)
    p.retry()
    p.finish({ ...event, slipped: true }, 'Flat box')
    expect(p.completed.size).toBe(0)
    p.retry()
    p.onRail(() => ({ what: 'Flat box' }))
    p.finish(event, 'jump')
    expect([...p.completed]).toEqual(['box'])
    expect(meetsDrill('rail', { ...event, grade: 'sketchy' })).toBe(false)
  })
})
