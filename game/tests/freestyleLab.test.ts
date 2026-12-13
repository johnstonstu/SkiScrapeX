import { describe, expect, it, vi } from 'vitest'
import { createFreestyleLab, describeAttempt, inputLine } from '../src/app/freestyleLab'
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

  it('shows the alternate camera and trigger layout only in D', () => {
    expect(padDiagram('bumper')).toContain('Y, Camera')
    expect(padDiagram('bumper')).toContain('LB, Crouch')
    expect(padDiagram('classic')).toContain('LB, Camera')
    expect(padDiagram('trick')).toContain('Right stick · trick at takeoff')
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
