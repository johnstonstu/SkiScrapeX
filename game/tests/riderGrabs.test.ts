import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { createSkiState } from '../src/sim'
import { createSkierView, grabSpecsFor } from '../src/render/rider/skierView'
import { LAB_POSES, stepLabPose } from '../src/tools/riderPoses'
import { DEFAULT_OUTFIT } from '../src/ui/riderPanel'

const GRABS = ['mute', 'japan', 'truck', 'nose', 'tail', 'safety', 'critical'] as const

/** Distance (metres) from each grabbing wrist to its grab point, held in the air. */
export function grabGaps(model: 'allMountain' | 'snowboard', grab: string): number[] {
  const view = createSkierView()
  view.setColours({ ...DEFAULT_OUTFIT, model, skiGraphic: 'solid' })
  const state = createSkiState({ x: 0, y: 0, z: 0, heading: 0 })
  const base = LAB_POSES.find((p) => p.label === 'Mute grab')!
  const pose = {
    ...base,
    setup: (s: typeof state, t: number) => {
      const input = base.setup(s, t)
      s.air!.grab = grab as never
      return input
    },
  }
  for (let i = 0; i < 120; i++) stepLabPose(pose, state, view, i / 60, 1 / 60)
  view.object.updateMatrixWorld(true)
  const board = view.object.getObjectByName('snowboard')!
  return grabSpecsFor(grab, model === 'snowboard').map((spec) => {
    const at = model === 'snowboard'
      ? new THREE.Vector3(spec.across, 0.035, spec.along).applyMatrix4(board.matrixWorld)
      : new THREE.Vector3(spec.across, 0.06, spec.along).applyMatrix4(view.skis[spec.ski].matrixWorld)
    const hand = view.object.getObjectByName(spec.hand === 0 ? 'hand_L' : 'hand_R')!
    return hand.getWorldPosition(new THREE.Vector3()).distanceTo(at)
  })
}

describe('grabs', () => {
  for (const model of ['allMountain', 'snowboard'] as const) {
    for (const grab of GRABS) {
      it(`${model} ${grab}: the hand takes hold of the gear`, () => {
        const gaps = grabGaps(model, grab)
        // The wrist sits about a mitt from what it holds (a board edge is a little further round the knees).
        for (const gap of gaps) expect(gap).toBeLessThan(model === 'snowboard' ? 0.13 : 0.08)
      })
    }
  }
})

describe('a change of grabs', () => {
  for (const model of ['allMountain', 'snowboard'] as const) {
    it(`${model}: the hand lets go of a mute and reaches for a japan, never jumping between them`, () => {
      const view = createSkierView()
      view.setColours({ ...DEFAULT_OUTFIT, model, skiGraphic: 'solid' })
      const state = createSkiState({ x: 0, y: 0, z: 0, heading: 0 })
      const base = LAB_POSES.find((p) => p.label === 'Mute grab')!
      let kind: 'mute' | 'japan' = 'mute'
      const pose = {
        ...base,
        setup: (s: typeof state, t: number) => {
          const input = base.setup(s, t)
          s.air!.grab = kind
          return { ...input, grabKind: kind }
        },
      }
      const hands = ['hand_L', 'hand_R'].map((name) => view.object.getObjectByName(name)!)
      const at = () => {
        view.object.updateMatrixWorld(true)
        return hands.map((h) => h.getWorldPosition(new THREE.Vector3()))
      }
      for (let i = 0; i < 90; i++) stepLabPose(pose, state, view, i / 60, 1 / 60)
      kind = 'japan'
      let last = at()
      let biggest = 0
      for (let i = 90; i < 150; i++) {
        stepLabPose(pose, state, view, i / 60, 1 / 60)
        const now = at()
        biggest = Math.max(biggest, ...now.map((p, k) => p.distanceTo(last[k])))
        last = now
      }
      // No more than about 3.6 m/s at 60 frames a second (it used to jump 20 cm in a frame), and the japan is held by the end.
      expect(biggest).toBeLessThan(0.06)
      view.object.updateMatrixWorld(true)
      const board = view.object.getObjectByName('snowboard')!
      for (const spec of grabSpecsFor('japan', model === 'snowboard')) {
        const point = model === 'snowboard'
          ? new THREE.Vector3(spec.across, 0.035, spec.along).applyMatrix4(board.matrixWorld)
          : new THREE.Vector3(spec.across, 0.06, spec.along).applyMatrix4(view.skis[spec.ski].matrixWorld)
        expect(hands[spec.hand].getWorldPosition(new THREE.Vector3()).distanceTo(point)).toBeLessThan(model === 'snowboard' ? 0.13 : 0.08)
      }
    })
  }
})
