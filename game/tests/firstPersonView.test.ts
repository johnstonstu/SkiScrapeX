import { describe, expect, it } from 'vitest'
import { FIRST_PERSON, airSight, createFirstPersonView, createGlance, firstPersonFov, jumpSightLift, levelShare, wantedLookDown } from '../src/player/firstPersonView'

const riding = { speed: 8, airTime: null, grab: false }

describe('first-person view', () => {
  it('brings a high tabletop into view without following side features or pulling up at takeoff', () => {
    const lift = (d: number, board = true) => jumpSightLift(0, 16, -15, d, 11, board)
    expect(lift(23)).toBeCloseTo(0.2)
    expect(lift(23, false)).toBeCloseTo(0.16)
    expect(lift(35)).toBeLessThan(lift(23))
    expect(lift(6)).toBeGreaterThan(0)
    expect(lift(6)).toBeLessThan(lift(23))
    expect(lift(3)).toBe(0)
    expect(lift(40)).toBe(0)
    expect(jumpSightLift(20, 16, -15, 23, 11, true)).toBe(0)
    expect(jumpSightLift(0, 16, 15, 23, 11, true)).toBe(0)
    expect(jumpSightLift(0, 3, -15, 23, 11, true)).toBe(0)
  })
  it('spots along travel in all four quadrants and limits steep late landing pitch', () => {
    for (const vx of [-5, 5]) for (const vz of [-12, 12]) {
      const view = airSight(vx, -30, vz, 0.1, 9.81)!
      expect(-Math.sin(view.yaw)).toBeCloseTo(vx / 13)
      expect(-Math.cos(view.yaw)).toBeCloseTo(vz / 13)
      expect(view.down).toBe(0.65)
    }
    expect(airSight(0, 3, 12, Infinity, 9.81)?.down).toBe(0.22)
    expect(airSight(0, -8, 0, 1, 9.81)).toBeNull()
  })
  it('looks far enough down on the snow that the ski tips are inside the picture', () => {
    // Tips are about 0.9 m ahead of the boots and the camera about 1.6 m up, 0.1 m behind them.
    const toTips = Math.atan2(1.6, 1.0)
    const bottomEdge = wantedLookDown(riding) + (FIRST_PERSON.fov / 2) * (Math.PI / 180)
    expect(bottomEdge).toBeGreaterThan(toTips + 0.12)
    // The horizon stays in the upper part of the picture, not at its edge.
    expect(wantedLookDown(riding)).toBeLessThan((FIRST_PERSON.fov / 2) * (Math.PI / 180) * 0.7)
  })

  it('lifts the eyes a little at speed and never past level', () => {
    const fast = wantedLookDown({ ...riding, speed: 30 })
    expect(fast).toBeLessThan(wantedLookDown(riding))
    expect(fast).toBeGreaterThan(0.2)
  })

  it('ignores a hop over a bump, drops to the skis on a real air, further for a grab', () => {
    expect(wantedLookDown({ ...riding, airTime: 0.1 })).toBe(wantedLookDown(riding))
    const air = wantedLookDown({ ...riding, airTime: 0.5 })
    expect(air).toBeGreaterThan(wantedLookDown(riding) + 0.1)
    expect(wantedLookDown({ ...riding, airTime: 0.5, grab: true })).toBeGreaterThan(air)
  })

  it('looks further down on a snowboard, and no less in the air than on the snow', () => {
    const board = { ...riding, board: true }
    expect(wantedLookDown(board)).toBeGreaterThan(wantedLookDown(riding))
    expect(wantedLookDown({ ...board, airTime: 0.5 })).toBeGreaterThanOrEqual(wantedLookDown(board))
  })

  it('eases between the two without a jump in any frame', () => {
    const view = createFirstPersonView()
    let last = view.step(riding, 1 / 60, true)
    let biggest = 0
    for (let i = 0; i < 180; i++) {
      const airTime = i >= 30 && i < 110 ? (i - 30) / 60 : null
      const next = view.step({ speed: 12, airTime, grab: false }, 1 / 60)
      biggest = Math.max(biggest, Math.abs(next - last))
      last = next
    }
    // Under 1.2 degrees a frame, and settled back on the riding view a second after landing.
    expect(biggest).toBeLessThan(0.021)
    expect(last).toBeCloseTo(wantedLookDown({ speed: 12, airTime: null, grab: false }), 1)
  })

  it('keeps the lens on a wide screen and opens it on a tall phone screen', () => {
    expect(firstPersonFov(16 / 9)).toBe(FIRST_PERSON.fov)
    expect(firstPersonFov(1)).toBe(FIRST_PERSON.fov)
    const tall = firstPersonFov(390 / 844)
    expect(tall).toBeGreaterThan(FIRST_PERSON.fov)
    expect(tall).toBeLessThanOrEqual(FIRST_PERSON.maxFov)
  })

  it('puts the snowboard between the front foot and the nose in the picture', () => {
    // Measured in the park: the eyes about 1.9 m over the board, 0.2 m toward the nose and 0.5 m out over the toes.
    const eyeAhead = 0.2
    const camAhead = eyeAhead - FIRST_PERSON.boardBack
    const camUp = 1.9 + FIRST_PERSON.boardUp
    const pitch = wantedLookDown({ ...riding, board: true })
    const half = (FIRST_PERSON.fov / 2) * (Math.PI / 180)
    const below = (ahead: number) => Math.atan2(camUp, ahead - camAhead)
    // Nose (0.78 m) and front binding (0.25 m) are both above the bottom edge.
    expect(below(0.78)).toBeLessThan(pitch + half - 0.1)
    expect(below(0.25)).toBeLessThan(pitch + half)
    // The horizon stays in the top third.
    expect(pitch).toBeLessThan(half * 0.8)
  })

  it('keeps the eyes level on bumps and side hills, but lets a flip or an invert turn the view', () => {
    // Riding: a 30 degree tilt looking down the hill loses most of its roll.
    expect(levelShare(0.5, -0.6, riding)).toBe(FIRST_PERSON.level)
    expect(FIRST_PERSON.level).toBeGreaterThanOrEqual(0.6)
    expect(FIRST_PERSON.level).toBeLessThan(1)
    // Upside down, deep in a flip or looking straight down at the skis: left alone.
    expect(levelShare(Math.PI, -0.2, riding)).toBe(0)
    expect(levelShare(0.3, -0.2, { ...riding, airTime: 0.6, flip: 1.2 })).toBe(0)
    expect(levelShare(0.3, -0.99, riding)).toBe(0)
    // A plain air (spins included) is levelled like the snow.
    expect(levelShare(0.3, -0.4, { ...riding, airTime: 0.6, flip: 0 })).toBe(FIRST_PERSON.level)
  })

  it.each([30, 60, 120])('reduces pitch movement on an identical repeating bump line at %i Hz', (fps) => {
    const view = createFirstPersonView()
    const dt = 1 / fps
    let slow = -0.3, previous = slow, oldPrevious = slow
    let travel = 0, oldTravel = 0
    for (let i = 0; i < fps * 4; i++) {
      const pitch = -0.3 + 0.17 * Math.sin(i * dt * Math.PI * 8)
      slow += (pitch - slow) * (1 - Math.exp(-FIRST_PERSON.pitchFollow * dt))
      const old = slow + FIRST_PERSON.bumpPitch * (pitch - slow)
      const next = pitch - view.steadyPitch(pitch, riding, dt)
      travel += Math.abs(next - previous)
      oldTravel += Math.abs(old - oldPrevious)
      previous = next
      oldPrevious = old
    }
    expect(travel).toBeLessThan(oldTravel * 0.8)
    expect(travel).toBeGreaterThan(oldTravel * 0.35)
    expect(view.steadyPitch(0.5, riding, dt, true)).toBe(0)
  })

  it('takes most of a bump out of the pitch but follows a change of slope', () => {
    const view = createFirstPersonView()
    view.steadyPitch(-0.4, riding, 1 / 60, true)
    // Over a bump the skis tip up 0.3 rad for a moment: the view keeps only part of it.
    const bump = view.steadyPitch(-0.1, riding, 1 / 60)
    expect(bump).toBeGreaterThan(0.3 * (1 - FIRST_PERSON.bumpPitch) * 0.9)
    // Onto a steeper pitch for good: within a second and a half the view follows it all.
    let settle = 0
    for (let i = 0; i < 90; i++) settle = view.steadyPitch(-0.6, riding, 1 / 60)
    expect(Math.abs(settle)).toBeLessThan(0.01)
    // In a flip the view turns with the skis, and picks up again after landing without a jump.
    for (let i = 0; i < 30; i++) expect(view.steadyPitch(-0.6 + i * 0.05, { ...riding, airTime: 0.5, flip: 1 + i * 0.1 }, 1 / 60)).toBe(0)
    expect(Math.abs(view.steadyPitch(0.85, riding, 1 / 60))).toBeLessThan(0.01)
  })

  describe('looking over a shoulder riding switch', () => {
    const back = { switch: true, travel: Math.PI - 0.1, speed: 8 }
    const settle = (glance: ReturnType<typeof createGlance>, input: Parameters<ReturnType<typeof createGlance>['step']>[0], frames = 120) => {
      let yaw = 0
      for (let i = 0; i < frames; i++) yaw = glance.step(input, 1 / 60)
      return yaw
    }

    it('turns the head toward where you are going, short of all the way round on skis', () => {
      const glance = createGlance()
      const yaw = settle(glance, back)
      expect(yaw).toBeCloseTo(FIRST_PERSON.glance, 2)
      expect(yaw).toBeGreaterThan(2.3)
      expect(yaw).toBeLessThan(Math.PI - 0.3)
      // Travel on the other side: the other shoulder.
      expect(settle(createGlance(), { ...back, travel: -(Math.PI - 0.4) })).toBeCloseTo(-FIRST_PERSON.glance, 2)
      // A switch skid with the travel well off the tails: the view follows the travel exactly.
      expect(settle(createGlance(), { ...back, travel: 2 })).toBeCloseTo(2, 2)
    })

    it('swaps the whole way round on a snowboard', () => {
      expect(Math.abs(settle(createGlance(), { ...back, board: true, travel: Math.PI }))).toBeCloseTo(Math.PI, 2)
    })

    it('leaves the view alone riding forward, sliding sideways forward, stopped or on a chair', () => {
      expect(createGlance().want({ switch: false, travel: Math.PI / 2, speed: 8 })).toBe(0)
      expect(createGlance().want({ ...back, speed: 0.2 })).toBe(0)
      expect(createGlance().want({ ...back, off: true })).toBe(0)
    })

    it('holds a shoulder while the travel wobbles about straight back, and swaps down the hill, never up it', () => {
      const glance = createGlance()
      settle(glance, { ...back, travel: Math.PI - 0.3 })
      // Wobbling either side of straight back by less than the hold: still on the right shoulder.
      for (let i = 0; i < 60; i++) glance.step({ ...back, travel: Math.PI + (i % 2 ? 0.1 : -0.1) }, 1 / 60)
      expect(glance.yaw).toBeGreaterThan(2)
      // Clearly on the left now: the head swings to the left shoulder through straight back,
      // so on the way |yaw| only grows past the glance, it never passes through looking up the hill.
      let least = Infinity
      for (let i = 0; i < 120; i++) least = Math.min(least, Math.abs(glance.step({ ...back, travel: -(Math.PI - 0.4) }, 1 / 60)))
      expect(least).toBeGreaterThan(2.3)
      expect(glance.yaw).toBeCloseTo(-FIRST_PERSON.glance, 2)
    })

    it('lets a spin in a real air show, but stays on the travel through a hop round', () => {
      const glance = createGlance()
      settle(glance, back)
      const spun = settle(glance, { ...back, air: { spin: 2, flip: 0, quick: false } })
      expect(Math.abs(spun)).toBeLessThan(0.05)
      // A hop 180 to forward: the skis come round under a still view (travel in their frame shrinks).
      const hop = createGlance()
      settle(hop, back)
      const view: number[] = []
      for (let i = 0; i <= 24; i++) {
        const body = (i / 24) * (Math.PI - 0.1)
        view.push(body + hop.step({ ...back, travel: Math.PI - 0.1 - body, air: { spin: body, flip: 0, quick: true } }, 1 / 60))
      }
      // The view (body + head) stays within 0.5 rad of where it started: the head comes off its 150 degree stop onto the travel, then holds it.
      for (const v of view) expect(Math.abs(v - view[0])).toBeLessThan(0.5)
    })
  })
})
