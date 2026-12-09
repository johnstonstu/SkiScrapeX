import { createHoldTap } from './holdTap'
import type { Action } from './input'

/** `prevGroup` and `nextGroup` (LB and RB) jump between the sections of a long list. */
export type MenuCommand = 'up' | 'down' | 'left' | 'right' | 'accept' | 'back' | 'prevGroup' | 'nextGroup'

/** D-pad up: tap to go back to the session marker, hold to drop one here. */
const MARKER_BUTTON = 12

const shortcuts: Record<number, Action> = { 9: 'pause', 8: 'runs', 4: 'camera', 1: 'skip', 13: 'map', 14: 'prevTrack', 15: 'nextTrack', 11: 'player' }

type VibrationActuator = { playEffect(type: 'dual-rumble', params: {
  startDelay: number
  duration: number
  weakMagnitude: number
  strongMagnitude: number
}): Promise<unknown> }

export function createGamepadInput() {
  const before = new Set<number>()
  const menuButtons = new Set<number>()
  let direction: MenuCommand | null = null
  let repeatAt = 0
  let axisBlocked = false
  let index: number | undefined
  let active: Gamepad | null = null
  /**
   * Triggers are the hands (Stu, 2026-11-29): RT grabs with the right hand, LT with the left
   * (`left` is LT's travel 0..1). RB slows down and stops; LT no longer brakes, so a grab held
   * into a landing does not slow the rider.
   */
  const state = { x: 0, y: 0, jump: false, tuck: false, left: 0, right: false, brake: 0, rx: 0, ry: 0, skip: false }
  const marker = createHoldTap()
  return {
    state,
    /** The active pad's id string (its make and model), or '' with none. */
    get id() {
      return active?.id ?? ''
    },
    /** 0..1 while the marker button is held toward a drop. */
    markerProgress(now: number) {
      return marker.progress(now)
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
    poll(now: number, inMenu: boolean, actions: Set<Action>) {
      const commands: MenuCommand[] = []
      Object.assign(state, { x: 0, y: 0, jump: false, tuck: false, left: 0, right: false, brake: 0, rx: 0, ry: 0, skip: false })
      const pads = Array.from(navigator.getGamepads?.() ?? [])
      const current = index === undefined ? null : pads[index]
      const pad = current?.connected ? current : pads.find((p) => p?.connected && p.axes.length >= 2 && p.buttons.length >= 10)
      if (!pad || index !== pad.index) {
        before.clear()
        menuButtons.clear()
        direction = null
        axisBlocked = false
        index = pad?.index
        marker.cancel()
      }
      active = pad ?? null
      if (!pad) return { commands, used: false }
      const down = (i: number) => Boolean(pad.buttons[i]?.pressed)
      const pressed = (i: number) => down(i) && !before.has(i)
      const axis = (i: number) => {
        const v = pad.axes[i] ?? 0
        return Math.sign(v) * Math.max(0, (Math.abs(v) - 0.12) / 0.88)
      }
      const x = axis(0), y = axis(1)
      // Right stick: free in normal play; two-stick skis use it as the right ski. Standard mapping only.
      const rx = pad.mapping === 'standard' || pad.axes.length === 4 ? axis(2) : 0
      const ry = pad.mapping === 'standard' || pad.axes.length === 4 ? axis(3) : 0
      const engaged = Math.max(Math.abs(x), Math.abs(y)) > 0.5
      if (!x && !y) axisBlocked = false
      if (inMenu) {
        axisBlocked ||= engaged
        const nav = down(12) ? 'up' : down(13) ? 'down' : down(14) ? 'left' : down(15) ? 'right'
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
        marker.cancel()
      } else {
        direction = null
        const available = (i: number) => down(i) && !menuButtons.has(i)
        state.x = axisBlocked ? 0 : x
        state.y = axisBlocked ? 0 : y
        state.rx = rx
        state.ry = ry
        state.jump = available(0)
        // X / Square: tuck, for two-stick skis (the sticks are busy).
        state.tuck = available(2)
        const trigger = (i: number) => (menuButtons.has(i) ? 0 : (pad.buttons[i]?.value ?? 0) || (down(i) ? 1 : 0))
        state.left = trigger(6)
        state.right = trigger(7) > 0.3
        state.brake = available(5) ? 1 : 0
        // B held: Skip in a lift lane (world/skipLanes.ts). Its press is also the 'skip' action.
        state.skip = available(1)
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
        if (down(i)) {
          used = true
          before.add(i)
          if (inMenu) menuButtons.add(i)
        } else {
          before.delete(i)
          menuButtons.delete(i)
        }
      }
      return { commands, used }
    },
  }
}
