import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { createSkiState } from '../src/sim'
import { createSkierView } from '../src/render/rider/skierView'
import { DEFAULT_OUTFIT } from '../src/ui/riderPanel'
import { LAB_POSES, stepLabPose } from '../src/tools/riderPoses'
import { readRiderAsset } from './riderGlb'

/**
 * The gloves in rider.glb carry four hand shapes (relax_L, relax_R, open_L,
 * open_R) over the fist they are modelled in. On skis both hands hold the pole
 * grips; on a board they hang half open, a hand holding a grab closes on the
 * edge, and the free hands open out on a rail.
 */
const asset = readRiderAsset()
const SETTLE_FRAMES = 90

type Hand = { relax: number; open: number }

function handsIn(label: string, model: 'allMountain' | 'snowboard', gloves: 'mitt' | 'glove' | 'pipe' = 'glove'): { left: Hand; right: Hand } {
  const pose = LAB_POSES.find((p) => p.label === label)!
  const view = createSkierView({ asset })
  view.setColours({ ...DEFAULT_OUTFIT, model, gloves, skiGraphic: 'solid' })
  const state = createSkiState({ x: 0, y: 0, z: 0, heading: 0 })
  let time = 0
  for (let i = 0; i < SETTLE_FRAMES; i++) stepLabPose(pose, state, view, (time += 1 / 60), 1 / 60)
  let glove: THREE.SkinnedMesh | undefined
  view.object.traverse((o) => {
    if (o.name === `gloves_${gloves}` && (o as THREE.SkinnedMesh).isSkinnedMesh) glove = o as THREE.SkinnedMesh
  })
  expect(glove, `gloves_${gloves}`).toBeDefined()
  const keys = glove!.morphTargetDictionary!
  const w = glove!.morphTargetInfluences!
  return {
    left: { relax: w[keys.relax_L], open: w[keys.open_L] },
    right: { relax: w[keys.relax_R], open: w[keys.open_R] },
  }
}

describe('rider hands', () => {
  it('moves only its own hand in each shape', () => {
    for (const style of ['mitt', 'glove', 'pipe']) {
      const [source] = asset.garments.get(`gloves_${style}`)!
      expect(source.morphNames, style).toEqual(expect.arrayContaining(['relax_L', 'relax_R', 'open_L', 'open_R']))
      const position = source.geometry.getAttribute('position')
      source.morphNames!.forEach((name, i) => {
        const delta = source.geometry.morphAttributes.position![i]
        const side = name.endsWith('_L') ? 1 : -1
        let own = 0
        let other = 0
        for (let v = 0; v < delta.count; v++) {
          const moved = Math.hypot(delta.getX(v), delta.getY(v), delta.getZ(v))
          if (Math.sign(position.getX(v)) === side) own = Math.max(own, moved)
          else other = Math.max(other, moved)
        }
        // Fingers travel centimetres; the other hand stays put.
        expect(own, `${style} ${name}`).toBeGreaterThan(0.02)
        expect(other, `${style} ${name}`).toBeLessThan(1e-4)
      })
    }
  })

  it('keeps both fists on the pole grips on skis', () => {
    for (const label of ['Standing', 'Carve left', 'Mute grab', 'Rail slide']) {
      const { left, right } = handsIn(label, 'allMountain')
      for (const hand of [left, right]) expect(hand.relax + hand.open, label).toBeLessThan(0.01)
    }
  })

  it('hangs the hands half open on a board, standing and carving', () => {
    for (const label of ['Standing', 'Carve left']) {
      const { left, right } = handsIn(label, 'snowboard', 'mitt')
      for (const hand of [left, right]) {
        expect(hand.relax, label).toBeGreaterThan(0.9)
        expect(hand.open, label).toBeLessThan(0.1)
      }
    }
  })

  it('opens the hands out on a rail and closes the grabbing one on the board', () => {
    const rail = handsIn('Rail slide', 'snowboard')
    for (const hand of [rail.left, rail.right]) expect(hand.open).toBeGreaterThan(0.6)
    const grab = handsIn('Mute grab', 'snowboard')
    const [holding, free] = [grab.left, grab.right].sort((a, b) => a.relax + a.open - (b.relax + b.open))
    expect(holding.relax + holding.open).toBeLessThan(0.2)
    expect(free.open).toBeGreaterThan(0.4)
  })

  it('never stacks relax and open past one', () => {
    for (const label of ['Standing', 'Rail slide', 'Mute grab', 'Crash']) {
      const { left, right } = handsIn(label, 'snowboard', 'pipe')
      for (const hand of [left, right]) expect(hand.relax + hand.open, label).toBeLessThanOrEqual(1.0001)
    }
  })
})
