import { describe, expect, it } from 'vitest'
import { WIPEOUT_INTO_KMH, buildBuildings, indexBuildings, orientedBox, pushOutOfRing, solidWipeout } from '../src/world/buildings'
import { BUILDING_WALLS, HERO_BUILDINGS, buildingName } from '../src/world/corrections'
import { ROOF_OVERHANG, ROOF_SNOW_DEPTH, isHeroBuilding } from '../src/render/scenery/buildingView'

describe('buildings', () => {
  const flat = () => 10
  const rotated = (cx: number, cz: number, l: number, w: number, angle: number) => {
    const c = Math.cos(angle)
    const s = Math.sin(angle)
    return [
      [-l, -w],
      [l, -w],
      [l, w],
      [-l, w],
    ].map(([u, v]) => ({ x: cx + u * c - v * s, z: cz + u * s + v * c }))
  }

  it('finds the oriented box of a rotated rectangle', () => {
    const ring = rotated(50, 60, 9, 5, 0.4).map((p): [number, number] => [p.x, p.z])
    const box = orientedBox(ring)
    expect(box.halfLength).toBeCloseTo(9, 5)
    expect(box.halfWidth).toBeCloseTo(5, 5)
    expect(box.centre[0]).toBeCloseTo(50, 5)
    expect(box.centre[1]).toBeCloseTo(60, 5)
    expect(Math.abs(box.axis[0] * Math.cos(0.4) + box.axis[1] * Math.sin(0.4))).toBeCloseTo(1, 5)
  })

  it('gives box-like houses a gable roof and stacks storeys from the high side', () => {
    const [house] = buildBuildings([{ id: 'way/1', building: 'house', points: rotated(0, 0, 8, 5, 0) }], flat)
    expect(house.roof).not.toBeNull()
    expect(house.eaves).toBeCloseTo(16)
    expect(house.base).toBeLessThan(10)
    const [tagged] = buildBuildings(
      [{ id: 'way/2', building: 'yes', tags: { 'building:levels': '5' }, points: rotated(0, 0, 8, 5, 0) }],
      flat,
    )
    expect(tagged.eaves).toBeCloseTo(25)
  })

  it('uses a flat roof for an L-shaped footprint and indexes it for collisions', () => {
    const l = [
      { x: 0, z: 0 },
      { x: 30, z: 0 },
      { x: 30, z: 10 },
      { x: 10, z: 10 },
      { x: 10, z: 30 },
      { x: 0, z: 30 },
    ]
    const buildings = buildBuildings([{ id: 'way/3', points: l }], flat)
    expect(buildings[0].roof).toBeNull()
    const index = indexBuildings(buildings)
    expect(index.hit(5, 25)).not.toBeNull()
    expect(index.hit(20, 20)).toBeNull()
  })
})

describe('roof snow budgets', () => {
  it('keeps eave overhang and flat snow deep enough to read as a load', () => {
    expect(ROOF_OVERHANG).toBeGreaterThanOrEqual(0.85)
    expect(ROOF_SNOW_DEPTH).toBeGreaterThanOrEqual(0.5)
  })
})

