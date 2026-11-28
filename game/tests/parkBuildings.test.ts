import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { PARK_BUILDING_CLEARANCE, buildingsClearOfParks, parkBeside, parkSitesFromLines } from '../src/world/park'
import type { Point2 } from '../src/world/resort'
import { loadApexWorld } from './apexWorld'

const hasData = existsSync('public/data/terrain.json')

/** Offset right of the axis and distance along it. */
function across(axis: Point2[], x: number, z: number): { u: number; v: number } {
  const [ax, az] = axis[0]
  const [bx, bz] = axis[axis.length - 1]
  const length = Math.hypot(bx - ax, bz - az)
  const dx = (bx - ax) / length
  const dz = (bz - az) / length
  return { u: (x - ax) * dx + (z - az) * dz, v: -(x - ax) * dz + (z - az) * dx }
}

const square = (x: number, z: number, half = 3) => ({ id: 'b', points: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, k]) => ({ x: x + i * half, z: z + k * half })) })

describe('buildings keep out of the park lanes', () => {
  // A park running south from the origin for 200 m; the rider's right is west (-X).
  const park = { line: [[0, 0], [0, 200]] as Point2[] }

  it('a cabin in a lane slides out to the side it is on; its shape and place down the hill are kept', () => {
    const [moved] = buildingsClearOfParks([square(9, 120)], [park])
    const xs = moved.points.map((p) => p.x)
    expect(Math.min(...xs)).toBeCloseTo(PARK_BUILDING_CLEARANCE + 0.5, 5)
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(6, 5)
    expect(moved.points.map((p) => p.z)).toEqual(square(9, 120).points.map((p) => p.z))
    const [west] = buildingsClearOfParks([square(-9, 120)], [park])
    expect(Math.max(...west.points.map((p) => p.x))).toBeCloseTo(-PARK_BUILDING_CLEARANCE - 0.5, 5)
  })

  it('buildings beside, above or well below the park are left alone', () => {
    const clear = [square(30, 100), square(0, -20), square(0, 250)]
    expect(buildingsClearOfParks(clear, [park])).toEqual(clear)
  })

  it('a cabin does not slide into the park next door', () => {
    // A second park 34 m east: a cabin 12 m east of the first would land in it, so it goes west instead.
    const neighbour = { line: [[34, 0], [34, 200]] as Point2[] }
    const [moved] = buildingsClearOfParks([square(12, 120)], [park, neighbour])
    expect(Math.max(...moved.points.map((p) => p.x))).toBeCloseTo(-PARK_BUILDING_CLEARANCE - 0.5, 5)
  })
})

describe.skipIf(!hasData)('Apex parks', () => {
  it('no mapped building stands in any park lane, and the two that did only moved aside', () => {
    const { grid, resort } = loadApexWorld()
    const sites = parkSitesFromLines(resort.parks, grid.heightAt)
    const prospector = resort.runs.find((run) => run.name === 'Prospector' && run.kind === 'line')
    const claim = sites.find((site) => site.name === 'Claim Jumper')
    if (prospector && claim) sites.push(parkBeside('Prospector', prospector.parts[0], claim, grid.heightAt))
    const cleared = buildingsClearOfParks(resort.buildings, sites)
    const moved = cleared.filter((building, i) => building !== resort.buildings[i])
    // The cabin in Claim Jumper's right lane and the freestyle shack in the Aerial Site's left lane.
    expect(moved.map((building) => building.id).sort()).toEqual(['way/1105323713', 'way/171579357'])
    for (const building of moved) {
      const before = resort.buildings.find((b) => b.id === building.id)!
      const shift = Math.hypot(building.points[0].x - before.points[0].x, building.points[0].z - before.points[0].z)
      expect(shift).toBeLessThan(PARK_BUILDING_CLEARANCE)
    }
    for (const site of sites) {
      const axis = site.featureLine ?? site.line
      const length = Math.hypot(axis[axis.length - 1][0] - axis[0][0], axis[axis.length - 1][1] - axis[0][1])
      for (const building of cleared) {
        for (const p of building.points) {
          const { u, v } = across(axis, p.x, p.z)
          if (u > -10 && u < length + 40) expect(Math.abs(v), `${building.id} in ${site.name}`).toBeGreaterThanOrEqual(PARK_BUILDING_CLEARANCE)
        }
      }
    }
  })
})
