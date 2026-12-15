import type { SampleTerrain } from '../sim'

interface Position { x: number; y: number; z: number }

/**
 * A table's sidewall can sit between the rider and the eased camera even when
 * the snow is clear under its next target. Walk from the rider's chest toward
 * the current camera, stopping just before the first bank in the sight line.
 * The regular position easing restores the chase distance as the bank clears.
 */
export function keepRiderInSight(camera: Position, rider: Position, terrain: SampleTerrain, clearance: number) {
  const dx = camera.x - rider.x
  const dz = camera.z - rider.z
  const distance = Math.hypot(dx, dz)
  const chest = rider.y + 1.1
  const rise = camera.y - chest
  const steps = Math.max(1, Math.ceil(distance))
  for (let i = 1; i < steps; i++) {
    const share = i / steps
    const snow = terrain(rider.x + dx * share, rider.z + dz * share)
    if (!snow || snow.height + 0.15 < chest + rise * share) continue
    // Leave room to see the rider's back if the first sample is already blocked.
    const before = Math.max(Math.min(2 / distance, 1), (i - 1) / steps)
    camera.x = rider.x + dx * before
    camera.z = rider.z + dz * before
    break
  }
  const under = terrain(camera.x, camera.z)
  if (under) camera.y = Math.max(camera.y, under.height + clearance)
}
