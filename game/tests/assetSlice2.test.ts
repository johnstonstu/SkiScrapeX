import { readFileSync, statSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { ART_GRAPHICS, buildRider } from '../src/render/rider/skierModel'
import { DEFAULT_OUTFIT } from '../src/ui/riderPanel'
import { createLiftView } from '../src/render/scenery/liftView'
import { WOOD_TILES } from '../src/render/scenery/woodTiles'
import { mergeStatic } from '../src/render/mergeStatic'
import type { Lift } from '../src/world/resort'

/**
 * Second asset-library slice. Success means:
 * - the Sunset graphic has its own cut for skis (0.13 by 1.83 m) beside the
 *   deck's, the skis and deck no longer share one material, and canvas
 *   graphics still reach both;
 * - the Quickdraw top operator hut, and nothing else, is clad in silver cedar
 *   with level boards at 0.76 m per tile, and keeps its coordinates when the
 *   stage merges static meshes;
 * - the new files are the shapes the game expects and stay small.
 */

const PUBLIC = new URL('../public/', import.meta.url)

function webpSize(file: URL): { width: number; height: number } {
  const b = readFileSync(file)
  expect(b.toString('ascii', 0, 4)).toBe('RIFF')
  const chunk = b.toString('ascii', 12, 16)
  if (chunk === 'VP8 ') return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff }
  if (chunk === 'VP8X') return { width: b.readUIntLE(24, 3) + 1, height: b.readUIntLE(27, 3) + 1 }
  throw new Error(`unexpected WebP chunk ${chunk}`)
}

describe('Sunset on skis', () => {
  it('has a ski cut in the ski proportions beside the deck cut', () => {
    const art = ART_GRAPHICS.sunset!
    expect(art.ski).not.toBe(art.board)
    const ski = webpSize(new URL(art.ski, PUBLIC))
    expect(ski.width / ski.height).toBeCloseTo(0.13 / 1.83, 2)
    const board = webpSize(new URL(art.board, PUBLIC))
    expect(board.width / board.height).toBeCloseTo(0.28 / 1.56, 2)
  })

  it('gives skis and deck their own materials, both following the outfit', () => {
    const rig = buildRider()
    const deck = rig.boardGroup.children.find((c) => (c as THREE.Mesh).isMesh && (c as THREE.Mesh).geometry.type === 'ExtrudeGeometry') as THREE.Mesh
    expect(deck.material).toBe(rig.mat.boardTop)
    expect(rig.mat.boardTop).not.toBe(rig.mat.skiTop)
    rig.setColours({ ...DEFAULT_OUTFIT, skiGraphic: 'solid', skis: '#2e9e4a' })
    expect(rig.mat.boardTop.color.getHex()).toBe(rig.mat.skiTop.color.getHex())
    expect(rig.mat.boardTop.color.getHexString()).toBe(new THREE.Color('#2e9e4a').getHexString())
    // Art graphics wait plain in the ski colour until their own file arrives.
    rig.setColours({ ...DEFAULT_OUTFIT, skiGraphic: 'sunset', skis: '#123456' })
    for (const top of [rig.mat.skiTop, rig.mat.boardTop]) {
      expect(top.map).toBeNull()
      expect(top.color.getHexString()).toBe(new THREE.Color('#123456').getHexString())
    }
  })
})

describe('silver cedar operator hut', () => {
  const chair = (id: string, name: string, seats: number, bottom: [number, number], top: [number, number]): Lift => ({
    id, name, type: 'chair_lift', seats, bottom, top, towers: [], line: [bottom, top],
  })

  it('clads the Quickdraw top hut only, with level boards at 0.76 m per tile', () => {
    const view = createLiftView([chair('qd', 'Quickdraw', 4, [0, 0], [300, -400]), chair('st', "Stock's", 3, [-500, 0], [-500, -300])], () => 100)
    const huts: THREE.Mesh[] = []
    view.object.traverse((o) => {
      if (o.name === 'hut') huts.push(o as THREE.Mesh)
    })
    expect(huts).toHaveLength(1)
    const clad = huts.filter((h) => (h.material as THREE.Material).name === 'hut_grey_clad')
    expect(clad).toHaveLength(1)
    // On a wall (horizontal normal), v follows height: one tile per 0.76 m up the wall.
    const geometry = clad[0].geometry
    const uv = geometry.getAttribute('uv'), p = geometry.getAttribute('position'), n = geometry.getAttribute('normal')
    expect(uv).toBeDefined()
    for (let i = 0; i < p.count; i++) {
      // Footings are later lowered to the snow (reachGround); their coordinates stay put.
      if (Math.abs(n.getY(i)) > 0.5 || p.getY(i) < 0.35) continue
      expect(uv.getY(i)).toBeCloseTo(p.getY(i) / WOOD_TILES.silverCedar.metres, 5)
    }
    // The stage merges static lift meshes by material (apexStage.ts): the cladding keeps its coordinates.
    mergeStatic(view.object, (object) => Boolean(object.userData.hood))
    let merged: THREE.Mesh | undefined
    view.object.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && ((o as THREE.Mesh).material as THREE.Material).name === 'hut_grey_clad') merged = o as THREE.Mesh
    })
    expect(merged?.geometry.getAttribute('uv')).toBeDefined()
    view.dispose()
  })
})

describe('wood tiles', () => {
  it('ships 512 px tiles under 64 KB', () => {
    for (const tile of Object.values(WOOD_TILES)) {
      const file = new URL(tile.file, PUBLIC)
      expect(webpSize(file)).toEqual({ width: 512, height: 512 })
      expect(statSync(file).size).toBeLessThan(64 * 1024)
    }
  })
})