describe('hero village shells', () => {
  it('recognises Gunbarrel Saloon and Apex Mountain Inn as modest heroes', () => {
    expect(buildingName('The Gunbarell Saloon')).toBe('Gunbarrel Saloon')
    expect(HERO_BUILDINGS.has('Gunbarrel Saloon')).toBe(true)
    expect(HERO_BUILDINGS.has('Apex Mountain Inn')).toBe(true)
    expect(isHeroBuilding('Gunbarrel Saloon')).toBe(true)
    expect(BUILDING_WALLS['Gunbarrel Saloon']).toMatch(/^#/)
    expect(BUILDING_WALLS['Apex Mountain Inn']).toMatch(/^#/)
  })

  it('gives the Saloon a pitched roof for snow massing', () => {
    const [saloon] = buildBuildings(
      [
        {
          id: 'way/saloon',
          name: 'The Gunbarell Saloon',
          building: 'yes',
          points: [
            { x: -8, z: -6 },
            { x: 8, z: -6 },
            { x: 8, z: 6 },
            { x: -8, z: 6 },
          ],
        },
      ],
      () => 10,
    )
    expect(saloon.name).toBe('Gunbarrel Saloon')
    expect(saloon.roof).not.toBeNull()
    expect(saloon.wall).toBe(BUILDING_WALLS['Gunbarrel Saloon'])
  })
})

describe('pushOutOfRing', () => {
  it('moves a point inside a footprint just past the nearest wall', () => {
    const ring: [number, number][] = [[0, 0], [10, 0], [10, 6], [0, 6]]
    const out = pushOutOfRing(9, 3, ring, 0.3)
    expect(out.x).toBeCloseTo(10.3)
    expect(out.z).toBeCloseTo(3)
    expect(out.nx).toBeCloseTo(1)
    const bottom = pushOutOfRing(4, 0.5, ring, 0.3)
    expect(bottom.z).toBeCloseTo(-0.3)
    expect(bottom.nz).toBeCloseTo(-1)
  })
})

describe('solidWipeout', () => {
  it('stops a rider at a wall but lets one brushing a fence slide along it', () => {
    const lodge = { kind: 'building', name: 'Gunbarrel Saloon' }
    expect(solidWipeout(lodge, 12)).toBeNull()
    expect(solidWipeout(lodge, 20)).toBe('Ran into a building')
    expect(solidWipeout({ kind: 'prop', name: 'Ski rack' }, 20)).toBe('Ran into a ski rack')
    // Weaving down Kristi's at 43 km/h, about 25 degrees into the course fence: 18 km/h into it.
    const fence = { kind: 'fence', name: null }
    expect(solidWipeout(fence, 43 * Math.sin((25 * Math.PI) / 180))).toBeNull()
    // Straight into it is still a crash, and says what was hit.
    expect(solidWipeout(fence, WIPEOUT_INTO_KMH.fence + 5)).toBe('Ran into the fence')
    // The Tooth Tusk signpost is a post, not netting: it stops you like a wall.
    expect(solidWipeout({ kind: 'post', name: 'Signpost' }, 12)).toBeNull()
    expect(solidWipeout({ kind: 'post', name: 'Signpost' }, 20)).toBe('Ran into a signpost')
    expect(WIPEOUT_INTO_KMH.fence).toBeGreaterThan(WIPEOUT_INTO_KMH.solid)
  })
})

describe('hitAlong', () => {
  // A course fence: 0.8 m thick, running down the hill (+Z) at x = 7.
  const fence = { id: 'fence-0', name: null, kind: 'fence', type: 'shed', ring: [[6.6, 0], [6.6, 100], [7.4, 100], [7.4, 0]] as [number, number][], base: 0, eaves: 0, roof: null, palette: 0 }
  const index = indexBuildings([fence as never])
  it('finds a fence a frame stepped over, at its near face', () => {
    // A 0.25 s hitch at 40 km/h across the fence: start and end both clear of it.
    expect(index.hit(5.8, 50)).toBeNull()
    expect(index.hit(8.6, 50)).toBeNull()
    const met = index.hitAlong(5.8, 50, 8.6, 50)
    expect(met?.building.id).toBe('fence-0')
    // Met near the side the rider came from, so the push out keeps them on that side.
    expect(met!.x).toBeLessThan(6.8)
    expect(pushOutOfRing(met!.x, met!.z, fence.ring).x).toBeLessThan(6.6)
  })
  it('a long frame landing past the middle is pushed back, not through', () => {
    // 0.55 m into a 0.8 m fence: the end point alone would push out the far side.
    expect(pushOutOfRing(7.15, 50, fence.ring).x).toBeGreaterThan(7.4)
    const met = index.hitAlong(6.4, 50, 7.15, 50)!
    expect(pushOutOfRing(met.x, met.z, fence.ring).x).toBeLessThan(6.6)
  })
  it('passes over what `skip` clears, and misses when the path does not cross', () => {
    expect(index.hitAlong(5.8, 50, 8.6, 50, () => true)).toBeNull()
    expect(index.hitAlong(5, 0, 5, 100)).toBeNull()
  })
})
