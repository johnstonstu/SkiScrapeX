import type { TerrainGrid } from '../terrainGrid'
import { makeRandom, pickSpecies, type Forest, type ForestChunk, type Tree } from '../forest'
import type { Ecology } from '../ecology'
import { DESIGN } from './design'
import { createFrame, type MountainFeatures } from './generate'
import { fbm } from './noise'

/** Heights (m above the grid's zero) between which the trees stand thick; they thin out above and below. */
export const TREE_BAND = { floor: 150, from: 270, to: 590, top: 730 }

/**
 * Trees for the generated mountain: a belt across the glade zone, standing in clumps with open
 * lanes down the fall line, thinning to nothing above it. The park shoulder, the gully, the
 * sled track and the hut stay clear.
 */
export function plantBackcountryForest(
  grid: TerrainGrid,
  features: MountainFeatures,
  options: { density?: number; ecology: Ecology; chunkSize?: number },
): Forest {
  const density = options.density ?? 1
  const chunkSize = options.chunkSize ?? 192
  const random = makeRandom(features.seed + 77)
  const frame = createFrame(DESIGN)
  const gully = features.zones.find((zone) => zone.id === 'gully')!
  const clear = clearMask(grid, features)
  const chunks = new Map<number, ForestChunk>()
  const cell = 6.5
  let count = 0
  for (let z = cell; z < grid.depth - cell; z += cell) {
    for (let x = cell; x < grid.width - cell; x += cell) {
      const px = x + cell * random()
      const pz = z + cell * random()
      const roll = random()
      const tall = random()
      const spin = random()
      const kind = random()
      if (clear[Math.round(pz / grid.step) * grid.columns + Math.round(px / grid.step)]) continue
      const ground = grid.sampleTerrain(px, pz)
      if (!ground || ground.normal.y < 0.8) continue
      const h = ground.height
      const band = h < TREE_BAND.from ? 0.25 + 0.75 * ramp(TREE_BAND.floor, TREE_BAND.from, h) : 1 - ramp(TREE_BAND.to, TREE_BAND.top, h)
      if (band <= 0) continue
      const { across, below } = frame.toFrame(px, pz)
      if (below < 0) continue
      // The gully and its banks.
      if (below > gully.from && below < gully.to + 40) {
        const centre = DESIGN.gully.swing * Math.sin(((below - gully.from) / DESIGN.gully.swingLength) * Math.PI)
        if (Math.abs(across - centre) < DESIGN.gully.floor + DESIGN.gully.wall + 12) continue
      }
      // Clumps with lanes between them: the noise is stretched down the hill.
      const stand = fbm(features.seed + 61, px / 38, pz / 150, 2) * 0.5 + 0.5
      const lanes = ramp(0.44, 0.58, stand)
      if (roll > lanes * band * 0.62 * density) continue
      const height = (6 + 15 * tall) * (0.55 + 0.45 * band)
      const tree: Tree = {
        x: px,
        y: h,
        z: pz,
        height,
        rotation: spin * Math.PI * 2,
        tone: 0.75 + 0.25 * kind,
        species: pickSpecies(h + features.originElevation, height, kind, options.ecology.bands),
      }
      const key = Math.floor(px / chunkSize) * 65536 + Math.floor(pz / chunkSize)
      let chunk = chunks.get(key)
      if (!chunk) {
        chunk = { cx: (Math.floor(px / chunkSize) + 0.5) * chunkSize, cz: (Math.floor(pz / chunkSize) + 0.5) * chunkSize, trees: [] }
        chunks.set(key, chunk)
      }
      chunk.trees.push(tree)
      count++
    }
  }
  const list = [...chunks.values()]
  for (const chunk of list) {
    for (let i = chunk.trees.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1))
      ;[chunk.trees[i], chunk.trees[j]] = [chunk.trees[j], chunk.trees[i]]
    }
  }
  return { chunkSize, chunks: list, count, source: 'procedural' }
}

const ramp = (a: number, b: number, v: number) => Math.min(1, Math.max(0, (v - a) / (b - a)))

/** Grid cells where nothing is planted: the park shoulder, the sled track and the hut's yard. */
function clearMask(grid: TerrainGrid, features: MountainFeatures): Uint8Array {
  const mask = new Uint8Array(grid.columns * grid.rows)
  const stamp = (line: [number, number][], radius: number) => {
    for (let i = 1; i < line.length; i++) {
      const [ax, az] = line[i - 1]
      const [bx, bz] = line[i]
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / grid.step))
      for (let k = 0; k <= steps; k++) {
        const x = ax + ((bx - ax) * k) / steps
        const z = az + ((bz - az) * k) / steps
        const reach = Math.ceil(radius / grid.step)
        const c0 = Math.round(x / grid.step)
        const r0 = Math.round(z / grid.step)
        for (let r = Math.max(0, r0 - reach); r <= Math.min(grid.rows - 1, r0 + reach); r++) {
          for (let c = Math.max(0, c0 - reach); c <= Math.min(grid.columns - 1, c0 + reach); c++) {
            if ((c - c0) ** 2 + (r - r0) ** 2 <= reach * reach) mask[r * grid.columns + c] = 1
          }
        }
      }
    }
  }
  stamp(features.park.line, features.park.halfWidth + 16)
  stamp(features.sledTrack.line, features.sledTrack.halfWidth + 7)
  stamp([[features.hut.x - 1, features.hut.z], [features.hut.x + 1, features.hut.z]], 45)
  return mask
}
