import { readFileSync, statSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { Species, type Forest, type Tree } from '../src/world/forest'
import { CARD, cardFor, cardGeometry, TREE_CARD_ATLAS, TREE_CARDS, TRIAL, trialZone } from '../src/render/scenery/treeCards'
import { createForestView } from '../src/render/scenery/forestView'

/**
 * Forest card trial. Success means:
 * - the trial stretch sits on the lift line where it crosses 1900 m, and there is
 *   none on a lift that never reaches that height;
 * - inside the stretch spruce and fir wear the snow-loaded spruce, krummholz the
 *   ridge fir, snags the dead pine and about a third of pines an aspen clump;
 *   snow ghosts and everything outside keep their meshes;
 * - a card stands on its base, is the tree's height and the cut-out's width, and
 *   samples only its own atlas cell;
 * - until the atlas has loaded (or if it never does) the stretch keeps mesh
 *   trees, and drawing never changes the planted trees (so collisions match);
 * - the atlas is one RGBA file under 320 KB.
 */

const tree = (species: Species, x = 0, z = 0, rotation = 0.3): Tree => ({ x, y: 0, z, height: 12, rotation, tone: 0.9, species })

describe('trial stretch', () => {
  it('centres on the lift line where it crosses 1900 m', () => {
    // A straight lift climbing 1 m per 2 m of z from 1700 m.
    const elevation = (_x: number, z: number) => 1700 + z / 2
    const zone = trialZone([[0, 0], [0, 800]], elevation)
    expect(zone).not.toBeNull()
    expect(zone!.radius).toBe(TRIAL.radius)
    expect(elevation(zone!.x, zone!.z)).toBeGreaterThanOrEqual(1900)
    expect(elevation(zone!.x, zone!.z)).toBeLessThan(1906)
    expect(trialZone([[0, 0], [0, 300]], elevation)).toBeNull()
  })
})

describe('which trees wear cards', () => {
  const zone = { x: 0, z: 0, radius: 150 }
  it('maps species inside the zone and leaves the rest alone', () => {
    expect(cardFor(tree(Species.Spruce), zone)).toBe(CARD.spruce)
    expect(cardFor(tree(Species.Fir), zone)).toBe(CARD.spruce)
    expect(cardFor(tree(Species.Krummholz), zone)).toBe(CARD.ridgeFir)
    expect(cardFor(tree(Species.Snag), zone)).toBe(CARD.snag)
    expect(cardFor(tree(Species.Ghost), zone)).toBe(-1)
    expect(cardFor(tree(Species.Spruce, 200, 0), zone)).toBe(-1)
    expect(cardFor(tree(Species.Spruce), null)).toBe(-1)
  })

  it('thins the cards toward the edge so the stretch blends into the mesh forest', () => {
    const share = (reach: number) => {
      let cards = 0
      const n = 2000
      for (let i = 0; i < n; i++) {
        const angle = (i / n) * Math.PI * 2
        const t = tree(Species.Spruce, Math.cos(angle) * reach * 150, Math.sin(angle) * reach * 150, i * 0.731)
        if (cardFor(t, zone) >= 0) cards++
      }
      return cards / n
    }
    expect(share(0.5)).toBe(1)
    expect(share(0.7)).toBeGreaterThan(0.6)
    expect(share(0.95)).toBeLessThan(0.25)
    expect(share(0.95)).toBeGreaterThan(0)
    expect(share(1.05)).toBe(0)
  })

  it('turns about a third of pines into aspen clumps', () => {
    let aspens = 0
    const n = 2000
    for (let i = 0; i < n; i++) if (cardFor(tree(Species.Pine, 0, 0, (i / n) * Math.PI * 2), zone) === CARD.aspen) aspens++
    expect(aspens / n).toBeGreaterThan(0.2)
    expect(aspens / n).toBeLessThan(0.45)
  })
})

describe('card geometry', () => {
  it('stands on its base at unit height and the cut-out width, inside its atlas cell', () => {
    for (const card of TREE_CARDS) {
      const geometry = cardGeometry(card)
      geometry.computeBoundingBox()
      const box = geometry.boundingBox!
      expect(box.min.y).toBe(0)
      expect(box.max.y).toBe(1)
      expect(box.max.x - box.min.x).toBeCloseTo(card.aspect, 5)
      expect(box.max.z - box.min.z).toBeCloseTo(card.aspect, 5)
      const uv = geometry.getAttribute('uv')
      for (let i = 0; i < uv.count; i++) {
        expect(uv.getX(i)).toBeGreaterThanOrEqual(card.u0 - 1e-6)
        expect(uv.getX(i)).toBeLessThanOrEqual(card.u1 + 1e-6)
        expect(uv.getY(i)).toBeLessThanOrEqual(card.v1 + 1e-6)
      }
    }
  })
})

describe('forest view with the trial', () => {
  it('keeps mesh trees in the stretch until the atlas loads, and leaves the planted trees untouched', () => {
    const trees = [Species.Spruce, Species.Fir, Species.Snag, Species.Krummholz, Species.Pine].map((s, i) => tree(s, i * 3, 0, i))
    const forest: Forest = { chunkSize: 128, chunks: [{ cx: 0, cz: 0, trees }], count: trees.length } as Forest
    const before = JSON.stringify(trees)
    const view = createForestView(forest, { near: 300, mid: 600, midShare: 0.5, farShare: 0.2 }, { x: 0, z: 0, radius: 150 })
    view.update(new THREE.Vector3(0, 10, 20))
    let meshTrees = 0, cards = 0
    view.object.traverse((o) => {
      const mesh = o as THREE.InstancedMesh
      if (!mesh.isInstancedMesh || !mesh.visible) return
      if (mesh.name === 'tree-cards') cards += mesh.count
      else if (mesh.frustumCulled === false) meshTrees += mesh.count // near pools
    })
    expect(cards).toBe(0)
    expect(meshTrees).toBe(trees.length)
    expect(JSON.stringify(trees)).toBe(before)
    view.dispose()
  })
})

describe('Low', () => {
  it('keeps mesh trees on the compact (Low, no MSAA) forest: no card pools at all', () => {
    const trees = [tree(Species.Spruce, 0, 0)]
    const forest: Forest = { chunkSize: 128, chunks: [{ cx: 0, cz: 0, trees }], count: 1 } as Forest
    const names: string[] = []
    const low = createForestView(forest, { near: 150, mid: 600, midShare: 0.45, farShare: 0.1, compact: true }, { x: 0, z: 0, radius: 150 })
    low.object.traverse((o) => names.push(o.name))
    expect(names).not.toContain('tree-cards')
    low.dispose()
    names.length = 0
    const high = createForestView(forest, { near: 300, mid: 600, midShare: 0.5, farShare: 0.2 }, { x: 0, z: 0, radius: 150 })
    high.object.traverse((o) => names.push(o.name))
    expect(names).toContain('tree-cards')
    high.dispose()
  })
})

describe('atlas', () => {
  it('is one RGBA WebP under 320 KB', () => {
    const file = new URL(`../public/${TREE_CARD_ATLAS}`, import.meta.url)
    const b = readFileSync(file)
    expect(b.toString('ascii', 12, 16)).toBe('VP8X')
    expect(b[20] & 0x10).toBe(0x10) // alpha flag
    expect(statSync(file).size).toBeLessThan(320 * 1024)
  })
})
