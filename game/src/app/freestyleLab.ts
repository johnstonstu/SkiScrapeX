import type { AirReport, Approach } from './rideLog'
import type { SkiInput, SkiState } from '../sim'
import { POP_WINDOW } from '../sim/leftPop'
import { wrapAngle } from '../sim/vec'
import { createPractice, type Drill } from './practice'

const DISPLAY_ATTEMPTS = 4
const SESSION_ATTEMPTS = 60

export const LAB_DEFAULTS = {
  padDeadZone: 0.12, trickDeadZone: 0.12, radialPad: false, trickSensitivity: 1, rumbleStrength: 1,
  mouseGrabs: false, trimLip: true, landingView: false, steadyEyes: false, showInputs: false,
}
export type LabOptions = typeof LAB_DEFAULTS

export function inputLine(input: SkiInput): string {
  const percent = (v = 0) => Math.round(v * 100)
  if (input.popStick) {
    const { x, y } = input.popStick
    return [`Left stick ${percent(x)} / ${percent(y)}`, input.jump ? 'loading' : '', input.grab ? input.grabKind ?? 'grab' : ''].filter(Boolean).join(' · ')
  }
  const turn = input.trick?.x ?? input.spin ?? input.steer
  const pitch = input.trick?.y ?? input.pitch
  return [
    `Edge ${percent(input.steer)}`, `spin ${percent(turn)}`, `pitch ${percent(pitch)}`,
    input.jump ? 'loading' : '', input.tuck ? 'tuck' : '', input.brake ? 'brake' : '',
    input.grab ? input.grabKind ?? 'grab' : '',
  ].filter(Boolean).join(' · ')
}

interface Attempt {
  setup: string
  input: string
  result: AirReport
  release: number | null
  runHelp: number
  lateTrim: number
  exit: number
  pin: string | null
  travelFromPin: number | null
  airSpin: number
  airFlip: number
  holdMs?: number
  finishMs?: number
  peakRate?: number
}

const degrees = (radians: number) => radians * 180 / Math.PI
const travelHeading = (s: SkiState) => Math.atan2(-s.vx, s.vz)

export function describeAttempt(a: Attempt): string {
  const r = a.result
  const kmh = (speed: number) => (speed * 3.6).toFixed(1)
  const delta = (speed: number) => (speed > 0 ? '+' : '') + kmh(speed)
  const timing = a.release === null ? 'no release' : `release ${a.release > 0 ? '+' : ''}${a.release} ms from lip`
  return [
    `${r.what} · ${r.trick ?? 'Air'} · ${r.crashed ? 'crash' : r.grade ?? 'ungraded'} · ${r.airTime.toFixed(2)} s`,
    `${a.setup} · ${timing}`,
    [r.outcome, r.spinErr === null ? '' : `${Math.round(r.spinErr)}° off line`, r.efh === null ? '' : `${r.efh.toFixed(1)} m equivalent drop`].filter(Boolean).join(' · '),
    `Lip input · ${a.input}`,
    `Speed (km/h) · run-in help ${delta(a.runHelp)} · lip ${kmh(r.lipBefore)} → ${kmh(r.lipAfter)} · late trim ${delta(a.lateTrim)} · exit ${kmh(a.exit)}`,
  ].filter(Boolean).join('\n')
}

export function describeSessionAttempt(attempt: Attempt): string {
  const { offLine, spinAtLip } = attempt.result
  const turn = (value: number, unit: string) => {
    const rounded = Math.round(value)
    return rounded === 0 ? `0${unit}` : `${Math.abs(rounded)}${unit} ${rounded > 0 ? 'right' : 'left'}`
  }
  const detail = [
    attempt.pin ? `Pin ${attempt.pin}` : '',
    attempt.travelFromPin === null ? '' : `takeoff ${turn(attempt.travelFromPin, '°')} from pin direction`,
    offLine === null ? '' : `takeoff ${turn(offLine, '°')} from feature line`,
    `lip spin ${turn(spinAtLip, '°/s')}`,
    `air rotation near touchdown ${turn(attempt.airSpin, '°')}`,
    Math.abs(attempt.airFlip) > 1 ? `flip ${Math.round(Math.abs(attempt.airFlip))}° ${attempt.airFlip > 0 ? 'forward' : 'backward'}` : '',
    attempt.holdMs === undefined ? '' : `stick held ${attempt.holdMs} ms`,
    attempt.peakRate ? `peak ${Math.round(attempt.peakRate)}°/s` : '',
    attempt.finishMs ? `slowdown ${attempt.finishMs} ms` : '',
  ]
  return `${describeAttempt(attempt)}\n${detail.filter(Boolean).join(' · ')}`
}

