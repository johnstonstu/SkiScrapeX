import { afterEach, expect, it, vi } from 'vitest'
import { createControls } from '../src/player/input'
import { createSkiState, createSteadySlope, FIXED_DT, stepSkier } from '../src/sim'

class ElementStub extends EventTarget {
  private elements = new Map<string, ElementStub>()
  classList = { add() {}, remove() {}, toggle() {} }
  style = { setProperty() {} }
  append() {}
  remove() {}
  querySelector(selector: string) {
    let element = this.elements.get(selector)
    if (!element) {
      element = new ElementStub()
      this.elements.set(selector, element)
    }
    return element
  }
  querySelectorAll() { return [] }
}

function testControls(id = 'Xbox Wireless Controller') {
  let now = 1000
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  const win = new EventTarget()
  const root = new ElementStub()
  const playEffect = vi.fn(async () => undefined)
  const pad = {
    id, index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
    vibrationActuator: { playEffect },
  }
  vi.stubGlobal('window', win)
  vi.stubGlobal('document', { createElement: () => new ElementStub() })
  vi.stubGlobal('navigator', { getGamepads: () => [pad.connected ? pad : null] })
  vi.stubGlobal('location', { search: '' })
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  vi.stubGlobal('localStorage', { getItem: () => null })
  vi.stubGlobal('HTMLInputElement', class {})
  vi.stubGlobal('HTMLButtonElement', class {})
  const controls = createControls(root as unknown as HTMLElement)
  const send = (target: EventTarget, type: string, props: object = {}) => {
    const event = Object.assign(new Event(type, { cancelable: true }), props)
    target.dispatchEvent(event)
    return event
  }
  const read = (elapsed = 16) => {
    now += elapsed
    controls.pollGamepad(false)
    return controls.read()
  }
  return { controls, pad, playEffect, win, canvas: root.querySelector('#view'), map: root.querySelector('#minimap'), send, read }
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('keeps pad precision on snow and resets a held diagonal across air and rail transitions', () => {
  const { controls, pad, read } = testControls()
  controls.setOptions({ airScheme: 'left', steering: 1, radialPad: false, padDeadZone: 0 })
  pad.axes = [0.2, 0, 0, 0]
  const edge = read()
  expect(edge.steer).toBeLessThan(0.17)
  expect(edge.popStick?.x).toBeCloseTo(0.2)
  expect(edge.railSteer).toBeCloseTo(0.2)
  controls.setWhere('rail')
  expect(read().steer).toBeCloseTo(0.2)
  controls.setWhere('snow')
  pad.axes = [0.8, -0.59, 0, 0]
  expect(read().tuck).toBe(true)
  pad.axes[1] = -0.51
  expect(read().tuck).toBe(true)
  controls.setWhere('air')
  expect(read().tuck).toBe(false)
  controls.setWhere('snow')
  expect(read().tuck).toBe(false)
})

it.each(['trick', 'bumper'] as const)('%s keeps a partial throw independent of steering gain', (airScheme) => {
  const { controls, pad, read } = testControls()
  controls.setOptions({ airScheme, steering: 0.5 })
  pad.axes = [0.6, 0, -0.65, 0]
  const slow = read()
  controls.setOptions({ steering: 1.5 })
  const fast = read()
  expect(fast.steer).toBeCloseTo(3 * slow.steer)
  expect(slow.railSteer).toBeCloseTo((0.6 - 0.12) / 0.88)
  expect(fast.railSteer).toBe(slow.railSteer)
  expect(slow.trick?.x).toBeCloseTo((-0.65 + 0.12) / 0.88)
  expect(fast.trick?.x).toBe(slow.trick?.x)
  pad.axes[2] = 0.65
  controls.setOptions({ trickSensitivity: 1.25 })
  const tuned = read()
  expect(tuned.steer).toBe(fast.steer)
  expect(tuned.trick?.x).toBeCloseTo((-slow.trick!.x) * 1.25)
})

it('layout E routes only the left stick to the throw and uses it for grab selection', () => {
  const { controls, pad, read } = testControls()
  controls.setOptions({ airScheme: 'left', steering: 1.5 })
  pad.buttons[0].pressed = true
  pad.axes = [0.56, 0, -1, 1]
  const pop = read()
  expect(pop.jump).toBe(true)
  expect(pop.popStick?.x).toBeCloseTo(0.5)
  expect(pop.steer).toBeCloseTo(0.75)
  expect(pop.trick).toBeUndefined()
  pad.axes = [0.56, 0, 1, -1]
  expect(read().popStick).toEqual(pop.popStick)
  controls.setWhere('air')
  pad.buttons[0].pressed = false
  pad.buttons[6] = { pressed: true, value: 1 }
  pad.axes = [0, -1, 0, 1]
  expect(read()).toMatchObject({ jump: false, grab: true, grabKind: 'nose' })
  pad.axes[1] = 1
  expect(read().grabKind).toBe('japan')
})

it('keeps the pad scheme through key and mouse events during a loaded throw, then switches on the snow', () => {
  const { controls, pad, win, send, read } = testControls()
  controls.setOptions({ airScheme: 'bumper' })
  expect(controls.airScheme).toBe('hold')
  pad.buttons[4].pressed = true
  pad.axes[2] = 0.9
  expect(read()).toMatchObject({ jump: true, steer: 0 })
  expect(controls.airScheme).toBe('bumper')
  send(win, 'keydown', { code: 'KeyD' })
  send(win, 'pointerdown', { pointerType: 'mouse' })
  expect(controls.airScheme).toBe('bumper')
  expect(read()).toMatchObject({ jump: true, steer: 0, trick: { x: expect.any(Number) } })
  controls.setWhere('air')
  pad.buttons[4].pressed = false
  expect(read()).toMatchObject({ jump: false, noPop: false })
  controls.setWhere('snow')
  pad.axes[2] = 0
  send(win, 'keydown', { code: 'KeyA' })
  expect(controls.airScheme).toBe('hold')
  const keys = read()
  expect(keys.trick).toBeUndefined()
  expect(keys.railSteer).toBe(-1)
})

it('tracks either hand, both hands, and release while buffering threshold noise', () => {
  const { controls, pad, read } = testControls('DualSense Wireless Controller')
  controls.setOptions({ airScheme: 'bumper' })
  pad.buttons[6].value = 0.32
  expect(read().grabKind).toBe('mute')
  pad.axes[1] = -0.59
  pad.buttons[6].value = 0.28
  expect(read().grabKind).toBe('nose')
  pad.axes[1] = -0.49
  expect(read().grabKind).toBe('nose')
  pad.buttons[7].value = 0.32
  expect(read().grabKind).toBe('truck')
  pad.buttons[6].value = 0.2
  pad.buttons[7].value = 0.26
  expect(read().grabKind).toBe('critical')
  pad.axes[1] = 0
  expect(read().grabKind).toBe('safety')
  pad.buttons[7].value = 0.2
  expect(read()).toMatchObject({ grab: false, grabKind: undefined })
})

it('re-arms only after the bumper and stick return to neutral on a retry or reconnect', () => {
  const { controls, pad, read } = testControls()
  controls.setOptions({ airScheme: 'bumper' })
  pad.buttons[4].pressed = true
  pad.axes[2] = -0.9
  expect(read().jump).toBe(true)
  controls.clear()
  expect(read()).toMatchObject({ jump: false, noPop: true, trick: { x: 0, y: 0 } })
  pad.buttons[4].pressed = false
  pad.axes[2] = 0
  expect(read()).toMatchObject({ jump: false, noPop: false })
  pad.buttons[4].pressed = true
  expect(read().jump).toBe(true)
  pad.connected = false
  expect(read()).toMatchObject({ jump: false, noPop: true })
  pad.connected = true
  pad.axes[2] = 0.9
  expect(read()).toMatchObject({ jump: false, trick: { x: 0, y: 0 } })
  pad.buttons[4].pressed = false
  pad.axes[2] = 0
  read()
  pad.buttons[4].pressed = true
  pad.axes[2] = 0.9
  expect(read()).toMatchObject({ jump: true, trick: { x: expect.any(Number) } })
})

it.each(['Xbox Wireless Controller', 'DualSense Wireless Controller'])('loads and releases a pop at 30, 60 and 120 Hz on a standard-mapped %s', (id) => {
  const { controls, pad, read } = testControls(id)
  controls.setOptions({ airScheme: 'bumper' })
  const slope = createSteadySlope(10, { width: 100, depth: 300 })
  for (const hz of [30, 60, 120]) {
    const skier = createSkiState({ x: 50, z: 50, heading: 0 })
    skier.y = slope.sampleTerrain(50, 50)!.height
    skier.vz = 8
    const steps = 120 / hz
    pad.buttons[4].pressed = pad.buttons[0].pressed = true
    for (let tick = 0; tick < 24; tick += steps) {
      const input = read(1000 / hz)
      if (tick === 0) expect(input.jump).toBe(true)
      for (let s = 0; s < steps; s++) stepSkier(skier, input, slope.sampleTerrain, FIXED_DT)
    }
    expect(skier.grounded).toBe(true)
    expect(skier.popCharge).toBeGreaterThan(0.4)
    pad.buttons[0].pressed = false
    expect(read(1000 / hz).jump).toBe(true)
    pad.buttons[4].pressed = false
    const release = read(1000 / hz + 58)
    expect(release).toMatchObject({ jump: false, noPop: false })
    for (let s = 0; s < 7 + steps; s++) stepSkier(skier, release, slope.sampleTerrain, FIXED_DT)
    expect(skier.grounded).toBe(false)
    expect(skier.air?.popUp).toBeGreaterThan(1.5)
    expect(skier.jumpHeld).toBe(false)
  }
})

it('scales rumble strength and can turn rumble off', () => {
  const { controls, pad, playEffect, read } = testControls()
  pad.axes[0] = 0.8
  read()
  controls.setOptions({ rumbleStrength: 0.5 })
  controls.rumble(0.4, 0.8, 30)
  expect(playEffect).toHaveBeenCalledWith('dual-rumble', { startDelay: 0, duration: 30, weakMagnitude: 0.2, strongMagnitude: 0.4 })
  controls.setOptions({ controllerRumble: false })
  controls.rumble(0.4, 0.8)
  expect(playEffect).toHaveBeenCalledTimes(1)
  controls.setOptions({ controllerRumble: true, rumbleStrength: 0 })
  controls.rumble(0.4, 0.8)
  expect(playEffect).toHaveBeenCalledTimes(1)
})

it('keeps optional mouse grabs on the play canvas and clears them on release and blur', () => {
  const { controls, canvas, map, win, send, read } = testControls()
  expect(send(canvas, 'contextmenu').defaultPrevented).toBe(false)
  send(canvas, 'mousedown', { button: 2 })
  expect(read().grab).toBe(false)
  controls.setOptions({ mouseGrabs: true, airScheme: 'hold' })
  send(map, 'mousedown', { button: 2 })
  expect(send(map, 'contextmenu').defaultPrevented).toBe(false)
  expect(read().grab).toBe(false)
  send(canvas, 'mousedown', { button: 2 })
  expect(send(canvas, 'contextmenu').defaultPrevented).toBe(true)
  expect(read().grabKind).toBe('safety')
  send(canvas, 'mousedown', { button: 0 })
  expect(read().grabKind).toBe('truck')
  send(win, 'mouseup', { buttons: 1 })
  expect(read().grabKind).toBe('mute')
  send(win, 'mouseup', { buttons: 0 })
  expect(read().grab).toBe(false)
  send(canvas, 'mousedown', { button: 0 })
  expect(read().grabKind).toBe('mute')
  send(win, 'blur')
  expect(read().grab).toBe(false)
})
