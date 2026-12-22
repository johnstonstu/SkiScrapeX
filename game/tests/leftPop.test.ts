import { expect, it } from 'vitest'
import { practiceStart } from '../src/app/practice'
import { createParkPace } from '../src/app/parkPace'
import { buildParkOverlay, DEMO_LINEUP, placeLineup } from '../src/world/park'
import { createSteadySlope, FIXED_DT, stepSkier, SURFACES, type SkiInput } from '../src/sim'
import { preparePop, startPopWindow, stepPopWindow } from '../src/sim/leftPop'
import { newAir, stepRotation } from '../src/sim/freestyle'
import { FEEL } from '../src/sim/feel'

const base = createSteadySlope(12, { width: 600, depth: 2600, originX: -9000, originZ: 0 })
const line = placeLineup([[-8700, 40], [-8700, 2560]], DEMO_LINEUP, 30)
const park = buildParkOverlay(line, base.sampleTerrain, (x, z) => base.sampleTerrain(x, z)!.height)
const slope = { ...base, sampleTerrain: park.sampleTerrain }

function ride(script: (distance: number, air: number) => { x?: number; y?: number; grab?: boolean; jump?: boolean }, id: 'kickerL' | 'kickerXL' = 'kickerXL') {
  const run = practiceStart(slope, park.features, id)
  const lip = park.features.find((f) => f.spec.label === run.what)!.lip!
  const s = run.state
  const pace = createParkPace()
  const env = { rails: park.rails, sampleSurface: () => SURFACES.park }
  let takeoffX = NaN, departure = NaN, speed = 0, tweak = 0, setAt, grabAt
  const rates = []
  for (let t = 0; t < 8 && !s.trick; t += FIXED_DT) {
    const d = lip.z - s.z
    const { x = 0, y = 0, grab = false, jump = !s.air && d < 7 && d > 0.6 } = script(d, s.air?.time ?? -1)
    const input: SkiInput = { jump, grab, grabKind: 'mute', steer: x, pitch: y, brake: y < -0.5 ? 1 : 0, tuck: y > 0.5,
      feel: 'arcade', airScheme: 'hold', popStick: { x, y } }
    stepSkier(s, input, slope.sampleTerrain, FIXED_DT, env)
    const before = s.speed
    pace.step(s, input, park.features, park.rails, FIXED_DT, 1)
    if (s.air?.leftPop && s.air.time > 0) expect(s.speed).toBe(before)
    if (s.air) {
      if (!rates.length) { takeoffX = s.x; departure = Math.atan2(-s.vx, s.vz); speed = s.speed }
      rates.push(s.air.spinRate)
      setAt ??= s.air.leftPop?.setAt
      if (s.air.grab) grabAt ??= s.air.time
      if (Math.abs(s.air.tweak ?? 0) > Math.abs(tweak)) tweak = s.air.tweak ?? 0
    }
  }
  expect(s.trick?.kind).toBe('air')
  return { rates, takeoffX, departure, speed, tweak, setAt, grabAt, trick: s.trick!, s }
}

it('commits the release direction once and reserves later movement for a tweak', () => {
  const straight = ride(() => ({}))
  const thrown = (after: number) => ride((d, t) => ({ x: t >= 0 ? after : d < 2 ? 0.65 : 0 }))
  const clean = thrown(0)
  const opposite = thrown(-1)
  expect(clean.trick.spinDeg).toBe(360)
  expect(clean.takeoffX).toBeCloseTo(straight.takeoffX, 4)
  expect(clean.speed).toBeCloseTo(straight.speed, 4)
  expect(opposite.rates).toEqual(clean.rates)
  expect(opposite.tweak).toBe(-1)
  expect(thrown(1).trick.spinDeg).toBeGreaterThan(360)
  expect(thrown(0.65).tweak).toBe(0)
})

it('allows one early throw after popping, never one late or off an unpopped jump', () => {
  const early = ride((_, t) => ({ x: t > 0.09 && t < 0.25 ? 0.65 : 0 }))
  expect(early.setAt).toBeCloseTo(0.09, 2)
  expect(early.trick.spinDeg).toBe(360)
  expect(ride((_, t) => ({ x: t > 0.33 ? 1 : 0 })).trick.spinDeg).toBe(0)
  expect(ride((_, t) => ({ jump: false, x: t >= 0 ? 1 : 0 })).trick.spinDeg).toBe(0)
})