/** Session only. A pin stays put even when the rider clears another feature. */
export function createFreestyleLab() {
  const options = { ...LAB_DEFAULTS }
  const practice = createPractice()
  const sessionAttempts: Attempt[] = []
  let stage: unknown
  let pin: Approach | null = null
  let previous: AirReport | null = null
  let active: Omit<Attempt, 'result' | 'exit'> | null = null
  let inAir = false, loading = false, release = -Infinity, lip = 0, runHelp = 0
  function reset() {
    active = null
    inAir = loading = false
    release = -Infinity
    runHelp = 0
  }
  return {
    options, sessionAttempts, reset, practice,
    get attempts() { return sessionAttempts.slice(0, DISPLAY_ATTEMPTS) },
    get pin() { return pin },
    toggle(approach: Approach | null) {
      practice.choose(null)
      pin = pin ? null : approach
    },
    select(id: Drill, approach: Approach) {
      practice.choose(id)
      pin = approach
    },
    stage(next: unknown) {
      if (stage === next) return
      stage = next
      practice.choose(null)
      pin = previous = null
      sessionAttempts.length = 0
      reset()
    },
    /** Called once per physics tick. Capture the actual input at takeoff, before any menu changes. */
    step(s: SkiState, input: SkiInput, before: number, air: AirReport | null, setup: () => string) {
      if (loading && !input.jump) release = s.time
      loading = Boolean(input.jump)
      const flight = s.air
      if (flight && !inAir) {
        lip = s.time
        const pinState = pin?.state
        active = {
          setup: setup(), input: inputLine(input), runHelp, lateTrim: 0,
          release: lip - release <= 0.5 ? Math.round((release - lip) * 1000) : null,
          pin: pin?.what ?? null,
          travelFromPin: pinState && (pinState.vx || pinState.vz) && (s.vx || s.vz)
            ? degrees(wrapAngle(travelHeading(s) - travelHeading(pinState))) : null,
          airSpin: 0, airFlip: 0,
        }
        runHelp = 0
      } else if (flight && active) {
        active.lateTrim += s.speed - before
        const releaseWindow = flight.leftPop ? POP_WINDOW : 0.15
        if (release === s.time && release - lip <= releaseWindow + 1e-6) {
          active.release = Math.round((release - lip) * 1000)
        }
      }
      if (flight && active) {
        active.airSpin = degrees(flight.spin)
        active.airFlip = degrees(flight.flip)
        const pop = flight.leftPop
        if (pop?.throw && pop.setAt !== undefined) {
          const { x, y } = pop.throw
          if (pop.holding !== undefined && (pop.holding || active.holdMs === undefined)) {
            active.holdMs = Math.round(1000 * (flight.time - pop.setAt))
          }
          active.peakRate = Math.max(active.peakRate ?? 0, degrees(Math.max(Math.abs(flight.spinRate), Math.abs(flight.flipRate))))
          if (pop.finish) active.finishMs = Math.round(1000 * Math.min(pop.finish.elapsed, pop.finish.duration))
          active.input = `Left stick ${Math.round(100 * x)} / ${Math.round(100 * y)} · set +${Math.round(1000 * pop.setAt)} ms`
        }
      }
      if (air && air !== previous && active) {
        sessionAttempts.unshift({ ...active, result: air, exit: s.speed })
        if (sessionAttempts.length > SESSION_ATTEMPTS) sessionAttempts.pop()
      }
      previous = air
      inAir = Boolean(s.air)
      if (!inAir) {
        active = null
        runHelp = s.grounded && !s.rail && !s.crashed ? runHelp + s.speed - before : 0
      }
    },
  }
}
export type FreestyleLab = ReturnType<typeof createFreestyleLab>
