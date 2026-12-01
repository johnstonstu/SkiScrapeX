import { readFileSync, statSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { createLiftView } from '../src/render/scenery/liftView'
import { QUICKDRAW_SIGN, QUICKDRAW_SIGN_AT } from '../src/render/scenery/liftSign'
import { SKI_GRAPHICS } from '../src/render/rider/skierModel'
import type { AssetSet } from '../src/render/scenery/sceneryAssets'
import type { Lift } from '../src/world/resort'

/**
 * First asset-library slice: the striped snowboard top sheet and the four-rider
 * Quickdraw Quad panel. Success means:
 * - the board art is a selectable graphic that leaves the reward graphics last
 *   and the NPC pool (the first six) unchanged, and its game copy is cut to the
 *   deck's proportions so the stripes keep their angle;
 * - the sign texture matches the panel's 3:1 shape, both files stay small;
 * - the panel goes on the Quickdraw top terminal only, faces the chairs coming
 *   up, reads unmirrored on the mirrored terminal, sits above the rope, and hides
 *   with the housing when the camera is inside it.
 */

const PUBLIC = new URL('../public/', import.meta.url)

/** Width and height of a WebP (lossy VP8, lossless VP8L or extended VP8X). */
function webpSize(file: URL): { width: number; height: number } {
  const b = readFileSync(file)
  expect(b.toString('ascii', 0, 4)).toBe('RIFF')
  expect(b.toString('ascii', 8, 12)).toBe('WEBP')
  const chunk = b.toString('ascii', 12, 16)
  if (chunk === 'VP8 ') return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff }
  if (chunk === 'VP8L') {
    const bits = b.readUInt32LE(21)
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 }
  }
  if (chunk === 'VP8X') return { width: b.readUIntLE(24, 3) + 1, height: b.readUIntLE(27, 3) + 1 }
  throw new Error(`unknown WebP chunk ${chunk}`)
}

describe('striped snowboard graphic', () => {
  it('is selectable without moving the reward graphics or the NPC pool', () => {
    expect(SKI_GRAPHICS).toContain('sunset')
    expect(SKI_GRAPHICS.slice(-2)).toEqual(['topo', 'nugget'])
    expect(SKI_GRAPHICS.slice(0, 6)).toEqual(['solid', 'stripes', 'chevron', 'camo', 'fade', 'checker'])
  })

  it('ships a small copy cut to the deck (0.28 m by 1.56 m)', () => {
    const file = new URL('models/rider/board/sunset.webp', PUBLIC)
    const { width, height } = webpSize(file)
    expect(height).toBeGreaterThanOrEqual(512)
    expect(width / height).toBeCloseTo(0.28 / 1.56, 2)
    expect(statSync(file).size).toBeLessThan(20 * 1024)
  })
})

describe('Quickdraw Quad panel', () => {
  it('ships a small 3:1 texture matching the panel', () => {
    const file = new URL('textures/signs/quickdraw-quad.webp', PUBLIC)
    const { width, height } = webpSize(file)
    expect(width).toBeGreaterThanOrEqual(1024)
    expect(width / height).toBeCloseTo(QUICKDRAW_SIGN.width / QUICKDRAW_SIGN.height, 1)
    expect(statSync(file).size).toBeLessThan(100 * 1024)
  })

  it('hangs above the rope (4.5 m) and in front of the housing nose (z 10)', () => {
    expect(QUICKDRAW_SIGN_AT.y - QUICKDRAW_SIGN.height / 2).toBeGreaterThan(4.5 + 0.4)
    expect(QUICKDRAW_SIGN_AT.z - QUICKDRAW_SIGN.depth / 2).toBeGreaterThan(10.05)
  })

  const terminal = (name: string) => {
    const root = new THREE.Group()
    root.name = name
    const hood = new THREE.Mesh(new THREE.BoxGeometry(6, 2, 13), new THREE.MeshStandardMaterial())
    hood.name = `hood_${name}`
    hood.position.set(0, 6, 3.5)
    root.add(hood)
    return root
  }
  const models: AssetSet = new Map([
    ['qd_terminal_top', terminal('qd_terminal_top')],
    ['qd_terminal_bottom', terminal('qd_terminal_bottom')],
  ])
  const chair = (id: string, name: string, seats: number, bottom: [number, number], top: [number, number]): Lift => ({
    id, name, type: 'chair_lift', seats, bottom, top, towers: [], line: [bottom, top],
  })
  const quickdraw = chair('qd', 'Quickdraw', 4, [0, 0], [300, -400])
  const otherQuad = chair('other', 'Other Quad', 4, [500, 0], [500, -300])
  const stocks = chair('st', "Stock's", 3, [-500, 0], [-500, -300])

  it('goes on the Quickdraw top terminal only, facing the chairs, unmirrored', () => {
    const view = createLiftView([quickdraw, otherQuad, stocks], () => 100, models)
    view.object.updateMatrixWorld(true)
    const signs: THREE.Mesh[] = []
    view.object.traverse((o) => {
      if (o.name === 'hood_quickdraw_sign') signs.push(o as THREE.Mesh)
    })
    expect(signs).toHaveLength(1)
    const sign = signs[0]
    const at = sign.getWorldPosition(new THREE.Vector3())
    const toTop = Math.hypot(at.x - quickdraw.top[0], at.z - quickdraw.top[1])
    expect(toTop).toBeLessThan(12)
    // The art face (+Z) points down the line, toward the chairs coming up.
    const facing = new THREE.Vector3(0, 0, 1).transformDirection(sign.matrixWorld)
    const downLine = new THREE.Vector3(quickdraw.bottom[0] - quickdraw.top[0], 0, quickdraw.bottom[1] - quickdraw.top[1]).normalize()
    expect(facing.dot(downLine)).toBeGreaterThan(0.99)
    // A mirrored panel would read backwards: the world matrix keeps a right-handed frame.
    expect(sign.matrixWorld.determinant()).toBeGreaterThan(0)
    // One material (one draw call) and no shadow pass of its own.
    expect(Array.isArray(sign.material)).toBe(false)
    expect(sign.geometry.groups).toHaveLength(0)
    expect(sign.userData.noShadow).toBe(true)
    view.dispose()
  })

  it('hides with the housing when the camera is inside the terminal', () => {
    const view = createLiftView([quickdraw], () => 100, models)
    view.object.updateMatrixWorld(true)
    let sign: THREE.Object3D | undefined
    view.object.traverse((o) => {
      if (o.name === 'hood_quickdraw_sign') sign = o
    })
    expect(sign).toBeDefined()
    view.clearView(new THREE.Vector3(quickdraw.top[0], 103, quickdraw.top[1]))
    expect(sign!.visible).toBe(false)
    view.clearView(new THREE.Vector3(quickdraw.top[0] - 150, 103, quickdraw.top[1] + 200))
    expect(sign!.visible).toBe(true)
    view.dispose()
  })
})
