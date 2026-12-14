import { afterEach, expect, it, vi } from 'vitest'
import { createGamepadInput, DEFAULT_GAMEPAD_OPTIONS, type GamepadOptions } from '../src/player/gamepad'
import type { Action } from '../src/player/input'

function connectPad() {
  const pad = { index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }
  vi.stubGlobal('navigator', { getGamepads: () => [pad] })
  const input = createGamepadInput()
  const actions = new Set<Action>()
  return { pad, input, actions, poll: (ms: number, menu: boolean, options?: Partial<GamepadOptions>) => input.poll(ms, menu, actions, { ...DEFAULT_GAMEPAD_OPTIONS, ...options }).commands }
}

afterEach(() => vi.unstubAllGlobals())

it('routes the D-pad to menu navigation without triggering skiing shortcuts', () => {
  const { pad, actions, poll } = connectPad()
  pad.buttons[9].pressed = true
  poll(0, false)
  expect(actions).toEqual(new Set(['pause']))
  actions.clear()
  pad.buttons[9].pressed = false
  pad.buttons[13].pressed = true
  expect(poll(16, true)).toEqual(['down'])
  expect(poll(200, true)).toEqual([])
  expect(poll(350, true)).toEqual(['down'])
  expect(actions.size).toBe(0)
  pad.buttons[13].pressed = false
  poll(400, false)
  pad.buttons[13].pressed = true
  poll(416, false)
  expect(actions).toEqual(new Set(['map']))
})

it('waits for release before a menu accept turns into a jump', () => {
  const { pad, input, poll } = connectPad()
  pad.buttons[0].pressed = true
  expect(poll(0, true)).toEqual(['accept'])
  poll(16, false)
  expect(input.state.jump).toBe(false)
  pad.buttons[0].pressed = false
  poll(32, false)
  pad.buttons[0].pressed = true
  poll(48, false)
  expect(input.state.jump).toBe(true)
})

it('reads the triggers as the hands and RB as the brake; Y and X no longer grab', () => {
  const { pad, input, poll } = connectPad()
  pad.buttons[3].pressed = true
  pad.buttons[2].pressed = true
  poll(0, false)
  expect(input.state.left).toBe(0)
  expect(input.state.right).toBe(false)
  pad.buttons[6] = { pressed: true, value: 0.8 }
  pad.buttons[7] = { pressed: true, value: 1 }
  poll(16, false)
  expect(input.state.left).toBeCloseTo(0.8)
  expect(input.state.right).toBe(true)
  expect(input.state.brake).toBe(0)
  pad.buttons[5] = { pressed: true, value: 1 }
  poll(32, false)
  expect(input.state.brake).toBe(1)
})

it('blocks both pop bindings and both sticks coming out of the menu, while exposing raw positions', () => {
  const { pad, input, actions, poll } = connectPad()
  const bumper = { airScheme: 'bumper' } as const
  pad.buttons[4].pressed = true
  pad.axes = [0.84, 0, 0.9, -0.7]
  pad.buttons[6].value = 0.7
  expect(poll(0, true, bumper)).toEqual(['right', 'prevGroup'])
  expect(input.rawAxes).toEqual(pad.axes)
  pad.buttons[0].pressed = true
  expect(poll(16, true, bumper)).toEqual(['accept'])
  poll(32, false, bumper)
  expect(input.state).toMatchObject({ jump: false, x: 0, rx: 0, ry: 0, leftGrab: false })
  expect(actions.size).toBe(0)
  pad.buttons[0].pressed = pad.buttons[4].pressed = false
  pad.buttons[6].value = 0
  pad.axes = [0, 0, 0, 0]
  poll(48, false, bumper)
  pad.buttons[4].pressed = true
  pad.axes[2] = 0.9
  pad.buttons[6].value = 0.7
  poll(64, false, bumper)
  expect(input.state).toMatchObject({ jump: true, leftGrab: true })
  expect(input.state.rx).toBeGreaterThan(0.8)
  expect(actions.size).toBe(0)
})

it('radial mode preserves diagonals and applies separate centers to each stick', () => {
  const { pad, input, poll } = connectPad()
  const radial = { radialPad: true, padDeadZone: 0.25, trickDeadZone: 0.1 }
  pad.axes = [0.16, -0.16, 0.16, -0.16]
  poll(0, false, radial)
  expect(input.state).toMatchObject({ x: 0, y: 0 })
  expect(input.state.rx).toBeGreaterThan(0.08)
  expect(input.state.ry).toBeCloseTo(-input.state.rx)
  pad.axes = [1, 1, 1, -1]
  poll(16, false, radial)
  expect(Math.hypot(input.state.x, input.state.y)).toBeCloseTo(1)
  expect(input.state.rx).toBeCloseTo(-input.state.ry)
  pad.axes = [-0.23, 0.09, 0, 1]
  poll(32, false, radial)
  expect(input.state).toMatchObject({ x: 0, y: 0, ry: 1 })
})

it('leaves R3 unassigned and keeps song skipping on the D-pad', () => {
  const { pad, actions, poll } = connectPad()
  poll(0, false, { airScheme: 'left' })
  pad.buttons[11].pressed = true
  poll(16, false, { airScheme: 'left' })
  expect(actions.size).toBe(0)
  pad.buttons[11].pressed = false
  pad.buttons[15].pressed = true
  poll(32, false, { airScheme: 'left' })
  expect(actions).toEqual(new Set(['nextTrack']))
})

it('keeps the baseline bindings on Steer + body and preserves the other D shortcuts', () => {
  const { pad, input, actions, poll } = connectPad()
  pad.buttons[4].pressed = true
  poll(0, false, { airScheme: 'bumper', twoStick: true })
  expect(input.state.jump).toBe(false)
  expect(actions).toEqual(new Set(['camera']))
  actions.clear()
  pad.buttons[4].pressed = false
  pad.buttons[1].pressed = pad.buttons[3].pressed = pad.buttons[11].pressed = pad.buttons[12].pressed = true
  poll(16, false, { airScheme: 'bumper' })
  expect(input.state.skip).toBe(true)
  expect(actions).toEqual(new Set(['skip', 'camera']))
  actions.clear()
  pad.buttons[12].pressed = false
  poll(64, false, { airScheme: 'bumper' })
  expect(actions).toEqual(new Set(['markerBack']))
})
