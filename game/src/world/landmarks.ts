import { type Point2, type Run } from './resort'
import type { TerrainGrid } from './terrainGrid'

/**
 * Summit landmarks from the Rise & Alpine video (docs/review/apex-video): the
 * wooden signpost at the Tooth/Tusk entry that points left to "Tooth" and
 * right to "Tusk". The orange slat fence that stood round the top of
 * Quickdraw was taken out on 2026-12-09 (Stu: it stood between the lift and
 * Grouse Gulch, where the real one is on the ridge side of West Bank, and the
 * game does not need it for now).
 */

/** One fence line, in local metres (the mogul course's fence). */
export type FenceLine = Point2[]

/** Posts along a fence line about `spacing` metres apart (both ends included). */
export function fencePosts(line: FenceLine, spacing = 2.4): Point2[] {
  const posts: Point2[] = [line[0]]
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], [bx, bz] = line[i]
    const count = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / spacing))
    for (let k = 1; k <= count; k++) posts.push([ax + ((bx - ax) * k) / count, az + ((bz - az) * k) / count])
  }
  return posts
}

export interface Signpost {
  x: number
  z: number
  /** Direction the boards face (toward skiers arriving from above), radians: atan2(dx, dz). */
  yaw: number
  /** Left and right as a skier facing down the run sees them. */
  left: string
  right: string
}

/**
 * The Tooth/Tusk signpost: on the ridge a few metres above where the run drops
 * in, facing back up the slope at skiers arriving from the cat track.
 */
export function toothTuskSignpost(run: Run | undefined, grid: Pick<TerrainGrid, 'sampleTerrain'>): Signpost | null {
  const line = run?.kind === 'line' ? run.parts[0] : null
  if (!line || line.length < 2) return null
  const [x0, z0] = line[0]
  const ground = grid.sampleTerrain(x0, z0)
  if (!ground) return null
  // Uphill is against the normal's lean; step back 5 m onto the ridge.
  const lean = Math.hypot(ground.normal.x, ground.normal.z) || 1
  const ux = -ground.normal.x / lean, uz = -ground.normal.z / lean
  const x = x0 + ux * 5, z = z0 + uz * 5
  if (!grid.sampleTerrain(x, z)) return null
  return { x, z, yaw: Math.atan2(ux, uz), left: 'TOOTH', right: 'TUSK' }
}
