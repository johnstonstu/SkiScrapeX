import { describe, expect, it, vi } from 'vitest'
import { createFreestyleLab, describeAttempt, describeSessionAttempt, inputLine } from '../src/app/freestyleLab'
import { createParkPace } from '../src/app/parkPace'
import type { AirReport } from '../src/app/rideLog'
import { createHaptics } from '../src/player/haptics'
import { createSkiState, FIXED_DT, type SkiInput, type TrickEvent } from '../src/sim'
import { newAir } from '../src/sim/freestyle'
import { FEATURES, type PlacedFeature } from '../src/world/park'
import { padDiagram } from '../src/ui/padDiagram'

const start = () => createSkiState({ x: 0, z: 0, heading: 0 })
const input: SkiInput = { steer: -0.2, brake: 0, tuck: false, trick: { x: 0.8, y: 0 } }
const result = { what: 'XL', grade: 'clean', airTime: 1.8, lipBefore: 20, lipAfter: 17, trick: '360', spinErr: 7, efh: 1.4, outcome: 'sweet' } as AirReport

describe('pinned practice', () => {
  it('retains the chosen approach across restarts and forgets it when changing stages', () => {
    const lab = createFreestyleLab()
    lab.stage('demo')
    const pin = { what: 'XL', state: start(), lead: 2 }
    lab.toggle(pin)
    lab.reset()
    lab.stage('demo')
    expect(lab.pin).toBe(pin)
    lab.stage('mountain')
    expect(lab.pin).toBeNull()
  })

  it('separates timing, on-snow help, takeoff speed, a late trim and exit speed, once per landing', () => {
    const lab = createFreestyleLab(), s = start()
    const setup = () => 'D'
    expect(inputLine(input)).toContain('Edge -20 · spin 80')
    s.speed = 18
    lab.step(s, { ...input, jump: true }, 17, null, setup)
    s.time = 1
    s.grounded = false
    s.air = newAir(0)
    s.speed = 17
    lab.step(s, { ...input, jump: true }, 20, null, setup)
    s.time += 0.08
    s.speed = 16
    lab.step(s, input, 17, null, setup)
    s.grounded = true
    s.air = null
    s.speed = 15
    lab.step(s, input, 15, result, setup)
    lab.step(s, input, 15, result, setup)
    expect(lab.attempts).toHaveLength(1)
    expect(lab.attempts[0]).toMatchObject({ release: 80, runHelp: 1, lateTrim: -1, exit: 15 })
    expect(describeAttempt(lab.attempts[0])).toContain('lip 72.0 → 61.2')
    expect(describeAttempt(lab.attempts[0])).toContain('sweet · 7° off line · 1.4 m equivalent drop')
  })

  it('keeps a longer report across practice pins while the panel shows only the last four jumps', () => {
    const lab = createFreestyleLab()
    const s = start()
    lab.stage('demo')
    const pin = start()
    pin.vz = 10
    for (let i = 0; i < 62; i++) {
      const firstPin = i < 59
      lab.select(firstPin ? 'kickerL' : 'kickerXL', { what: firstPin ? 'Large' : 'XL', state: pin, lead: 2 })
      lab.reset()
      s.air = newAir(0)
      s.air.spin = -2 * Math.PI
      s.grounded = false
      s.vx = -1
      s.vz = 1
      lab.step(s, input, s.speed, null, () => 'E')
      s.air = null
      s.grounded = true
      lab.step(s, input, s.speed, { ...result, offLine: -12, spinAtLip: -90 }, () => 'E')
    }
    expect(lab.attempts.map((attempt) => attempt.pin)).toEqual(['XL', 'XL', 'XL', 'Large'])
    expect(lab.sessionAttempts).toHaveLength(60)
    expect(lab.sessionAttempts.at(-1)?.pin).toBe('Large')
    expect(describeSessionAttempt(lab.sessionAttempts[0])).toContain(
      'Pin XL · takeoff 45° right from pin direction · takeoff 12° left from feature line · lip spin 90°/s left · air rotation near touchdown 360° left',
    )
  })

  it('records an E release at the end of its 200 ms window', () => {
    const lab = createFreestyleLab(), s = start()
    const setup = () => 'E'
    const pop = { ...input, popStick: { x: 0, y: 0 } }
    s.air = newAir(0)
    s.air.leftPop = { approach: pop.popStick, closed: false }
    s.grounded = false
    s.time = 1
    lab.step(s, { ...pop, jump: true }, s.speed, null, setup)
    s.time = 1.2
    lab.step(s, pop, s.speed, null, setup)
    s.air = null
    s.grounded = true
    lab.step(s, pop, s.speed, result, setup)
    expect(lab.attempts[0].release).toBe(200)
  })

  it('keeps stick time and peak speed separate from the backflip slowdown in the copied report', () => {
    const lab = createFreestyleLab(), s = start()
    const setup = () => 'E'
    s.grounded = false
    s.air = newAir(0)
    s.air.leftPop = {
      approach: { x: 0, y: 0 }, closed: true, throw: { x: 0, y: 1 }, setAt: 0.1, holding: true,
    }
    s.air.time = 0.55
    s.air.flipRate = -2 * Math.PI
    lab.step(s, input, s.speed, null, setup)
    s.air.time = 1.45
    s.air.leftPop.holding = false
    s.air.leftPop.finish = { duration: 0.75, elapsed: 0.754, angle: -1 }
    s.air.flipRate = 0
    s.air.flip = -2 * Math.PI
    lab.step(s, input, s.speed, null, setup)
    s.air = null
    s.grounded = true
    lab.step(s, input, s.speed, { ...result, trick: 'Backflip' }, setup)
    expect(describeSessionAttempt(lab.attempts[0])).toContain(
      'flip 360° backward · stick held 450 ms · peak 360°/s · slowdown 750 ms',
    )
  })

  it('shows the alternate camera and trigger layout only in D', () => {
    expect(padDiagram('bumper')).toContain('Y, Camera')
    expect(padDiagram('bumper')).toContain('LB, Crouch')
    expect(padDiagram('classic')).toContain('LB, Camera')
    expect(padDiagram('trick')).toContain('Right stick, Trick at takeoff')
    expect(padDiagram('left')).not.toContain('Music player')
  })

  it('shows E with left-stick tricks, standard pop and camera, and trigger grabs', () => {
    const diagram = padDiagram('left')
    expect(diagram).toContain('Set trick at pop · air pose')
    expect(diagram).toContain('Choose grab with ↑ or ↓')
    expect(diagram).toContain('A, Crouch, release to jump')
    expect(diagram).toContain('LB, Camera')
    expect(diagram).toContain('LT, Left-hand grab')
    expect(diagram).toContain('RT, Right-hand grab')
  })

  it('can switch off both takeoff corrections independently of full run-in help', () => {
    const feature = { spec: FEATURES.kickerXL, dirX: 0, dirZ: 1, lip: { x: 0, y: 0, z: 0 }, window: [11, 15] } as PlacedFeature
    for (const trim of [false, true]) {
      const s = start(), pace = createParkPace()
      s.speed = s.vz = 22
      s.grounded = false
      s.air = newAir(0)
      pace.step(s, input, [feature], [], FIXED_DT, 1, 1, trim)
      if (trim) expect(s.speed).toBeLessThan(15)
      else expect(s.vz).toBe(22)
      s.speed = s.vz = 21
      s.air.popUp = 1.5
      s.time += 0.08
      pace.step(s, input, [feature], [], FIXED_DT, 1, 1, trim)
      if (trim) expect(s.speed).toBeLessThan(15)
      else expect(s.vz).toBe(21)
    }
  })
})

