import { afterEach, expect, it, vi } from 'vitest'
import { createGamepadInput } from '../src/player/gamepad'
import { createHoldTap, MARKER_HOLD_MS } from '../src/player/holdTap'
import type { Action } from '../src/player/input'
import { createMarker, dropRefusal, MARKER_RETURN_SPEED_MAX, markerSpawn, type MarkerRider } from '../src/app/sessionMarker'
import { createSkier } from '../src/sim/skier'
import type { Slope } from '../src/sim/slopes'

afterEach(() => vi.unstubAllGlobals())

const rider = (over: Partial<MarkerRider> = {}): MarkerRider => ({
  x: 10, y: 100, z: 20, vx: 0, vz: 0, heading: 0.3, speed: 0, ridingSwitch: false, grounded: true, crashed: 0, rail: null, ...over,
})

it('a short press is a tap, a long one a hold that fires once while still down', () => {
  const button = createHoldTap()
  expect(button.update(true, 0)).toBe(null)
  expect(button.update(false, 120)).toBe('tap')
  expect(button.update(true, 200)).toBe(null)
  expect(button.progress(200 + MARKER_HOLD_MS / 2)).toBeCloseTo(0.5)
  expect(button.update(true, 200 + MARKER_HOLD_MS)).toBe('hold')
  expect(button.update(true, 900 + MARKER_HOLD_MS)).toBe(null)
  expect(button.progress(900 + MARKER_HOLD_MS)).toBe(0)
  expect(button.update(false, 1000 + MARKER_HOLD_MS)).toBe(null)
  button.update(true, 3000)
  button.cancel()
  expect(button.update(false, 3050)).toBe(null)
})

it('D-pad up drops and returns to the marker on the snow but stays menu navigation in menus', () => {
  const pad = { index: 0, connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }
  vi.stubGlobal('navigator', { getGamepads: () => [pad] })
  const input = createGamepadInput()
  const actions = new Set<Action>()
  const poll = (ms: number, menu: boolean) => input.poll(ms, menu, actions).commands
  pad.buttons[12].pressed = true
  poll(0, false)
  poll(100, false)
  pad.buttons[12].pressed = false
  poll(150, false)
  expect(actions).toEqual(new Set(['markerBack']))
  actions.clear()
  pad.buttons[12].pressed = true
  poll(200, false)
  poll(200 + MARKER_HOLD_MS, false)
  expect(actions).toEqual(new Set(['markerSet']))
  pad.buttons[12].pressed = false
  poll(1000, false)
  expect(actions).toEqual(new Set(['markerSet']))
  actions.clear()
  pad.buttons[12].pressed = true
  expect(poll(1100, true)).toEqual(['up'])
  pad.buttons[12].pressed = false
  poll(1150, false)
  expect(actions.size).toBe(0)
})

it('only drops a marker standing or riding on the snow in free ski', () => {
  const free = { free: true, onLift: false }
  expect(dropRefusal(rider(), free)).toBe(null)
  expect(dropRefusal(rider(), { free: false, onLift: false })).toMatch(/free ski/)
  expect(dropRefusal(rider(), { free: true, onLift: true })).toMatch(/lift/)
  expect(dropRefusal(rider({ grounded: false }), free)).toMatch(/Land/)
  expect(dropRefusal(rider({ crashed: 1.2 }), free)).toMatch(/up/)
  expect(dropRefusal(rider({ rail: {} }), free)).toMatch(/rail/)
})

it('returns facing the way the rider was going, with their speed up to a cap', () => {
  // Going east (+X) at 8 m/s: heading -90 degrees (x = -sin h).
  const east = markerSpawn(rider({ vx: 8, speed: 8, heading: -1.2 }))
  expect(east.heading).toBeCloseTo(-Math.PI / 2)
  expect(east.speed).toBe(8)
  expect(markerSpawn(rider({ vz: 30, speed: 30 })).speed).toBe(MARKER_RETURN_SPEED_MAX)
  // Standing: the skis' direction, turned round when riding switch, and no rolling start.
  const still = markerSpawn(rider({ heading: 0.4, ridingSwitch: true }))
  expect(still.heading).toBeCloseTo(0.4 + Math.PI)
  expect(still.speed).toBeUndefined()
  const marker = createMarker(rider(), 'stage', "Grandfather's Trail")
  expect(marker).toMatchObject({ stage: 'stage', y: 100, place: "Grandfather's Trail", at: { x: 10, z: 20 } })
})

it('a marker spawn puts the skier back on the snow at that spot, rolling the right way', () => {
  const slope = {
    spawn: markerSpawn(rider({ x: 5, z: 5, vx: 6, speed: 6 })),
    sampleTerrain: (x: number, z: number) => ({ height: -0.3 * z, normal: { x: 0, y: 0.958, z: 0.287 } }),
  } as unknown as Slope
  const skier = createSkier(slope)
  expect(skier.x).toBe(5)
  expect(skier.y).toBeCloseTo(-1.5)
  expect(skier.vx).toBeGreaterThan(5)
  expect(Math.abs(skier.vz)).toBeLessThan(0.5)
})
