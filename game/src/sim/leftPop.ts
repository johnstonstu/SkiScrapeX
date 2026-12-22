import { FREESTYLE, holdSpinThrow, type AirState } from './freestyle'
import type { SkiInput, SkiState } from './skier'

export const POP_WINDOW = 0.2
const SPIN_WINDOW = 0.32
export const GRAB_DELAY = 0.14
const PREPARE = 0.42
const MEMORY = 0.22
const FOLLOW = 0.055
const FIRM = 0.55
const REST = 0.24
const PUSH = 0.30
const EDGE_WAIT = 0.065
const EDGE_RETURN = 0.16

export interface PopStick { x: number; y: number }
export interface PopSetup {
  approach: PopStick
  near: boolean
  lastLip?: number
  aiming: boolean
  candidate?: PopStick
  sampled?: number
  started?: number
  released?: PopStick
  edgeSince?: number
  edgePeak?: number
  waitForEdge?: boolean
}
export interface PopWindow {
  approach: PopStick
  pending?: PopStick
  started?: number
  closed: boolean
  moved?: boolean
  setAt?: number
  throw?: PopStick
  initialHalves?: number
  holding?: boolean
  finish?: { duration: number; elapsed: number; angle: number }
}

const size = (stick: PopStick) => Math.max(Math.abs(stick.x), Math.abs(stick.y))

// A turn or tuck already held on approach is still skiing. Cross the centre,
// add a deliberate push or change direction to turn it into a throw.
function aim(setup: Pick<PopSetup, 'approach'>, stick: PopStick) {
  if (size(stick) < REST) setup.approach = { x: 0, y: 0 }
  const dx = stick.x - setup.approach.x
  const dy = stick.y - setup.approach.y
  const x = Math.abs(stick.x) >= 0.33 && dx * stick.x > 0 && Math.abs(dx) >= 0.33 ? stick.x : 0
  const y = Math.abs(stick.y) >= PUSH && dy * stick.y > 0 && Math.abs(dy) >= PUSH ? stick.y : 0
  return x || y ? { x, y } : undefined
}

/** Resolve the stick once per snow tick. A queued pop holds its direction
 * through the ramp even if the thumb relaxes before the skis leave it. */
export function preparePop(state: SkiState, input: SkiInput, lipIn: number): SkiInput {
  const stick = input.popStick!
  const landing = state.popLanding
  if (landing && (state.time - landing.at >= EDGE_RETURN || stick.x * landing.side <= 0.05 || input.jump)) {
    state.popLanding = undefined
  }
  const loading = input.jump || state.jumpHeld || state.popQueued !== undefined
  if (!loading || input.noPop) {
    state.popSetup = { approach: stick, near: false, aiming: false }
    return routedInput(state, input)
  }
  const setup = state.popSetup ??= { approach: { x: 0, y: 0 }, near: false, aiming: false }
  // A thumb crosses the steering range before reaching the throw threshold.
  // Only defer a new edge from center. A turn already in progress stays live.
  const edge = Math.abs(stick.x)
  if (edge < 0.035) {
    setup.edgeSince = setup.edgePeak = undefined
  } else if (setup.edgeSince === undefined) {
    setup.edgeSince = Math.abs(setup.approach.x) >= 0.035 ? -Infinity : state.time
    setup.edgePeak = edge
  } else if (state.time - setup.edgeSince < EDGE_WAIT && edge > (setup.edgePeak ?? 0) + 0.035) {
    // Keep following a continuous outward sweep, even on a slow thumb roll.
    setup.edgePeak = edge
    setup.edgeSince = state.time
  }
  const push = aim(setup, stick)
  if (lipIn <= PREPARE) setup.lastLip = state.time
  setup.near = state.popQueued !== undefined || state.time - (setup.lastLip ?? -Infinity) < 0.08
  setup.waitForEdge = setup.near && state.time - (setup.edgeSince ?? -Infinity) < EDGE_WAIT
  if (!setup.near) {
    setup.candidate = setup.released = undefined
    setup.aiming = false
    return input
  }
  if (state.time - (setup.sampled ?? -Infinity) > MEMORY) setup.candidate = undefined
  if (push && !input.grab) {
    const last = setup.released ?? setup.candidate
    const sameSide = last && push.x * last.x > 0
    if (!setup.released && !sameSide) {
      setup.started = state.time
      setup.candidate = push
    } else if (sameSide && Math.abs(push.x) > Math.abs(last.x) &&
      (!setup.released || state.time - (setup.started ?? 0) <= FOLLOW)) {
      if (setup.released) setup.released = push
      else setup.candidate = push
    }
    setup.sampled = state.time
  }
  if (!input.jump && state.jumpHeld) setup.released = setup.candidate
  setup.aiming = Boolean(setup.released || setup.candidate || input.grab)
  return routedInput(state, input)
}