describe('distinct takeoff and touchdown pulses', () => {
  it('leaves a centered rail quiet and warns faster near the edge without masking contact', () => {
    const rumble = vi.fn(), h = createHaptics(rumble), s = start()
    s.rail = { balance: 0.65, press: 'none' } as NonNullable<typeof s.rail>
    s.chatter = 0.8
    h.update(s, 0)
    h.update(s, 70)
    expect(rumble.mock.calls).toEqual([[0.2, 0.45, 60]])
    h.update(s, 180)
    h.update(s, 305)
    expect(rumble).toHaveBeenCalledTimes(2)
    s.rail.balance = -0.95
    h.update(s, 360)
    h.update(s, 485)
    expect(rumble).toHaveBeenCalledTimes(4)
    expect(rumble.mock.calls[3][0]).toBeGreaterThan(rumble.mock.calls[1][0])
    s.rail.balance = 0
    h.update(s, 800)
    expect(rumble).toHaveBeenCalledTimes(4)
  })

  it('plays one impact on a graded crash', () => {
    const rumble = vi.fn(), h = createHaptics(rumble), s = start()
    s.crashed = 1
    h.landing({ grade: 'crash', efh: 3 } as TrickEvent)
    h.update(s, 0)
    expect(rumble).toHaveBeenCalledTimes(1)
  })
  it('pulses only once for a real pop, and preserves the graded landing over chatter', () => {
    const rumble = vi.fn(), h = createHaptics(rumble), s = start()
    s.grounded = false
    s.air = newAir(0)
    s.vy = -6
    h.update(s, 0)
    expect(rumble).not.toHaveBeenCalled()
    s.air.popUp = 1.2
    h.update(s, 20)
    h.update(s, 40)
    expect(rumble).toHaveBeenCalledTimes(1)
    expect(rumble.mock.calls[0][2]).toBe(45)
    s.grounded = true
    s.air = null
    s.chatter = 0.8
    h.landing({ grade: 'sketchy', efh: 2 } as TrickEvent)
    h.update(s, 1200)
    expect(rumble).toHaveBeenCalledTimes(2)
    expect(rumble.mock.calls[1][2]).toBe(140)
  })
})
