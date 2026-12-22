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
  const step = (ground = snow, controls = input) => {
    state.time += frame
    view.update(state, controls, ground, 'ski', frame)
    view.object.updateMatrixWorld(true)
  }
  for (let i = 0; i < 40; i++) step()
  return { view, gear, state, step }
}

function hipHeight({ view }: ReturnType<typeof setup>) {
  return view.object.worldToLocal(view.bones.hips.getWorldPosition(new Vector3())).y
}

function startAir(state: SkiState): NonNullable<SkiState['air']> {
  state.grounded = false
  return (state.air = {
    time: 0, spin: 0, spinRate: 0, flip: 0, flipRate: 0, cork: 0, corkTime: 0,
    grab: null, grabTime: 0, timeToLand: 0.6, predictedFrom: 0, popUp: 2,
  })
}

describe.each(['allMountain', 'snowboard'] as const)('rider transitions on %s', (model) => {
  it('compresses on a bump face and reaches into the trough without moving the gear off the surface', () => {
    const rider = setup(model)
    const rest = hipHeight(rider)
    const makeBump = (normalZ: number, height: number): SurfaceSample => ({
      height: snow.height + height, normal: { x: 0, y: Math.sqrt(1 - normalZ ** 2), z: normalZ },
      baseNormal: snow.normal, mogulHeight: height,
    })
    const face = makeBump(-0.24, 0.62)
    for (let i = 0; i < 18; i++) {
      rider.state.y = face.height
      rider.step(face)
    }
    expect(hipHeight(rider)).toBeLessThan(rest - 0.045)
    const trough = makeBump(0.27, 0.12)
    for (let i = 0; i < 24; i++) {
      rider.state.y = trough.height
      rider.step(trough)
    }
    expect(hipHeight(rider)).toBeGreaterThan(rest + 0.01)
    expect(rider.view.object.position.y).toBeCloseTo(trough.height, 6)
  })

  it('absorbs a hard stop more deeply than a light brake and settles to the same stance', () => {
    const light = setup(model), hard = setup(model)
    const brake = (frames: number) => {
      for (let i = 0; i < frames; i++) {
        for (const r of [light, hard]) {
          r.state.vz = r.state.speed = 14
          r.step(snow, { ...input, brake: r === light ? 0.3 : 1 })
        }
      }
    }
    brake(9)
    expect(hipHeight(hard)).toBeLessThan(hipHeight(light) - 0.005)
    expect(hard.view.object.position.y).toBeCloseTo(snow.height, 5)
    brake(75)
    expect(hipHeight(hard)).toBeCloseTo(hipHeight(light), 3)
  })

  it('absorbs a harder jump through the legs before returning to the same stance', () => {
    const soft = setup(model)
    const hard = setup(model)
    const riders = [soft, hard]
    riders.forEach(({ state }) => startAir(state))
    for (let i = 0; i <= 36; i++) {
      for (const { state, step } of riders) {
        state.air!.time = i * frame
        state.air!.timeToLand = Math.max(0, 0.6 - i * frame)
        step()
      }
    }
    riders.forEach(({ state, step }, i) => {
      state.air = null
      state.grounded = true
      state.trick = {
        seq: 1, kind: 'air', name: 'Straight air', points: 0, grade: 'clean', efh: i === 0 ? 0.025 : 1.65,
        airTime: 0.6, spinDeg: 0, flips: 0, grab: null, grabTime: 0, switchLanding: false, railMetres: 0,
      }
      step()
    })
    const difference = () => hipHeight(soft) - hipHeight(hard)
    expect(Math.abs(difference())).toBeLessThan(0.035)
    for (let i = 0; i < 6; i++) riders.forEach(({ step }) => step())
    expect(difference()).toBeGreaterThan(model === 'snowboard' ? 0.02 : 0.055)
    for (let i = 0; i < 33; i++) riders.forEach(({ step }) => step())
    expect(Math.abs(difference())).toBeLessThan(0.018)
  })

  it.each(['snow', 'rail'])('eases a mirrored air tweak in and straightens the gear before %s contact', (contact) => {
    const neutral = setup(model)
    const left = setup(model)
    const right = setup(model)
    const rigs = [neutral, left, right]
    const airs = rigs.map(({ state }) => startAir(state))
    const advance = (remaining: number, tweak: number) => {
      airs.forEach((air, i) => {
        air.time += frame
        air.timeToLand = contact === 'snow' ? remaining : 1
        if (contact === 'rail') {
          air.rail = { kind: 'on', from: rail, catches: true, dir: 0, full: false, rel: 0, spinOn: false, last: air.time + remaining }
        }
        air.tweak = (i === 0 ? 0 : i === 1 ? -1 : 1) * tweak
      })
      rigs.forEach(({ step }) => step())
    }
    const yawDelta = (rider: typeof neutral) => rider.gear.rotation.y - neutral.gear.rotation.y
    advance(0.8, 0)
    expect(yawDelta(right)).toBeCloseTo(0, 6)
    advance(0.78, 1)
    expect(yawDelta(right)).toBeGreaterThan(0)
    expect(yawDelta(right)).toBeLessThan(0.03)
    for (let i = 0; i < 26; i++) advance(0.76 - i * frame, 1)
    expect(yawDelta(right)).toBeGreaterThan(0.1)
    expect(yawDelta(left)).toBeCloseTo(-yawDelta(right), 5)
    expect(right.view.object.quaternion.angleTo(neutral.view.object.quaternion)).toBeLessThan(0.001)

    advance(0.15, 1)
    const startingYaw = yawDelta(right)
    for (let i = 8; i >= 0; i--) advance(i * frame, 1)
    expect(startingYaw).toBeGreaterThan(0.08)
    expect(yawDelta(right)).toBeCloseTo(0, 6)
    expect(right.gear.position.distanceTo(neutral.gear.position)).toBeLessThan(0.001)
    expect(right.gear.quaternion.angleTo(neutral.gear.quaternion)).toBeLessThan(0.001)

    for (const { state, step } of rigs) {
      state.air = null
      state.grounded = contact === 'snow'
      if (contact === 'rail') {
        state.rail = {
          rail, s: 0, vs: 8, balance: 0, balanceRate: 0, style: '5050',
          headingOffset: 0, entrySpeed: 8, metres: 0, ...newPressState(true),
        }
      }
      step()
    }
    expect(yawDelta(right)).toBeCloseTo(0, 6)
  })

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

  it('opens the arms after releasing a held spin while the spin still carries', () => {
    const held = setup(model)
    const released = setup(model)
    const rigs = [held, released]
    const airs = rigs.map(({ state }) => {
      const air = startAir(state)
      air.spinRate = 5
      air.leftPop = { approach: { x: 0, y: 0 }, closed: true, initialHalves: 2, holding: true }
      return air
    })
    const advance = (remaining: number) => rigs.forEach(({ step }, i) => {
      airs[i].time += frame
      airs[i].timeToLand = remaining
      step()
    })
    const handGap = ({ view }: typeof held) => new Vector3().setFromMatrixPosition(view.bones.hand_L.matrixWorld)
      .distanceTo(new Vector3().setFromMatrixPosition(view.bones.hand_R.matrixWorld))
    for (let i = 0; i < 20; i++) advance(0.9)
    const compact = handGap(released)
    airs[1].leftPop!.holding = false
    advance(0.89)
    expect(Math.abs(handGap(released) - compact)).toBeLessThan(0.02)
    for (let i = 0; i < 14; i++) advance(0.87 - i * frame)
    expect(handGap(released) - handGap(held)).toBeGreaterThan(0.045)
    expect(released.gear.position.y).toBeLessThan(held.gear.position.y)
    for (let i = 18; i >= 0; i--) advance(i * frame)
    const beforeContact = released.gear.position.y
    released.state.air = null
    released.state.grounded = true
    released.step()
    expect(Math.abs(released.gear.position.y - beforeContact)).toBeLessThan(0.02)
  })

  it('reaches into a rail correction before the torso moves and settles again', () => {
    const rider = setup(model)
    const { view, state, step } = rider
    state.rail = {
      rail, s: 0, vs: 8, balance: 0, balanceRate: 0, style: '5050', age: 0,
      headingOffset: 0, entrySpeed: 8, metres: 0, ...newPressState(true),
    }
    const advance = (rate: number, frames: number) => {
      state.rail!.balanceRate = rate
      for (let i = 0; i < frames; i++) step()
      return view.object.worldToLocal(view.bones.hand_L.getWorldPosition(new Vector3()))
    }
    const rest = advance(0, 45)
    const hips = hipHeight(rider)
    const left = advance(-2, 18)
    const right = advance(2, 18)
    expect(left.distanceTo(right)).toBeGreaterThan(0.09)
    expect(hipHeight(rider)).toBeCloseTo(hips, 3)
    expect(advance(0, 40).distanceTo(rest)).toBeLessThan(0.01)
  })

  it('follows the rail top through contact and releases the balance pose gradually', () => {
    const { view, state, step } = setup(model)
    const localHand = () => view.object.worldToLocal(view.bones.hand_L.getWorldPosition(new Vector3()))
    const incoming = view.object.quaternion.clone()
    state.rail = {
      rail, s: 0, vs: 8, balance: 0.8, balanceRate: 0, style: '5050', age: 0,
      headingOffset: 0, entrySpeed: 8, metres: 0, ...newPressState(true),
    }
    step()
    expect(view.object.quaternion.angleTo(incoming)).toBeLessThan(0.025)
    for (let i = 0; i < 40; i++) {
      state.rail.age = (i + 1) * frame
      const previous = view.object.quaternion.clone()
      step()
      expect(view.object.quaternion.angleTo(previous)).toBeLessThan(0.035)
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

describe('ski animation', () => {
  it('moves the pelvis toward the loaded outside ski on a shallower edge', () => {
    for (const sign of [-1, 1]) {
      const neutral = setup('allMountain')
      const loaded = setup('allMountain')
      for (const { state } of [neutral, loaded]) state.edgeAngle = sign * 0.42
      loaded.state.carveLoad = 2.5
      for (let i = 0; i < 40; i++) {
        neutral.step()
        loaded.step()
      }
      const hipX = ({ view }: typeof loaded) => view.object.worldToLocal(view.bones.hips.getWorldPosition(new Vector3())).x
      expect((hipX(loaded) - hipX(neutral)) * sign).toBeGreaterThan(0.012)
    }
  })

  it('keeps looking back over the same shoulder as the switch heading crosses zero', () => {
    const { view, state, step } = setup('allMountain')
    state.ridingSwitch = true
    state.vz = -state.speed
    state.heading = -0.02
    for (let i = 0; i < 40; i++) step(snow, { ...input, steer: 0.25 })
    const look = view.bones.head.rotation.y
    expect(look).toBeGreaterThan(0.9)
    state.heading = 0.02
    step(snow, { ...input, steer: 0.25 })
    expect(Math.abs(view.bones.head.rotation.y - look)).toBeLessThan(0.035)
    for (let i = 0; i < 10; i++) step(snow, { ...input, steer: -0.25 })
    expect(Math.abs(view.bones.head.rotation.y - look)).toBeLessThan(0.15)
  })

  it('draws the held ski independently and levels both skis before a held grab touches down', () => {
    const { view, state, step } = setup('allMountain')
    const air = startAir(state)
    air.grab = 'nose'
    const controls = { ...input, grab: true }
    const rest = view.skis[0].position.y
    for (let i = 0; i < 30; i++) {
      air.time += frame
      step(snow, controls)
    }
    expect(Math.abs(view.skis[0].rotation.x - view.skis[1].rotation.x)).toBeGreaterThan(0.15)
    for (let i = 16; i >= 0; i--) {
      air.time += frame
      air.timeToLand = i * frame
      step(snow, controls)
    }
    for (const ski of view.skis) {
      expect(ski.position.y).toBeCloseTo(rest, 4)
      expect(ski.rotation.x).toBeCloseTo(0, 4)
    }
  })
})
