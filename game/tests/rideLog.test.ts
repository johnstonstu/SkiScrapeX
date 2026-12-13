import { describe, expect, it } from 'vitest'
import { APPROACH_LEAD, createRideLog, restoreApproach, type Takeoff } from '../src/app/rideLog'
import { airWords, approachLink, rideReport } from '../src/ui/rideReport'
import { FIXED_DT, createSkiState, stepSkier, type SampleTerrain, type SkiInput, type SkiState } from '../src/sim'

/**
 * Stu (2026-12-06): a spot alone loses the run-up. The ride log keeps the run-up to the last jump so the
 * pause menu can put the rider back on it (Retry approach), and the last air for the ride report.
 */

// A 3 degree start for 30 m, then a steady 14 degree slope with a 5 m ledge across it 80 m down: a jump with a long run-up.
const GRADE = Math.tan((14 * Math.PI) / 180)
const FLAT = Math.tan((3 * Math.PI) / 180)
const N = 1 / Math.hypot(GRADE, 1)
const NF = 1 / Math.hypot(FLAT, 1)
const ledge: SampleTerrain = (_x, z) =>
  z < 30
    ? { height: -z * FLAT, normal: { x: 0, y: NF, z: FLAT * NF } }
    : { height: -30 * FLAT - (z - 30) * GRADE - (z > 80 ? 5 : 0), normal: { x: 0, y: N, z: GRADE * N } }

function ride(s: SkiState, log: ReturnType<typeof createRideLog>, input: Partial<SkiInput> = {}, seconds = 12) {
  // The ledge is the park feature; the slope break above it is plain snow.
  const under = (): Takeoff => (s.z > 70 ? { what: 'Ledge', feature: { dirX: 0, dirZ: 1, lip: { x: 0, z: 80 } } } : { what: 'jump' })
  let landedAt = -1
  for (let t = 0; t < seconds; t += FIXED_DT) {
    const wasAir = !s.grounded
    stepSkier(s, { steer: 0, brake: 0, tuck: false, feel: 'arcade', ...input }, ledge, FIXED_DT)
    log.beforePace(s)
    log.step(s, under)
    if (wasAir && s.grounded && landedAt < 0 && s.z > 80) landedAt = t
    if (landedAt >= 0 && t > landedAt + 0.5) break
  }
}

function start(): SkiState {
  const s = createSkiState({ x: 0, z: 0, heading: 0 })
  s.y = ledge(0, 0)!.height
  ;[s.vx, s.vy, s.vz, s.speed] = [0, -FLAT * 8 * NF, 8 * NF, 8]
  return s
}

