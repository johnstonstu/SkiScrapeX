import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { createTerrainGrid } from '../src/world/terrainGrid'
import { makeOutcrop, outcropTop } from '../src/world/cliffs'
import { CLIFF_LOOK, createCliffView } from '../src/render/terrain/cliffView'

/**
 * The look of a rock drop: one wall round the sides and face that leans out
 * as it drops and steps in bands, snow on whatever faces up, a cap over the
 * edge and drifts at the foot, all close to the rock's footprint.
 */
const SIZE = 61
const STEP = 5
const fall = Math.tan((30 * Math.PI) / 180)
const grid = createTerrainGrid(
  { columns: SIZE, rows: SIZE, stepMetres: STEP },
  Float32Array.from({ length: SIZE * SIZE }, (_, i) => 300 - Math.floor(i / SIZE) * STEP * fall),
)
// Falls toward +Z: across is -X (right of downhill), back is -Z.
const outcrop = makeOutcrop(grid, 150, 150, 12, 8, 5, 1)!
const snow = new THREE.MeshBasicMaterial()

const points = (mesh: THREE.Mesh) => {
  const p = mesh.geometry.getAttribute('position')
  return Array.from({ length: p.count }, (_, i) => new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i)))
}

describe('cliff view', () => {
  const group = createCliffView([outcrop], grid.heightAt, snow)
  const rock = group.getObjectByName('cliff-rock') as THREE.Mesh
  const snowMesh = group.getObjectByName('cliff-snow') as THREE.Mesh

  it('draws rock with its own material and the snow with the slope snow material', () => {
    expect(rock).toBeTruthy()
    expect(snowMesh.material).toBe(snow)
    // Snow facets carry level ground so the slope-rock rule leaves them white.
    const ground = snowMesh.geometry.getAttribute('aGround')
    expect(ground.getY(0)).toBeCloseTo(1, 2)
  })

  it('stays close to the footprint: nothing strays more than a few metres out', () => {
    for (const v of [...points(rock), ...points(snowMesh)]) {
      expect(Math.abs(v.x - 150)).toBeLessThan(outcrop.width / 2 + 4)
      expect(v.z).toBeLessThan(150 + 5)
      expect(v.z).toBeGreaterThan(150 - outcrop.depth - 4)
    }
  })

  it('leans the side walls out as they drop instead of standing them as flat slabs', () => {
    // Left side of the rock (across < 0 is +X here): rock points well below the top
    // stand further out than the top edge.
    const half = outcrop.width / 2
    const side = points(rock).filter((v) => v.x > 150 + half - 0.5 && v.z < 150 - 2)
    const high = side.filter((v) => v.y > grid.heightAt(v.x, v.z) + 1)
    const low = side.filter((v) => v.y < grid.heightAt(v.x, v.z))
    expect(low.length).toBeGreaterThan(0)
    const mean = (vs: THREE.Vector3[]) => vs.reduce((a, v) => a + v.x, 0) / vs.length
    expect(mean(low)).toBeGreaterThan(mean(high))
    // And the wall is broken: its points do not all sit in one plane.
    const xs = side.map((v) => v.x)
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(CLIFF_LOOK.bandDepth)
  })

  it('banks snow against the foot of the walls, rising up the rock above the slope', () => {
    const drift = points(snowMesh).filter((v) => outcropTop(outcrop, v.x, v.z) === null && v.y > grid.heightAt(v.x, v.z) + 0.2)
    expect(drift.length).toBeGreaterThan(10)
  })

  it('falls back to vertex-coloured snow without a snow material', () => {
    const plain = createCliffView([outcrop], grid.heightAt)
    expect(plain.getObjectByName('cliff-snow')).toBeUndefined()
    const mesh = plain.getObjectByName('cliff-rock') as THREE.Mesh
    expect(mesh.geometry.getAttribute('position').count).toBeGreaterThan(rock.geometry.getAttribute('position').count)
  })
})
