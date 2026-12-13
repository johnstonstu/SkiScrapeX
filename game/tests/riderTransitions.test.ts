import { describe, expect, it } from 'vitest'
import { Vector3 } from 'three'
import { createSkierView } from '../src/render/rider/skierView'
import { createSkiState, newPressState, type Rail, type SkiState, type SurfaceSample } from '../src/sim'
import { DEFAULT_OUTFIT } from '../src/ui/riderPanel'

const frame = 1 / 60
const snow: SurfaceSample = { height: 0.5, normal: { x: 0, y: 1, z: 0 } }
const input = { steer: 0, brake: 0, tuck: false }
const rail: Rail = {
  id: 'sloping-rail', kind: 'rail', width: 0.08,
  points: [{ x: 0, y: 0.5, z: 0 }, { x: 0, y: -0.5, z: 4 }],
}

function setup(model: 'allMountain' | 'snowboard') {
  const view = createSkierView()
  view.setColours({ ...DEFAULT_OUTFIT, model, skiGraphic: 'solid' })
  const gear = model === 'snowboard' ? view.object.getObjectByName('snowboard')! : view.skis[0]
  const state = createSkiState({ y: snow.height })
  state.vz = state.speed = 8
  const step = () => {
    state.time += frame
    view.update(state, input, snow, 'ski', frame)
    view.object.updateMatrixWorld(true)
  }
  for (let i = 0; i < 40; i++) step()
  return { view, gear, state, step }
}

function startAir(state: SkiState): NonNullable<SkiState['air']> {
  state.grounded = false
  return (state.air = {
    time: 0, spin: 0, spinRate: 0, flip: 0, flipRate: 0, cork: 0, corkTime: 0,
    grab: null, grabTime: 0, timeToLand: 0.6, predictedFrom: 0, popUp: 2,
  })
}

describe.each(['allMountain', 'snowboard'] as const)('rider transitions on %s', (model) => {
  it('raises the equipment over several frames and reaches down to land', () => {
    const { gear, state, step } = setup(model)
    const restHeight = gear.position.y
    const air = startAir(state)
    step()
    expect(gear.position.y - restHeight).toBeLessThan(0.04)
    let highest = restHeight
    for (let i = 1; i <= 36; i++) {
      const before = gear.position.y
      air.time = i * frame
      air.timeToLand = 0.6 - air.time
      step()
      highest = Math.max(highest, gear.position.y)
      expect(Math.abs(gear.position.y - before)).toBeLessThan(0.05)
    }
    expect(highest - restHeight).toBeGreaterThan(0.12)
    const beforeContact = gear.position.y
    state.air = null
    state.grounded = true
    step()
    expect(Math.abs(gear.position.y - beforeContact)).toBeLessThan(0.03)
    for (let i = 0; i < 20; i++) step()
    expect(gear.position.y).toBeCloseTo(restHeight, 3)
  })

  it('follows the rail top through contact and releases the balance pose gradually', () => {
    const { view, state, step } = setup(model)
    const localHand = () => view.object.worldToLocal(view.bones.hand_L.getWorldPosition(new Vector3()))
    const incoming = view.object.quaternion.clone()
    state.rail = {
      rail, s: 0, vs: 8, balance: 0.8, balanceRate: 0, style: '5050',
      headingOffset: 0, entrySpeed: 8, metres: 0, ...newPressState(true),
    }
    step()
    expect(view.object.quaternion.angleTo(incoming)).toBeLessThan(0.09)
    for (let i = 0; i < 40; i++) {
      step()
      expect(view.object.position.y).toBeCloseTo(state.y, 5)
    }
    const forward = new Vector3(0, 0, 1).applyQuaternion(view.object.quaternion)
    expect(forward.angleTo(new Vector3(0, -1, 4))).toBeLessThan(0.01)
    const beforeRelease = localHand()
    const air = startAir(state)
    state.rail = null
    air.popUp = 0
    air.rail = { kind: 'off', from: rail, catches: false, dir: 0, full: false, rel: 0, spinOn: false, last: 0 }
    step()
    expect(localHand().distanceTo(beforeRelease)).toBeLessThan(0.06)
  })
})