it.each([-1, 1])('accepts a late sideways flick in direction %i only after a pop', dir => {
  const run = ride((_, t) => ({ x: t >= 0.26 && t < 0.36 ? dir : 0 }))
  expect(run.trick.spinDeg).toBe(360)
  expect(run.rates.some(rate => rate * dir > 0)).toBe(true)
  expect(['perfect', 'clean']).toContain(run.trick.grade)
  const diagonal = ride((_, t) => t >= 0.24 ? { x: dir, y: 0.7 } : {})
  expect(diagonal.trick).toMatchObject({ spinDeg: 0, flips: 0 })
})

it('keeps a spin through lighter same-side pressure', () => {
  const run = ride((d, t) => ({ x: d >= 2 ? 0 : t < 0.14 ? 1 : 0.22 }))
  expect(run.trick.spinDeg).toBe(540)
})

it.each([30, 60, 120])('at %i Hz an early lateral push can be followed by a grab without restarting rotation', (hz) => {
  const run = ride((_, time) => {
    const frame = Math.floor((time + 1e-6) * hz) / hz
    return { x: frame < 0.07 ? 0 : frame < 0.17 ? 0.65 : -1, grab: frame >= 0.17 && frame < 1 }
  })
  expect(run.setAt).toBeGreaterThanOrEqual(0.07)
  expect(run.setAt).toBeLessThan(0.14)
  expect(run.rates.every((rate) => rate >= 0)).toBe(true)
  expect(run.trick).toMatchObject({ spinDeg: 360, grab: 'mute' })
  expect(run.tweak).toBe(-1)
})

it('preserves the push at release through a queued pop even if the stick changes sides', () => {
  const run = ride((d, time) => ({
    jump: time < 0 && d < 7 && d > 1.5,
    x: d > 2 ? 0 : d > 1.25 ? 0.65 : -1,
  }))
  expect(run.setAt).toBe(0)
  expect(run.rates.some((rate) => rate > 4)).toBe(true)
  expect(run.rates.every((rate) => rate >= 0)).toBe(true)
})

it('remembers a pre-pop throw when the thumb relaxes, including a pop released over the lip', () => {
  const r = ride((d, t) => ({ jump: d < 7 && t < 0.07, x: d < 1.6 && t < 0 ? 0.45 : 0 }), 'kickerL')
  expect(r.trick.spinDeg).toBe(180)
  expect(r.setAt).toBeCloseTo(0.07, 2)
})

it('uses a fresh back pull for a flip without braking or changing lip speed', () => {
  const back = ride((d, t) => ({ y: d < 2 && t < 0 ? -1 : 0 }))
  expect(back.speed).toBeCloseTo(ride(() => ({})).speed, 5)
  expect(back.trick.name).toContain('Backflip')
  expect(ride(() => ({ y: 1 })).trick.flips).toBe(0)
})

it('a trigger takes priority over a new throw and an early held grab comes in after the pop', () => {
  const r = ride((_, t) => ({ grab: t >= 0.04 && t < 0.8, x: t >= 0.04 && t < 0.5 ? 1 : 0 }))
  expect(r.trick.spinDeg).toBe(0)
  expect(r.grabAt).toBeGreaterThanOrEqual(0.14)
  expect(r.trick.grab).toBe('mute')
})

it('steering held before loading stays steering and a small correction remains available at the lip', () => {
  const s = practiceStart(slope, park.features, 'kickerXL').state
  const held = { steer: 0.6, brake: 0, tuck: false, popStick: { x: 0.6, y: 0 } }
  preparePop(s, held, 0.4)
  for (const x of [0.6, 0.1, 0.25]) {
    expect(preparePop(s, { ...held, jump: true, steer: x, popStick: { x, y: 0 } }, 0.12).steer).toBe(x)
  }
  expect(s.popSetup?.candidate).toBeUndefined()
})

it.each(['kickerL', 'kickerXL'] as const)('keeps gradual pushes consistent across takeoff on %s', (id) => {
  for (const strength of [0.4, 0.5, 0.6, 0.75, 1]) {
    for (const start of [-1, 0, 0.08, 0.14]) {
      const run = ride((d, t) => ({
        x: start < 0 ? (d < 3 && t < 0 ? strength : 0) : t > start + 0.16 ? 0 : Math.min(strength, Math.max(0, (t - start) / 0.085)),
      }), id)
      expect(run.trick.spinDeg).toBe(strength < 0.55 ? 180 : 360)
    }
  }
})

it.each([-1, 1])('carries held spins, corks and flips in direction %i until the landing approach', (dir) => {
  const held = (x: number, y: number) => ride((d) => d < 2 ? { x: dir * x, y: dir * y } : {})
  const spin = held(1, 0), cork = held(0.7, 0.7), flip = held(0, 1)
  for (const run of [spin, cork, flip]) {
    expect(['clean', 'perfect'], JSON.stringify(run.trick)).toContain(run.trick.grade)
  }
  expect(spin.trick.spinDeg).toBeGreaterThan(360)
  expect(cork.trick.spinDeg).toBeGreaterThan(360)
  expect(cork.trick.name).toContain('Cork')
  expect(flip.trick.flips).toBeGreaterThan(1)
})

