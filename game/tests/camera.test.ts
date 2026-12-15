import { describe, expect, it, vi } from 'vitest'
import { Object3D, PerspectiveCamera } from 'three'
import { FIXED_DT, createSkiState, createSteadySlope, stepSkier, type SampleTerrain } from '../src/sim'
import { createCameraRig, followHeading, type CameraStyle } from '../src/player/camera'
import { createFollowCamera } from '../src/player/followCamera'
import { firstPersonFov } from '../src/player/firstPersonView'

const slope = createSteadySlope(15, { width: 2000, depth: 4000 })

/** Linked turns down a 15° slope; returns the peak-to-peak swing of the camera and of the travel direction. */
function linkedTurns(style: CameraStyle) {
  const s = createSkiState({ x: 1000, z: 200, heading: 0 })
  s.y = slope.sampleTerrain(1000, 200)!.height
  let camera = 0
  let lo = Infinity, hi = -Infinity, tlo = Infinity, thi = -Infinity
  for (let t = 0; t < 16; t += FIXED_DT) {
    // Straight to build speed, then turns to 45° each side of the fall line.
    const want = t < 3 ? 0 : Math.sin((t - 3) * 2) > 0 ? 0.8 : -0.8
    const steer = Math.max(-1, Math.min(1, (want - s.heading) * 3))
    stepSkier(s, { steer, brake: s.speed > 14 ? 0.6 : 0, tuck: false }, slope.sampleTerrain, FIXED_DT)
    camera = followHeading(style, s, slope.sampleTerrain, camera, FIXED_DT)
    if (t > 6) {
      const travel = Math.atan2(-s.vx, s.vz)
      lo = Math.min(lo, camera); hi = Math.max(hi, camera)
      tlo = Math.min(tlo, travel); thi = Math.max(thi, travel)
    }
  }
  return { camera: hi - lo, travel: thi - tlo }
}

describe('follow camera', () => {
  it('the steady style holds the view down the hill through linked turns', () => {
    const steady = linkedTurns('steady')
    const tight = linkedTurns('tight')
    console.log(`swing (deg): travel ${(steady.travel * 57.3).toFixed(0)}, steady camera ${(steady.camera * 57.3).toFixed(0)}, tight camera ${(tight.camera * 57.3).toFixed(0)}`)
    expect(steady.travel).toBeGreaterThan(0.5)
    expect(steady.camera).toBeLessThan(tight.camera * 0.5)
  })

  it('reveals a nearby off-centre rail without a look pull in reduced motion', () => {
    const terrain = createSteadySlope(0).sampleTerrain
    const s = createSkiState({ x: 80, z: 80, heading: 0 })
    s.speed = s.vz = 10
    const aim = { x: s.x + 5, z: s.z + 10, distance: 10, jump: false, strength: 0.2 }
    const frame = createFollowCamera().step(s, terrain, 1 / 60, { style: 'steady', snap: true, aim })
    const still = createFollowCamera().step(s, terrain, 1 / 60, { style: 'steady', snap: true, aim, motion: false })
    expect(frame.lookX - s.x).toBeGreaterThan(1.3)
    expect(frame.lookZ - still.lookZ).toBeGreaterThan(1)
    expect(still.lookX).toBeCloseTo(s.x)
  })

  it('pulls in ahead of a terrain bank between the camera and the rider in a park lane', () => {
    const terrain: SampleTerrain = (_x, z) => ({ height: z > -5 && z < -4 ? 5 : 0, normal: { x: 0, y: 1, z: 0 } })
    const s = createSkiState({ x: 0, z: 0, heading: 0 })
    const aim = { x: 0, z: 15, distance: 15, jump: false }
    const cam = createFollowCamera()
    const obstructed = cam.step(s, terrain, 1 / 60, { style: 'steady', snap: true, aim })
    const near = obstructed.z
    expect(near).toBeGreaterThanOrEqual(-4)
    expect(obstructed.y - terrain(0, near)!.height).toBeGreaterThan(1.4)
    const clear = cam.step(s, () => terrain(0, 0), 1 / 60, { style: 'steady', aim })
    expect(clear.z).toBeLessThan(near)
    expect(clear.z).toBeGreaterThan(near - 1)
  })

  it('removes speed zoom and chatter in both riding cameras when reduced motion is enabled', () => {
    const preference = { matches: false }
    vi.stubGlobal('window', { matchMedia: () => preference })
    const viewport = Object.assign(new EventTarget(), { style: {}, getRootNode: () => new EventTarget() })
    const camera = new PerspectiveCamera(58, 16 / 9)
    const rig = createCameraRig(camera, viewport as unknown as HTMLElement)
    const eye = new Object3D()
    const s = createSkiState({ x: 1000, z: 200, heading: 0 })
    s.speed = s.vz = 26
    s.chatter = 1
    const random = vi.spyOn(Math, 'random')
    try {
      for (const mode of ['follow', 'first'] as const) {
        preference.matches = false
        rig.setMode(mode, s)
        const base = mode === 'follow' ? 58 : firstPersonFov(camera.aspect)
        rig.update(s, slope.sampleTerrain, 1 / 60, undefined, eye)
        expect(camera.fov).toBeGreaterThan(base)
        expect(random).toHaveBeenCalled()

        preference.matches = true
        random.mockClear()
        rig.update(s, slope.sampleTerrain, 1 / 60, undefined, eye)
        expect(camera.fov).toBeCloseTo(base)
        expect(random).not.toHaveBeenCalled()
      }
    } finally {
      random.mockRestore()
      rig.dispose()
      vi.unstubAllGlobals()
    }
  })
})

describe('steering from a traverse', () => {
  it('turns back through the fall line when the stick goes the other way', () => {
    const s = createSkiState({ x: 1000, z: 200, heading: 0 })
    s.y = slope.sampleTerrain(1000, 200)!.height
    // Build speed, then hold right until the skis sit in a full traverse.
    for (let t = 0; t < 2; t += FIXED_DT) stepSkier(s, { steer: 0, brake: 0, tuck: false }, slope.sampleTerrain, FIXED_DT)
    for (let t = 0; t < 2.5; t += FIXED_DT) stepSkier(s, { steer: 1, brake: 0, tuck: false }, slope.sampleTerrain, FIXED_DT)
    expect(s.heading).toBeGreaterThan(1.5)
    // Now hold left: the skis must come back across the fall line, not stay put.
    for (let t = 0; t < 1.5; t += FIXED_DT) stepSkier(s, { steer: -1, brake: 0, tuck: false }, slope.sampleTerrain, FIXED_DT)
    expect(s.heading).toBeLessThan(0)
  })
})
