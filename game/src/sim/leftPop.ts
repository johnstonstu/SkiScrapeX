import { FREESTYLE, holdSpinThrow, type AirState } from './freestyle'
import type { SkiInput, SkiState } from './skier'

export const POP_WINDOW = 0.14
const PREPARE = 0.3
const REST = 0.24
const PUSH = 0.4

export interface PopStick { x: number; y: number }
export interface PopSetup {
  approach: PopStick
  near: boolean
  lastLip?: number
  aiming: boolean
  candidate?: PopStick
  sampled?: number
  released?: PopStick
}
export interface PopWindow {
  approach: PopStick
  pending?: PopStick
  closed: boolean
  moved?: boolean
  setAt?: number
  throw?: PopStick
}

const size = (stick: PopStick) => Math.max(Math.abs(stick.x), Math.abs(stick.y))

// A turn or tuck already held on approach is still skiing. Cross the centre,
// add a deliberate push or change direction to turn it into a throw.
function aim(setup: Pick<PopSetup, 'approach'>, stick: PopStick) {
  if (size(stick) < REST) setup.approach = { x: 0, y: 0 }
  const dx = stick.x - setup.approach.x
  const dy = stick.y - setup.approach.y
  const x = Math.abs(stick.x) >= PUSH && dx * stick.x > 0 && Math.abs(dx) >= PUSH ? stick.x : 0
  const y = Math.abs(stick.y) >= PUSH && dy * stick.y > 0 && Math.abs(dy) >= PUSH ? stick.y : 0
  return x || y ? { x, y } : undefined
}

/** Resolve the stick once per snow tick. A queued pop holds its direction
 * through the ramp even if the thumb relaxes before the skis leave it. */
export function preparePop(state: SkiState, input: SkiInput, lipIn: number): SkiInput {
  const stick = input.popStick!
  const loading = input.jump || state.jumpHeld || state.popQueued !== undefined
  if (!loading || input.noPop) {
    state.popSetup = { approach: stick, near: false, aiming: false }
    return input
  }
  const setup = state.popSetup ??= { approach: { x: 0, y: 0 }, near: false, aiming: false }
  const push = aim(setup, stick)
  if (lipIn <= PREPARE) setup.lastLip = state.time
  setup.near = state.popQueued !== undefined || state.time - (setup.lastLip ?? -Infinity) < 0.08
  if (!setup.near) {
    setup.candidate = setup.released = undefined
    setup.aiming = false
    return input
  }
  if (push && !input.grab && !setup.released) {
    setup.candidate = push
    setup.sampled = state.time
  }
  if (state.time - (setup.sampled ?? -Infinity) > 0.09) setup.candidate = undefined
  if (!input.jump && state.jumpHeld) setup.released = setup.candidate
  setup.aiming = Boolean(setup.released || setup.candidate || input.grab)
  return routedInput(state, input)
}

/** Use the same interpretation for the sim, pace assist and visible stance. */
export function routedInput(state: SkiState, input: SkiInput): SkiInput {
  if (!input.popStick) return input
  const setting = state.air?.leftPop && state.air.time < POP_WINDOW
  if (setting || state.popSetup?.aiming || (state.air && input.grab)) {
    return { ...input, steer: 0, pitch: 0, brake: 0, tuck: false }
  }
  return input
}

function commit(air: AirState, window: PopWindow, stick: PopStick) {
  window.closed = true
  window.setAt = air.time
  window.throw = stick
  throwFromStick(air, stick)
}

/** One direction classification for every stick-based throw. */
export function throwFromStick(air: AirState, stick: PopStick, carry = 0) {
  const diagonal = Math.abs(stick.x) > 0.5 && Math.abs(stick.y) > 0.5
  const flip = !diagonal && Math.abs(stick.y) >= FREESTYLE.holdFlipPush && Math.abs(stick.y) >= Math.abs(stick.x)
  const spin = flip ? 0 : holdSpinThrow(stick.x)
  air.spinRate = air.spinCruise = spin + (carry * spin > 0 ? carry : 0)
  if (flip) air.flipThrow = Math.sign(stick.y)
  if (diagonal && spin) air.lipCork = Math.sign(stick.y)
}

export function startPopWindow(air: AirState, setup: PopSetup, popped: boolean) {
  const pending = setup.released ?? setup.candidate
  const window: PopWindow = { approach: setup.approach, pending, closed: false }
  air.leftPop = window
  if (popped && pending) commit(air, window, pending)
}

/** A grab closes an empty window. Once the throw is set there is no path
 * back to rotation input, including when the player lets go and pushes again. */
export function stepPopWindow(air: AirState, input: SkiInput) {
  const window = air.leftPop
  if (!window || air.rail || air.quick) return
  const stick = input.popStick
  if (!stick || input.noPop || input.grab || air.time >= POP_WINDOW) window.closed = true
  if (!window.closed && stick) {
    window.pending ??= aim(window, stick)
    if (window.pending && air.popUp) commit(air, window, window.pending)
  }
  // Holding the throw is neutral for posing until the thumb moves again.
  const x = stick?.x ?? 0
  if (window.throw && Math.abs(x - window.throw.x) > 0.23) window.moved = true
  const posing = !window.throw || window.moved
  air.tweak = posing && window.closed && air.time >= POP_WINDOW ? x : 0
}