it('adds turns in order as the original stick is held longer and never pauses between them', () => {
  const runs = [0.12, 0.5, 0.85, 1.4].map(until =>
    ride((d, t) => ({ x: d < 2 && t < until ? 1 : 0 })))
  const turns = runs.map(r => r.trick.spinDeg)
  expect(turns).toEqual([360, 360, 540, 540])
  expect(Math.max(...runs[3].rates)).toBeLessThanOrEqual(7.6)
  for (const run of runs) {
    const stopped = run.rates.findIndex(rate => rate <= 0)
    expect(stopped).toBeGreaterThan(0)
    expect(run.rates.slice(stopped).every(rate => rate === 0)).toBe(true)
  }
})

it.each([-1, 1])('accepts soft and off-axis flip inputs in direction %i without a stray spin', (dir) => {
  for (const [x, y] of [[0, 0.32], [0.53, 0.82], [-0.55, 0.83]]) {
    const run = ride((d, t) => d < 2 && t < 0.12 ? { x, y: dir * y } : {})
    expect(run.trick).toMatchObject({ flips: 1, spinDeg: 0 })
    expect(run.trick.name).toContain(dir > 0 ? 'Frontflip' : 'Backflip')
  }
})

it('cannot re-arm a flick after returning through center', () => {
  const run = ride((d, t) => ({ x: d < 2 && (t < 0.12 || t > 0.17) ? 1 : 0 }))
  expect(run.trick.spinDeg).toBe(360)
})

it.each([0.12, 0.5, 0.85])('eases a release at %s s into a clean finish without a late speed jump', (until) => {
  const run = ride((d, t) => ({ x: d < 2 && t < until ? 1 : 0 }))
  const peak = Math.max(...run.rates)
  const tail = run.rates.slice(run.rates.lastIndexOf(peak))
  const slowing = tail.filter(rate => rate < peak && rate > 0)
  const decel = tail.slice(1).map((rate, i) => (tail[i] - rate) / FIXED_DT)
  expect(slowing.length * FIXED_DT).toBeGreaterThan(0.38)
  expect(Math.max(...decel)).toBeLessThan(30)
  expect(Math.min(...decel)).toBeGreaterThanOrEqual(-1e-6)
  expect(slowing.at(-1)).toBeLessThan(0.04)
  expect(['perfect', 'clean']).toContain(run.trick.grade)
})

it.each(['kickerL', 'kickerXL'] as const)('softens the last half turn even with the stick held on %s', id => {
  const run = ride(d => ({ x: d < 2 ? 1 : 0 }), id)
  const peak = Math.max(...run.rates)
  const tail = run.rates.slice(run.rates.lastIndexOf(peak))
  const slowing = tail.filter(rate => rate < peak && rate > 0)
  expect(run.trick.spinDeg).toBe(id === 'kickerL' ? 360 : 540)
  expect(slowing.length * FIXED_DT).toBeGreaterThan(0.65)
  expect((tail.length - slowing.length) * FIXED_DT).toBeLessThan(0.1)
  expect(slowing.at(-1)).toBeLessThan(0.05)
  expect(['perfect', 'clean']).toContain(run.trick.grade)
})

it.each([-1, 1])('eases a slightly off-line spin onto the snow in direction %i', dir => {
  const s = practiceStart(slope, park.features, 'kickerXL').state
  s.grounded = false
  s.y = slope.sampleTerrain(s.x, s.z)!.height + 0.01
  s.vy = -6
  s.vz = 12
  s.vx = 0
  s.heading = dir * 0.16
  s.air = newAir(0)
  s.air.time = 1.5
  s.air.spin = dir * 2 * Math.PI
  s.air.leftPop = { approach: { x: 0, y: 0 }, closed: true, initialHalves: 2 }
  const input: SkiInput = { steer: 0, brake: 0, tuck: false, feel: 'arcade', airScheme: 'hold', popStick: { x: 0, y: 0 } }
  const step = () => stepSkier(s, input, slope.sampleTerrain, FIXED_DT)
  step()
  expect(s.grounded).toBe(true)
  const start = Math.abs(s.pivot)
  expect(start).toBeCloseTo(0.16, 3)
  const steps = []
  for (let i = 0; i < 40 && s.pivot; i++) {
    const before = s.pivot
    step()
    steps.push(dir * (s.pivot - before))
  }
  expect(steps.length * FIXED_DT).toBeGreaterThan(0.18)
  expect(Math.min(...steps)).toBeGreaterThanOrEqual(0)
  expect(Math.max(...steps)).toBeLessThan(start * 0.07)
  expect(steps[0]).toBeLessThan(start * 0.01)
  expect(steps.at(-1)).toBeLessThan(start * 0.01)
  expect(s.pivot).toBeCloseTo(0)
  expect(s.landingPivot).toBeUndefined()
})

