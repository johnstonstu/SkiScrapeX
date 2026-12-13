import { createHoldTap } from './holdTap'
import type { Action } from './input'
import type { AirScheme } from '../app/airScheme'

/** `prevGroup` and `nextGroup` (LB and RB) jump between the sections of a long list. */
export type MenuCommand = 'up' | 'down' | 'left' | 'right' | 'accept' | 'back' | 'prevGroup' | 'nextGroup'

/** D-pad up: tap to go back to the session marker, hold to drop one here. */
const MARKER_BUTTON = 12

const shortcuts: Record<number, Action> = { 9: 'pause', 8: 'runs', 1: 'skip', 13: 'map', 14: 'prevTrack', 15: 'nextTrack', 11: 'player' }

export interface GamepadOptions {
  /** Neutral movement to ignore on the steering and trick sticks respectively, 0 to 0.5. */
  padDeadZone: number
  trickDeadZone: number
  /** Treat the neutral area as a circle and preserve the direction of diagonals. */
  radialPad: boolean
  airScheme: AirScheme
  twoStick: boolean
}

export const DEFAULT_GAMEPAD_OPTIONS: GamepadOptions = { padDeadZone: 0.12, trickDeadZone: 0.12, radialPad: false, airScheme: 'classic', twoStick: false }

function stickAxes(x: number, y: number, deadZone: number, radial: boolean): [number, number] {
  const zone = Math.max(0, Math.min(0.5, deadZone))
  const scale = (magnitude: number) => Math.min(1, Math.max(0, (magnitude - zone) / (1 - zone)))
  const signed = (value: number) => Math.abs(value) <= zone ? 0 : Math.sign(value) * scale(Math.abs(value))
  if (!radial) return [signed(x), signed(y)]
  const length = Math.hypot(x, y)
  if (length <= zone) return [0, 0]
  const gain = scale(length) / length
  return [x * gain, y * gain]
}

const TRIGGER_ON = 0.3
const TRIGGER_OFF = 0.22
const neutral = { x: 0, y: 0, jump: false, tuck: false, left: 0, right: false, leftGrab: false, brake: 0, rx: 0, ry: 0, skip: false }

type VibrationActuator = { playEffect(type: 'dual-rumble', params: {
  startDelay: number
  duration: number
  weakMagnitude: number
  strongMagnitude: number
}): Promise<unknown> }

