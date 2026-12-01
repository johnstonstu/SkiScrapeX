import { describe, expect, it } from 'vitest'
import { createSled, stepSled, type SledInput, type SledState } from '../src/sim/sled'
import type { SampleTerrain } from '../src/sim'

/** A plane rising toward -Z (uphill is north, heading PI faces it) at `deg` degrees. */
const incline = (deg: number): SampleTerrain => {
  const t = Math.tan((deg * Math.PI) / 180)
  const l = Math.hypot(t, 1)
  return (x, z) => (Math.abs(x) > 5000 || Math.abs(z) > 5000 ? null : { height: -z * t, normal: { x: 0, y: 1 / l, z: t / l } })
}
const UP = Math.PI
const run = (s: SledState, input: SledInput, ground: SampleTerrain, seconds: number, env = {}) => {
  for (let t = 0; t < seconds; t += 1 / 60) stepSled(s, input, ground, 1 / 60, env)
  return s
}
const FULL: SledInput = { throttle: 1, brake: 0, steer: 0 }
const kmh = (s: SledState) => s.speed * 3.6

describe('snowmobile', () => {
  it('tops out near 110 km/h on the flat', () => {
    const s = run(createSled(0, 0, 0, incline(0)), FULL, incline(0), 40)
    expect(kmh(s)).toBeGreaterThan(100)
    expect(kmh(s)).toBeLessThan(120)
  })

  it('climbs the sled track grade quickly and a 30 degree face slower', () => {
    const track = run(createSled(0, 0, UP, incline(13)), FULL, incline(13), 25)
    const face = run(createSled(0, 0, UP, incline(30)), FULL, incline(30), 25)
    expect(kmh(track)).toBeGreaterThan(65)
    expect(kmh(face)).toBeGreaterThan(30)
    expect(kmh(face)).toBeLessThan(kmh(track))
    // Climbing, not sliding: it ends up higher.
    expect(face.y).toBeGreaterThan(80)
  })

  it('cannot climb a 40 degree chute: the track spins and it slides back', () => {
    const s = createSled(0, 0, UP, incline(40))
    run(s, FULL, incline(40), 4)
    expect(s.spinning).toBe(true)
    expect(s.y).toBeLessThan(0)
  })

  it('holds still on the brake on a moderate slope and parks', () => {
    const s = run(createSled(0, 0, 0, incline(18)), { throttle: 0, brake: 1, steer: 0 }, incline(18), 3)
    expect(s.speed).toBeLessThan(0.2)
  })

  it('needs speed to turn, and reverses on the brake from a stop', () => {
    const still = run(createSled(0, 0, 0, incline(0)), { throttle: 0, brake: 0, steer: 1 }, incline(0), 1)
    expect(Math.abs(still.heading)).toBeLessThan(0.01)
    const rolling = run(createSled(0, 0, 0, incline(0)), { throttle: 0.6, brake: 0, steer: 1 }, incline(0), 3)
    expect(Math.abs(rolling.heading)).toBeGreaterThan(1)
    const back = run(createSled(0, 0, 0, incline(0)), { throttle: 0, brake: 1, steer: 0 }, incline(0), 3)
    expect(back.forward).toBeLessThan(-2)
    expect(back.forward).toBeGreaterThan(-5)
  })

  it('flies off a crest and lands', () => {
    // Flat run-in, then a 25 degree drop.
    const t = Math.tan((25 * Math.PI) / 180)
    const l = Math.hypot(t, 1)
    const ground: SampleTerrain = (x, z) => (z < 0 ? { height: 0, normal: { x: 0, y: 1, z: 0 } } : { height: -z * t, normal: { x: 0, y: 1 / l, z: -t / l } })
    const s = createSled(0, -200, 0, ground)
    let flew = 0
    let landed = false
    for (let i = 0; i < 60 * 16; i++) {
      stepSled(s, FULL, ground, 1 / 60)
      if (!s.grounded) flew = Math.max(flew, s.airTime)
      if (flew > 0 && s.grounded) landed = true
      if (landed) break
    }
    expect(flew).toBeGreaterThan(0.3)
    expect(landed).toBe(true)
    expect(s.impact).toBeGreaterThan(1)
  })

  it('stops at a wall and at a tree', () => {
    const wall: SampleTerrain = (x, z) => ({ height: z > 20 ? 10 : 0, normal: { x: 0, y: 1, z: 0 } })
    const s = run(createSled(0, 0, 0, wall), FULL, wall, 6)
    expect(s.z).toBeLessThan(20)
    expect(s.blocked || s.speed < 2).toBe(true)
    const tree = run(createSled(0, 0, 0, incline(0)), FULL, incline(0), 6, { blocked: (x: number, z: number) => Math.hypot(x, z - 30) < 1 })
    expect(tree.z).toBeLessThan(30)
  })

  it('holds a slow turn and drifts its tail out of a fast one', () => {
    const flat = incline(0)
    const slow = run(createSled(0, 0, 0, flat), { throttle: 0.15, brake: 0, steer: 0 }, flat, 4)
    let slowSlip = 0
    for (let i = 0; i < 90; i++) (stepSled(slow, { throttle: 0.15, brake: 0, steer: 1 }, flat, 1 / 60), (slowSlip = Math.max(slowSlip, Math.abs(slow.slip))))
    expect(slowSlip).toBeLessThan(0.5)
    const fast = run(createSled(0, 0, 0, flat), FULL, flat, 12)
    let fastSlip = 0
    for (let i = 0; i < 90; i++) (stepSled(fast, { throttle: 1, brake: 0, steer: 1 }, flat, 1 / 60), (fastSlip = Math.max(fastSlip, Math.abs(fast.slip))))
    expect(fastSlip).toBeGreaterThan(1)
    // A drift, not a spin: the tail steps out a few m/s, and it still comes round.
    expect(fastSlip).toBeLessThan(8)
    expect(Math.abs(fast.heading)).toBeGreaterThan(0.4)
  })

  it('lifts its nose on the gas in the air, drops it on the brake, and a big mismatch lands harder', () => {
    const t = Math.tan((25 * Math.PI) / 180)
    const l = Math.hypot(t, 1)
    const ground: SampleTerrain = (x, z) => (z < 0 ? { height: 0, normal: { x: 0, y: 1, z: 0 } } : { height: -z * t, normal: { x: 0, y: 1 / l, z: -t / l } })
    const jump = (air: SledInput) => {
      const s = createSled(0, -200, 0, ground)
      let pitch = 0
      for (let i = 0; i < 60 * 16; i++) {
        stepSled(s, s.z < 0 ? FULL : air, ground, 1 / 60)
        if (!s.grounded) pitch = s.airPitch
        else if (pitch !== 0) break
      }
      return { pitch, impact: s.impact }
    }
    const gas = jump(FULL)
    const brake = jump({ throttle: 0, brake: 1, steer: 0 })
    const off = jump({ throttle: 0, brake: 0, steer: 0 })
    expect(gas.pitch).toBeGreaterThan(0.05)
    expect(brake.pitch).toBeLessThan(-0.05)
    expect(gas.impact).toBeGreaterThan(off.impact)
  })

  describe('in loose snow', () => {
    /** A plane falling toward +X at `deg` degrees: facing +Z (heading 0) the downhill side is the rider's left. */
    const sidehill = (deg: number): SampleTerrain => {
      const t = Math.tan((deg * Math.PI) / 180)
      const l = Math.hypot(t, 1)
      return (x, z) => (Math.abs(x) > 5000 || Math.abs(z) > 5000 ? null : { height: -x * t, normal: { x: t / l, y: 1 / l, z: 0 } })
    }
    const powder = (depth = 0.4) => ({ looseDepth: () => depth })
    const moving = (s: SledState, ms: number) => Object.assign(s, { vz: ms * Math.cos(s.heading), vx: -ms * Math.sin(s.heading), forward: ms })

    it('settles in when slow and rides up on top when fast', () => {
      const parked = run(createSled(0, 0, 0, incline(0)), { throttle: 0, brake: 0, steer: 0 }, incline(0), 2, powder())
      expect(parked.sink).toBeGreaterThan(0.3)
      const flying = run(moving(createSled(0, 0, 0, incline(0)), 17), { throttle: 1, brake: 0, steer: 0 }, incline(0), 2, powder())
      expect(flying.sink).toBeLessThan(0.06)
      // Packed snow: no sink at all.
      expect(run(createSled(0, 0, 0, incline(0)), { throttle: 0, brake: 0, steer: 0 }, incline(0), 2).sink).toBe(0)
    })

    it('is slower off the line, spins its track and stops sooner than on packed snow', () => {
      let spun = 0
      const deep = createSled(0, 0, 0, incline(0))
      for (let t = 0; t < 2; t += 1 / 60) (stepSled(deep, FULL, incline(0), 1 / 60, powder()), (spun += deep.spinning ? 1 / 60 : 0))
      const packed = run(createSled(0, 0, 0, incline(0)), FULL, incline(0), 2)
      expect(kmh(deep)).toBeLessThan(kmh(packed))
      expect(kmh(deep)).toBeGreaterThan(30)
      expect(spun).toBeGreaterThan(0.5)
      const coastDeep = run(moving(createSled(0, 0, 0, incline(0)), 11), { throttle: 0, brake: 0, steer: 0 }, incline(0), 4, powder())
      const coastPacked = run(moving(createSled(0, 0, 0, incline(0)), 11), { throttle: 0, brake: 0, steer: 0 }, incline(0), 4)
      expect(coastDeep.speed).toBeLessThan(coastPacked.speed - 1)
    })

    it('climbs 20 degrees from a stop, digs in on 30, and high-marks 30 with a run at it', () => {
      expect(run(createSled(0, 0, UP, incline(20)), FULL, incline(20), 12, powder()).y).toBeGreaterThan(30)
      const dug = run(createSled(0, 0, UP, incline(30)), FULL, incline(30), 12, powder())
      expect(dug.y).toBeLessThan(3)
      expect(dug.sink).toBeGreaterThan(0.3)
      const t = Math.tan((30 * Math.PI) / 180)
      const charge = moving(createSled(0, 0, UP, incline(30)), 17)
      Object.assign(charge, { vy: 17 * Math.sin(Math.atan(t)), vz: -17 * Math.cos(Math.atan(t)) })
      expect(run(charge, FULL, incline(30), 12, powder()).y).toBeGreaterThan(40)
    })

    it('leans into a turn and carves it, where on packed snow it stays flat and drifts', () => {
      const turn = (env: object) => {
        const s = run(moving(createSled(0, 0, 0, incline(0)), 14), { throttle: 0.5, brake: 0, steer: 0 }, incline(0), 0.5, env)
        let slip = 0
        for (let t = 0; t < 2; t += 1 / 60) (stepSled(s, { throttle: 0.5, brake: 0, steer: 1 }, incline(0), 1 / 60, env), (slip = Math.max(slip, Math.abs(s.slip))))
        return { s, slip }
      }
      const deep = turn(powder())
      const packed = turn({})
      expect(deep.s.roll).toBeGreaterThan(0.45)
      expect(deep.s.carve).toBeGreaterThan(0.5)
      expect(deep.slip).toBeLessThan(1.5)
      expect(deep.s.heading).toBeGreaterThan(0.8)
      expect(packed.s.roll).toBeLessThan(0.25)
      expect(packed.slip).toBeGreaterThan(2)
    })

    it('falls off a sidehill unless leaned into it, and holds a packed one', () => {
      const traverse = (steer: number, env: object) => run(moving(createSled(0, 0, 0, sidehill(25)), 8.3), { throttle: 0.6, brake: 0, steer }, sidehill(25), 4, env)
      // Downhill is the rider's left (heading falls).
      expect(Math.abs(traverse(0, {}).heading)).toBeLessThan(0.05)
      const flat = traverse(0, powder())
      expect(flat.heading).toBeLessThan(-0.15)
      expect(flat.heading).toBeGreaterThan(-0.8)
      // Leaned uphill (the rider's right, into the hill) it tips into the slope and climbs out of the fall.
      expect(flat.roll).toBeGreaterThan(0.2)
      expect(traverse(0.3, powder()).heading).toBeGreaterThan(0)
    })

    it('lifts its skis on the gas from a stop and sets them down as it gets going', () => {
      const s = run(createSled(0, 0, 0, incline(0)), FULL, incline(0), 0.4)
      expect(s.lift).toBeGreaterThan(0.08)
      run(s, FULL, incline(0), 3)
      expect(s.lift).toBeLessThan(0.02)
    })

    it('buries its nose and loses speed landing nose first in deep snow', () => {
      const t = Math.tan((25 * Math.PI) / 180)
      const l = Math.hypot(t, 1)
      const ground: SampleTerrain = (x, z) => (z < 0 ? { height: 0, normal: { x: 0, y: 1, z: 0 } } : { height: -z * t, normal: { x: 0, y: 1 / l, z: -t / l } })
      const land = (air: SledInput, env: object) => {
        const s = createSled(0, -200, 0, ground)
        let flew = false
        for (let i = 0; i < 60 * 16; i++) {
          stepSled(s, s.z < 0 ? FULL : air, ground, 1 / 60, env)
          if (!s.grounded) flew = true
          else if (flew) break
        }
        return s
      }
      const nose = land({ throttle: 0, brake: 1, steer: 0 }, powder(0.5))
      const level = land({ throttle: 0, brake: 0, steer: 0 }, powder(0.5))
      expect(nose.sink).toBeGreaterThan(level.sink)
      expect(nose.speed).toBeLessThan(level.speed * 0.9)
    })
  })
})