/** Use the same interpretation for the sim, pace assist and visible stance. */
export function routedInput(state: SkiState, input: SkiInput): SkiInput {
  if (!input.popStick) return input
  const setting = state.air?.leftPop && (!state.air.leftPop.closed || state.air.time < GRAB_DELAY)
  if (setting || state.popSetup?.aiming || (state.air && input.grab)) {
    return { ...input, steer: 0, pitch: 0, brake: 0, tuck: false }
  }
  if (state.popSetup?.waitForEdge) return { ...input, steer: 0 }
  if (state.popLanding && state.grounded && !state.rail) {
    const t = Math.min(1, Math.max(0, (state.time - state.popLanding.at) / EDGE_RETURN))
    return { ...input, steer: input.steer * t * t * (3 - 2 * t) }
  }
  return input
}

function commit(air: AirState, window: PopWindow, stick: PopStick) {
  window.closed = true
  window.setAt = air.time
  window.throw = stick
  // A flick chooses the first finish. Only uninterrupted pressure can extend it.
  window.holding = true
  const firm = Math.abs(stick.x) >= FIRM
  const ax = Math.abs(stick.x), ay = Math.abs(stick.y)
  // A mostly vertical pull is a flip, even if the thumb wanders sideways.
  const diagonal = ax > 0.5 && ay > 0.5 && ay < ax * 1.35
  if (!diagonal && ay >= ax) {
    air.spinRate = air.spinCruise = 0
    air.flipThrow = Math.sign(stick.y)
    return
  }
  const x = Math.sign(stick.x) * (firm ? 0.75 : 0.37)
  window.initialHalves = firm ? 2 : 1
  throwFromStick(air, { x, y: diagonal ? stick.y : 0 })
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

export function startPopWindow(air: AirState, setup: PopSetup, popped: boolean, now: number) {
  const pending = setup.released ?? setup.candidate
  const started = pending && setup.started !== undefined ? setup.started - now : undefined
  const window: PopWindow = { approach: setup.approach, pending, closed: false, started }
  air.leftPop = window
  if (popped && pending && !gathering(window, air.time)) commit(air, window, pending)
}

// Allow one continuous outward stroke to finish crossing the light band.
function gathering(window: PopWindow, time: number) {
  const push = window.pending
  return push && size(push) < FIRM && time - (window.started ?? time) < FOLLOW
}

/** A grab closes an empty window. Only the original throw can carry on. */
export function stepPopWindow(air: AirState, input: SkiInput) {
  const window = air.leftPop
  if (!window || air.rail || air.quick) return
  const stick = input.popStick
  if (!stick || input.noPop) window.closed = true
  if (!window.closed && stick) {
    // Extra time for a sideways flick after a real pop. Don't extend jump
    // release, or reinterpret a late flip, cork or grab as a spin.
    const late = air.time >= POP_WINDOW
    const end = input.grab || air.time >= SPIN_WINDOW || (late && !air.popUp)
    const push = end || (late && Math.abs(stick.y) >= PUSH) ? undefined : aim(window, stick)
    if (!window.pending && push) {
      window.pending = push
      window.started = air.time
    }
    const pending = window.pending
    if (pending && air.popUp) {
      const continuing = push && (push.x * pending.x > 0 || push.y * pending.y > 0) && gathering(window, air.time)
      if (continuing && size(push) > size(pending)) window.pending = push
      if (!continuing || !gathering(window, air.time)) commit(air, window, window.pending ?? pending)
    }
    if (end) window.closed = true
  }
  const x = stick?.x ?? 0
  if (window.holding && window.throw) {
    const side = x * Math.sign(window.throw.x) >= (air.lipCork ? 0.28 : 0.18)
    const vertical = (stick?.y ?? 0) * Math.sign(window.throw.y) >= 0.33
    window.holding = !input.noPop && (air.lipCork ? side && vertical : window.initialHalves ? side : vertical)
  }
  // Holding the throw is neutral for posing until the thumb moves again.
  if (window.throw && Math.abs(x - window.throw.x) > 0.23) window.moved = true
  const posing = !window.throw || window.moved
  air.tweak = posing && window.closed && air.time >= GRAB_DELAY ? x : 0
}