export function createGamepadInput() {
  const before = new Set<number>()
  const physicallyHeld = new Set<number>()
  const blockedButtons = new Set<number>()
  let direction: MenuCommand | null = null
  let repeatAt = 0
  let leftBlocked = false
  let rightBlocked = false
  let active: Gamepad | null = null
  let seenPad = false
  let leftGrab = false
  let rightGrab = false
  const rawAxes: [number, number, number, number] = [0, 0, 0, 0]
  /**
   * Triggers are the hands (Stu, 2026-11-29): RT grabs with the right hand, LT with the left
   * (`left` is LT's travel 0..1). RB slows down and stops; LT no longer brakes, so a grab held
   * into a landing does not slow the rider.
   */
  const state = { ...neutral }
  const marker = createHoldTap()
  return {
    state,
    rawAxes: rawAxes as readonly [number, number, number, number],
    get connected() {
      return active !== null
    },
    /** The active pad's id string (its make and model), or '' with none. */
    get id() {
      return active?.id ?? ''
    },
    /** 0..1 while the marker button is held toward a drop. */
    markerProgress(now: number) {
      return marker.progress(now)
    },
    /** On retry/focus/menu transitions, held inputs wait for a physical release. */
    rearm() {
      for (const i of physicallyHeld) blockedButtons.add(i)
      leftBlocked ||= state.x !== 0 || state.y !== 0
      rightBlocked ||= state.rx !== 0 || state.ry !== 0
      leftGrab = rightGrab = false
      Object.assign(state, neutral)
      marker.cancel()
    },
    /** Dual-rumble when the pad supports it; fails silently otherwise. */
    rumble(weak: number, strong: number, durationMs = 80) {
      const actuator = (active as Gamepad & { vibrationActuator?: VibrationActuator } | null)?.vibrationActuator
      if (!actuator?.playEffect) return
      const clamp = (v: number) => Math.max(0, Math.min(1, v))
      void actuator.playEffect('dual-rumble', {
        startDelay: 0,
        duration: Math.max(16, durationMs),
        weakMagnitude: clamp(weak),
        strongMagnitude: clamp(strong),
      }).catch(() => {})
    },
    poll(now: number, inMenu: boolean, actions: Set<Action>, options = DEFAULT_GAMEPAD_OPTIONS) {
      const commands: MenuCommand[] = []
      Object.assign(state, neutral)
      const pads = Array.from(navigator.getGamepads?.() ?? [])
      const current = active === null ? null : pads[active.index]
      const pad = current?.connected ? current : pads.find((p) => p?.connected && p.axes.length >= 2 && p.buttons.length >= 10) ?? null
      const changed = pad?.index !== active?.index || pad?.id !== active?.id
      const reconnected = changed && seenPad
      if (changed) {
        before.clear()
        physicallyHeld.clear()
        blockedButtons.clear()
        direction = null
        leftBlocked = rightBlocked = reconnected
        leftGrab = rightGrab = false
        marker.cancel()
      }
      active = pad
      for (let i = 0; i < rawAxes.length; i++) rawAxes[i] = pad?.axes[i] ?? 0
      if (!pad) return { commands, used: false, changed }
      seenPad = true
      const bumper = !options.twoStick && options.airScheme === 'bumper'
      const hysteresis = !options.twoStick && options.airScheme !== 'classic'
      const down = (i: number) => Boolean(pad.buttons[i]?.pressed)
      const trigger = (i: number) => (pad.buttons[i]?.value ?? 0) || (down(i) ? 1 : 0)
      const held = (i: number) => i === 6 || i === 7 ? trigger(i) > TRIGGER_OFF : down(i)
      if (reconnected) {
        for (let i = 0; i < pad.buttons.length; i++) {
          if (held(i)) blockedButtons.add(i)
          if (down(i)) before.add(i)
        }
      }
      const pressed = (i: number) => down(i) && !before.has(i)
      const [x, y] = stickAxes(rawAxes[0], rawAxes[1], options.padDeadZone, options.radialPad)
      const [rx, ry] = pad.mapping === 'standard' || pad.axes.length === 4 ? stickAxes(rawAxes[2], rawAxes[3], options.trickDeadZone, options.radialPad) : [0, 0]
      const engaged = Math.max(Math.abs(x), Math.abs(y)) > 0.5
      if (!x && !y) leftBlocked = false
      if (!rx && !ry) rightBlocked = false
      if (inMenu) {
        leftBlocked ||= x !== 0 || y !== 0
        rightBlocked ||= rx !== 0 || ry !== 0
        const nav = reconnected ? null : down(12) ? 'up' : down(13) ? 'down' : down(14) ? 'left' : down(15) ? 'right'
          : !engaged ? null : Math.abs(x) > Math.abs(y) ? (x < 0 ? 'left' : 'right') : (y < 0 ? 'up' : 'down')
        if (nav && (nav !== direction || now >= repeatAt)) {
          commands.push(nav)
          repeatAt = now + (nav === direction ? 125 : 330)
        }
        direction = nav
        if (pressed(0)) commands.push('accept')
        if (pressed(1)) commands.push('back')
        if (pressed(4)) commands.push('prevGroup')
        if (pressed(5)) commands.push('nextGroup')
        if (pressed(9)) actions.add('pause')
        // View opened the runs from the snow; it closes them again (and opens them from the pause menu).
        if (pressed(8)) actions.add('runs')
        leftGrab = rightGrab = false
        marker.cancel()
      } else {
        direction = null
        const available = (i: number) => down(i) && !blockedButtons.has(i)
        state.x = leftBlocked ? 0 : x
        state.y = leftBlocked ? 0 : y
        state.rx = rightBlocked ? 0 : rx
        state.ry = rightBlocked ? 0 : ry
        state.jump = available(0) || (bumper && available(4))
        // X / Square: tuck, for two-stick skis (the sticks are busy).
        state.tuck = available(2)
        state.left = blockedButtons.has(6) ? 0 : trigger(6)
        leftGrab = state.left > (hysteresis && leftGrab ? TRIGGER_OFF : TRIGGER_ON)
        const right = blockedButtons.has(7) ? 0 : trigger(7)
        rightGrab = right > (hysteresis && rightGrab ? TRIGGER_OFF : TRIGGER_ON)
        state.leftGrab = leftGrab
        state.right = rightGrab
        state.brake = available(5) ? 1 : 0
        // B held: Skip in a lift lane (world/skipLanes.ts). Its press is also the 'skip' action.
        state.skip = available(1)
        const camera = bumper ? 3 : 4
        if (pressed(10) && available(10)) actions.add('retryPin')
        if (pressed(camera) && available(camera)) actions.add('camera')
        for (const [button, action] of Object.entries(shortcuts)) {
          const i = Number(button)
          if (pressed(i) && available(i)) actions.add(action)
        }
        const press = marker.update(available(MARKER_BUTTON), now)
        if (press === 'tap') actions.add('markerBack')
        else if (press === 'hold') actions.add('markerSet')
      }
      let used = x !== 0 || y !== 0 || rx !== 0 || ry !== 0
      for (let i = 0; i < pad.buttons.length; i++) {
        if (held(i)) {
          used = true
          physicallyHeld.add(i)
          if (inMenu) blockedButtons.add(i)
        } else {
          physicallyHeld.delete(i)
          blockedButtons.delete(i)
        }
        if (down(i)) {
          used = true
          before.add(i)
        } else before.delete(i)
      }
      return { commands, used, changed }
    },
  }
}