describe('the ride log', () => {
  it('keeps the run-up about 2.5 s before the last real air, on the snow, with its speed and heading', () => {
    const log = createRideLog()
    const s = start()
    ride(s, log)
    const approach = log.approach!
    expect(approach).not.toBeNull()
    expect(approach.what).toBe('Ledge')
    expect(approach.lead).toBeGreaterThan(APPROACH_LEAD - 0.01)
    expect(approach.lead).toBeLessThan(APPROACH_LEAD + 0.15)
    expect(approach.state.grounded).toBe(true)
    expect(approach.state.air).toBeNull()
    expect(approach.state.z).toBeLessThan(80)
    expect(approach.state.speed).toBeGreaterThan(8)
    const air = log.lastAir!
    expect(air.what).toBe('Ledge')
    expect(air.airTime).toBeGreaterThan(0.5)
    expect(Math.abs(air.offLine!)).toBeLessThan(1)
    expect(Math.abs(air.offMiddle!)).toBeLessThan(0.5)
    expect(air.lipAfter).toBeCloseTo(air.lipBefore, 6)
    expect(air.crashed).toBe(false)
  })

  it('puts the rider back on the same run-up, and keeps that exact spot through repeated retries', () => {
    const log = createRideLog()
    const s = start()
    ride(s, log)
    const first = log.approach!
    const firstAir = log.lastAir!
    const clock = s.time
    const trick = s.trick
    restoreApproach(s, first)
    log.restored(first)
    // Same place, speed and heading; the clock does not run backwards and the last trick does not replay.
    expect([s.x, s.z, s.speed, s.heading, s.vz]).toEqual([first.state.x, first.state.z, first.state.speed, first.state.heading, first.state.vz])
    expect(s.time).toBe(clock)
    expect(s.trick).toBe(trick)
    // Inputs from the old run-up are let go.
    expect(s.jumpHeld).toBe(false)
    expect(s.windup).toBe(0)
    ride(s, log)
    expect(log.approach).toBe(first)
    // The same run-up flies the same air.
    expect(log.lastAir!.lipAfter).toBeCloseTo(firstAir.lipAfter, 3)
    expect(log.lastAir!.airTime).toBeCloseTo(firstAir.airTime, 2)
  })

  it('discards stale samples when a rider moves directly from the spawn to a short run-up', () => {
    const log = createRideLog()
    const s = start()
    for (let i = 0; i < 36; i++) {
      s.time += 0.1
      log.step(s, () => ({ what: 'spawn' }))
    }
    s.z = 59
    s.y = ledge(0, s.z)!.height
    s.vz = s.speed = 14
    ride(s, log)
    expect(log.approach!.state.z).toBeGreaterThanOrEqual(59)
    expect(log.approach!.state.speed).toBeGreaterThan(12)
  })

  it('ignores a hop, and a new stage drops everything', () => {
    const log = createRideLog()
    log.setStage('apex')
    const s = start()
    // A hop on the flat start: pop and land well before the ledge.
    for (let t = 0; t < 1.2; t += FIXED_DT) {
      stepSkier(s, { steer: 0, brake: 0, tuck: false, feel: 'arcade', jump: t < 0.4 }, ledge, FIXED_DT)
      log.beforePace(s)
      log.step(s, () => ({ what: 'jump' }))
    }
    expect(log.approach).toBeNull()
    expect(log.lastAir).toBeNull()
    ride(s, log)
    expect(log.approach).not.toBeNull()
    log.setStage('apex')
    expect(log.approach).not.toBeNull()
    log.setStage('demo park')
    expect(log.approach).toBeNull()
    expect(log.lastAir).toBeNull()
  })
})

describe('the ride report', () => {
  it('says where, who, which assists, the last air and the run-up as a link', () => {
    const log = createRideLog()
    const s = start()
    ride(s, log)
    log.landed('sweet')
    const text = rideReport({
      version: '0.9.86',
      terrain: '38935768',
      when: '06/12/2026, 07:40',
      spot: 'at x=0 z=80 (y=-20): Claim Jumper park, 80 m down its line, on the main line',
      rider: 'snowboard',
      controls: 'regular controls',
      device: 'keyboard',
      assists: 'speed into jumps off (link), spin finishing on, air camera follows travel, landing marker on',
      camera: 'follow, steady, height standard, 58° view, shake on',
      link: 'pace=off&spinfinish=on&aircam=travel',
      approach: log.approach,
      air: log.lastAir,
    })
    const lines = text.split('\n')
    expect(lines[0]).toBe('SkiScrapeX ride report: v0.9.86, terrain 38935768, 06/12/2026, 07:40')
    expect(lines).toContain('Rider: snowboard, regular controls, keyboard')
    expect(text).toContain('Last air: Ledge. Run-up ')
    expect(text).toContain('straight down its line, on its middle')
    expect(text).toContain('landed sweet')
    expect(text).toMatch(/Run-up to retry: \?at=0\.0,\d+\.\d,0\.0,\d+ \(x, z, heading°, km\/h\), 2\.\d s before Ledge/)
    expect(lines.at(-2)).toBe('Same assists: ?pace=off&spinfinish=on&aircam=travel')
    expect(lines.at(-1)).toBe('What happened: ')
    expect(approachLink(log.approach!)).toMatch(/^\?at=/)
  })

  it('reads a trimmed, cut, spun air in words', () => {
    const words = airWords({ what: 'Mega table', runUp: 20, lipBefore: 19.5, lipAfter: 18.9, offLine: 12.4, offMiddle: -1.6, spinAtLip: 230, popUp: 0.8, airTime: 2.62, trick: '360 Mute', grade: 'clean', spinErr: 6, flipErr: 0, efh: 1.9, outcome: 'sweet', crashed: false })
    expect(words).toBe('Mega table. Run-up 72 km/h, lip 68 km/h (park trim −2 km/h), 12° right of its line, 1.6 m left of its middle. Spinning 230°/s right off the lip, popped 0.8 m/s. 2.6 s in the air: 360 Mute, clean, landed sweet. Touchdown: skis 6° off the line, 0° tipped, impact 1.9 m.')
  })
})