it('keeps adding turns on a three-second flight and spots the landing', () => {
  for (const stick of [{ x: 1, y: 0 }, { x: 0.7, y: 0.7 }, { x: 0, y: -1 }]) {
    const air = newAir(0)
    air.timeToLand = 3
    startPopWindow(air, { approach: { x: 0, y: 0 }, near: true, aiming: true, released: stick }, true, 0)
    while (air.timeToLand > 0) {
      stepPopWindow(air, { popStick: stick, steer: stick.x, brake: 0, tuck: false })
      stepRotation(air, { steer: 0, pitch: 0, grab: false, feel: FEEL.arcade, hold: true }, FIXED_DT, true)
    }
    if (stick.x) expect(air.spin / Math.PI).toBeGreaterThanOrEqual(6 - 1e-6)
    else expect(-air.flip / Math.PI).toBeGreaterThanOrEqual(6 - 1e-6)
    expect(air.spinRate).toBeCloseTo(0)
    expect(air.flipRate).toBeCloseTo(0)
  }
})

it('remembers a sideways flick through a gradual return to center before release', () => {
  const run = ride((d) => ({ x: d < 5 && d > 2 ? -Math.min(1, d - 2) : 0 }))
  expect(run.setAt).toBe(0)
  expect(run.trick.spinDeg).toBe(360)
  expect(run.rates.every(rate => rate <= 0)).toBe(true)
})

it.each([0.04, 0.11, 0.17])('accepts release %s seconds after the lip with a prepared spin', (release) => {
  const run = ride((d, t) => ({ jump: d < 7 && t < release, x: d < 3 && t < 0 ? 1 : 0 }))
  expect(run.setAt).toBeGreaterThanOrEqual(release)
  expect(run.trick.spinDeg).toBe(360)
})

it('does not turn a light push into a full spin on a later opposite input', () => {
  const run = ride((_, t) => ({ x: t < 0 ? 0 : t < 0.025 ? 0.45 : -1 }))
  expect(run.trick.spinDeg).toBe(180)
  expect(run.rates.every(rate => rate >= 0)).toBe(true)
})

it.each([-1, 1])('separates a gradual sideways throw (%i) from the takeoff line', (sign) => {
  const straight = ride(() => ({}))
  for (const width of [0.8, 1.5, 2.1]) {
    const run = ride((d, t) => ({ x: t >= 0 ? 0 : sign * Math.min(1, Math.max(0, (3.5 - d) / width)) }))
    expect(run.trick.spinDeg).toBe(360)
    expect(run.departure).toBeCloseTo(straight.departure, 5)
    expect(run.takeoffX).toBeCloseTo(straight.takeoffX, 4)
  }
})

it('lets a small edge correction through after the throw detection interval', () => {
  const s = practiceStart(slope, park.features, 'kickerXL').state
  const edge = { jump: true, steer: 0.25, brake: 0, tuck: false, popStick: { x: 0.25, y: 0 } }
  expect(preparePop(s, edge, 0.3).steer).toBe(0)
  s.time += 0.07
  expect(preparePop(s, edge, 0.23).steer).toBe(0.25)
  expect(s.popSetup?.candidate).toBeUndefined()
})

it('follows a slow outward roll until release without steering into the throw', () => {
  const run = ride((d, t) => ({
    x: t < 0 ? -0.85 * Math.min(1, Math.max(0, (5 - d) / 4.4)) : 0,
    grab: t > 0.18 && t < 0.75,
  }))
  expect(run.departure).toBeCloseTo(0, 5)
  expect(run.trick).toMatchObject({ spinDeg: 360, grab: 'mute' })
})

it('eases a held tweak into the landing but returns control immediately on a new edge', () => {
  const { s } = ride((d) => ({ x: d < 2 ? 1 : 0 }))
  const edge = { steer: 1, brake: 0, tuck: false, popStick: { x: 1, y: 0 } }
  expect(preparePop(s, edge, Infinity).steer).toBe(0)
  s.time += 0.08
  expect(preparePop(s, edge, Infinity).steer).toBeCloseTo(0.5)
  expect(preparePop(s, { ...edge, steer: -1, popStick: { x: -1, y: 0 } }, Infinity).steer).toBe(-1)
  expect(preparePop(s, edge, Infinity).steer).toBe(1)
})
