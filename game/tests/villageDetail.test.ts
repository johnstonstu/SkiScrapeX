import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildBuildings, signedArea, type Building } from '../src/world/buildings'
import { buildingType, offsetRing, outwardNormal, placeEntrance, ringArea, styleFor, terraceUnits, WINDOWS } from '../src/world/buildingStyle'
import { placeVillageProps, propRing, type VillageProp } from '../src/world/villageProps'
import { nearestOnPolyline, pointInRing, type Point2 } from '../src/world/resort'
import type { Mesh } from 'three'
import { createBuildingView } from '../src/render/scenery/buildingView'
import { createVillageView } from '../src/render/scenery/villageView'

/** A box footprint, wound like buildBuildings leaves it (positive signedArea). */
function boxRing(x: number, z: number, w: number, d: number): Point2[] {
  const ring: Point2[] = [
    [x, z],
    [x + w, z],
    [x + w, z + d],
    [x, z + d],
  ]
  return signedArea(ring) < 0 ? ring.reverse() : ring
}

function shell(id: string, ring: Point2[], extra: Partial<Building> = {}): Building {
  return { id, name: null, kind: 'yes', type: 'chalet', ring, base: 99.4, eaves: 106, roof: null, palette: 1, ...extra }
}

describe('building styles', () => {
  it('types buildings the way the trail map photo shows them', () => {
    expect(buildingType('yes', 150, 2, 'Fire Hall')).toBe('civic')
    expect(buildingType('yes', 30, 1, null)).toBe('shed')
    expect(buildingType('yes', 60, 1, 'Magic Carpet (top)')).toBe('shed')
    expect(buildingType('terrace', 300, 3, null)).toBe('terrace')
    expect(buildingType('apartments', 300, 3, null)).toBe('lodge')
    expect(buildingType('yes', 200, 2, 'The Edge Bistro')).toBe('lodge')
    expect(buildingType('house', 140, 2, null)).toBe('chalet')
  })

  it('insets and outsets rings, and refuses an inset that folds a thin wing', () => {
    const square = boxRing(0, 0, 10, 10)
    const inset = offsetRing(square, 2)!
    expect(Math.abs(ringArea(inset))).toBeCloseTo(36, 3)
    for (const [x, z] of inset) expect(pointInRing(x, z, square)).toBe(true)
    const outset = offsetRing(square, -1)!
    expect(Math.abs(ringArea(outset))).toBeCloseTo(144, 3)
    // An L with a 3 m wide wing cannot be inset by 2 m.
    const ell: Point2[] = [
      [0, 0],
      [12, 0],
      [12, 3],
      [3, 3],
      [3, 12],
      [0, 12],
    ]
    expect(offsetRing(ell, 2)).toBeNull()
    expect(offsetRing(ell, 1)).not.toBeNull()
  })

  it('points outward normals away from the footprint', () => {
    const ring = boxRing(0, 0, 8, 6)
    for (let i = 0; i < ring.length; i++) {
      const [nx, nz] = outwardNormal(ring, i)
      const [ax, az] = ring[i]
      const [bx, bz] = ring[(i + 1) % ring.length]
      expect(pointInRing((ax + bx) / 2 + nx, (az + bz) / 2 + nz, ring)).toBe(false)
      expect(pointInRing((ax + bx) / 2 - nx, (az + bz) / 2 - nz, ring)).toBe(true)
    }
  })

  it('puts the front door on the street side, clear of the corners', () => {
    const building = shell('b/1', boxRing(0, 0, 12, 8))
    // A road running east-west 15 m south of the building (+Z is south).
    const road: Point2[] = [
      [-50, 23],
      [60, 23],
    ]
    const door = placeEntrance(building, [road])!
    const ring = building.ring
    const [nx, nz] = outwardNormal(ring, door.edge)
    expect(nz).toBeGreaterThan(0.9)
    const [ax, az] = ring[door.edge]
    const [bx, bz] = ring[(door.edge + 1) % ring.length]
    const length = Math.hypot(bx - ax, bz - az)
    expect(door.at).toBeGreaterThan(1)
    expect(door.at).toBeLessThan(length - 1)
    // No road nearby: the longest wall.
    const alone = placeEntrance(building, [])!
    const [cx, cz] = ring[alone.edge]
    const [dx, dz] = ring[(alone.edge + 1) % ring.length]
    expect(Math.hypot(dx - cx, dz - cz)).toBeCloseTo(12, 5)
    expect(terraceUnits(21)).toBe(3)
  })

  it('dresses each type to suit: sheds plain, lodges with dormers, shops with shop fronts', () => {
    const lodge = shell('lodge/1', boxRing(0, 0, 30, 14), { type: 'lodge', eaves: 99.4 + 9.5, name: 'The Edge Bistro' })
    const shed = shell('shed/1', boxRing(0, 0, 4, 4), { type: 'shed', eaves: 102.6 })
    const chalet = shell('chalet/1', boxRing(0, 0, 10, 8), { type: 'chalet' })
    expect(styleFor(lodge).windows).toBe(WINDOWS.shop)
    expect(styleFor(lodge).dormers).toBe(true)
    expect(styleFor(shed).windows).toBe(WINDOWS.shed)
    expect(styleFor(shed).chimneys).toBe(0)
    expect(styleFor(chalet).chimneys).toBe(1)
    // Same building, same dressing.
    expect(styleFor(chalet)).toEqual(styleFor(chalet))
  })
})

describe('village props', () => {
  const road: Point2[] = [
    [-80, 40],
    [120, 40],
  ]
  const bistro = shell('bistro', boxRing(0, 0, 24, 12), { type: 'lodge', name: 'The Edge Bistro' })
  const chalet = shell('chalet', boxRing(60, -10, 10, 8))
  const neighbours = [bistro, chalet]
  for (const b of neighbours) b.door = placeEntrance(b, [road])

  it('puts racks, a bench and picnic tables by the bistro, and firewood by the chalet', () => {
    const props = placeVillageProps(neighbours, [road], [], { seed: 3 })
    const of = (kind: VillageProp['kind'], id: string) => props.filter((p) => p.kind === kind && p.building === id)
    expect(of('rack', 'bistro')).toHaveLength(1)
    expect(of('bench', 'bistro')).toHaveLength(1)
    expect(of('table', 'bistro').length).toBeGreaterThanOrEqual(2)
    expect(of('woodpile', 'chalet').length + of('propane', 'chalet').length).toBeGreaterThan(0)
    expect(of('table', 'chalet')).toHaveLength(0)
  })

  it('keeps props outside every footprint, off the road and apart', () => {
    for (let seed = 1; seed < 20; seed++) {
      const props = placeVillageProps(neighbours, [road], [], { seed })
      for (const prop of props) {
        for (const [x, z] of propRing(prop)) {
          for (const b of neighbours) expect(pointInRing(x, z, b.ring)).toBe(false)
          expect(nearestOnPolyline(x, z, road).distanceSq).toBeGreaterThan(6.5 ** 2)
        }
        expect(signedArea(propRing(prop))).toBeGreaterThan(0)
      }
      for (let i = 0; i < props.length; i++) {
        for (let j = i + 1; j < props.length; j++) expect(Math.hypot(props[i].x - props[j].x, props[i].z - props[j].z)).toBeGreaterThan(1)
      }
    }
  })

  it('keeps out of lift lines and off broken ground', () => {
    const lift: Point2[] = [
      [-20, 6],
      [40, 6],
    ]
    const props = placeVillageProps(neighbours, [road], [], { seed: 5, avoid: [{ line: lift, clear: 9 }] })
    for (const prop of props) expect(nearestOnPolyline(prop.x, prop.z, lift).distanceSq).toBeGreaterThan(8 ** 2)
    // A 50 degree slope: nowhere level enough for a table or a rack.
    const steep = placeVillageProps(neighbours, [road], [], { seed: 5, heightAt: (x, z) => 100 + x * 0.85 + z * 0.85 })
    expect(steep).toHaveLength(0)
    // A bank rising behind the wall foot: woodpiles and racks need level ground there.
    const flat = placeVillageProps(neighbours, [road], [], { seed: 5, heightAt: () => 100 })
    expect(flat.length).toBeGreaterThan(2)
  })
})

describe('building view', () => {
  const road: Point2[] = [
    [-80, 40],
    [400, 40],
  ]
  const near = [shell('a', boxRing(0, 0, 14, 9), { roof: null }), shell('b', boxRing(30, 0, 20, 12), { type: 'lodge', name: 'Ticket Office', eaves: 108 })]
  const far = [shell('c', boxRing(900, 0, 10, 8))]
  const all = buildBuildings(
    [...near, ...far].map((b) => ({ id: b.id, name: b.name, building: b.type === 'lodge' ? 'apartments' : 'house', points: b.ring.map(([x, z]) => ({ x, z })) })),
    () => 100,
  )
  for (const b of all) b.door = placeEntrance(b, [road])
  const props = placeVillageProps(all, [road], [])

  it('draws the village plain in one mesh and dresses the clusters near the camera', () => {
    const view = createBuildingView(all, null, { heightAt: () => 100, props })
    expect(view.clusters).toBe(2)
    const meshes = view.object.children.filter((c) => c.name.startsWith('buildings-'))
    // A dressed mesh per cluster, and every shell plain in one more.
    expect(meshes).toHaveLength(3)
    const visible = () => meshes.filter((m) => m.visible).map((m) => m.name).sort()
    const hidden = () => [...view.hidden.slice(0, 2)]
    expect(visible()).toEqual(['buildings-far'])
    view.update({ x: 10, z: 10 })
    expect(visible()).toEqual(['buildings-far', 'buildings-near-0'])
    // The plain mesh leaves out the cluster drawn dressed.
    expect(hidden()).toEqual([1, 0])
    view.update({ x: 900, z: 0 })
    expect(visible()).toEqual(['buildings-far', 'buildings-near-1'])
    expect(hidden()).toEqual([0, 1])
    // Up the mountain: one draw for every building.
    view.update({ x: 5000, z: -3000 })
    expect(visible()).toEqual(['buildings-far'])
    expect(hidden()).toEqual([0, 0])
    // Every plain vertex knows its cluster.
    const far = meshes.find((m) => m.name === 'buildings-far') as Mesh
    expect([...new Set(far.geometry.getAttribute('aCluster').array)].sort()).toEqual([0, 1])
    view.dispose()
  })

  it('draws more on High than Low, and the shells stay small', () => {
    const full = createBuildingView(all, null, { heightAt: () => 100, props, detail: 'full' })
    const lite = createBuildingView(all, null, { heightAt: () => 100, props, detail: 'lite' })
    expect(full.nearTriangles).toBeGreaterThan(lite.nearTriangles)
    // Three small buildings with their props: a few thousand triangles, not tens of thousands.
    expect(full.nearTriangles).toBeLessThan(12000)
    full.dispose()
    lite.dispose()
  })
})

// Needs the generated data (see README: fetch the data branch into public/data).
const DATA = 'public/data/'
const hasData = existsSync(`${DATA}features.json`) && existsSync(`${DATA}heights.f32`)

describe.skipIf(!hasData)('Apex village detail', () => {
  it('keeps public patios above the snow in one mobile batch and culls them uphill', async () => {
    const [{ loadApexWorld }, { buildVillage }] = await Promise.all([import('./apexWorld'), import('../src/world/village')])
    const { grid, canopy, resort } = loadApexWorld(DATA)
    const buildings = buildBuildings(resort.buildings, grid.heightAt, { grid, canopy })
    const village = buildVillage(grid, canopy, resort.roads, resort.runs, buildings, resort.lifts)
    const patios = village.decks.filter(d => d.patio)
    expect(patios.map(d => d.venue)).toEqual(expect.arrayContaining(['Apex Mountain Inn', 'Gunbarrel Saloon', 'The Edge Bistro']))
    for (const deck of patios) {
      for (const [x, z] of deck.corners) expect(deck.floor + 0.21).toBeGreaterThan(grid.heightAt(x, z))
    }
    const view = createVillageView({ ...village, hut: null }, grid.heightAt, { detail: 'lite' })
    const batch = view.object.getObjectByName('village-props')!
    const roofs = createBuildingView(buildings, null, { detail: 'lite', heightAt: grid.heightAt })
    const steam = roofs.object.getObjectByName('chimney-drift')!
    try {
      view.update({ x: 2482, z: 586 })
      roofs.update({ x: 2482, z: 586 })
      expect(batch.visible && steam.visible).toBe(true)
      expect(batch.children).toHaveLength(1) // no canvas sign atlas in Node
      const mesh = batch.children[0] as Mesh
      expect(mesh.geometry.index!.count / 3).toBeLessThan(10000)
      const motion = mesh.geometry.getAttribute('aTurn')
      expect(motion.count).toBe(mesh.geometry.getAttribute('position').count)
      expect(motion.array.some((n, i) => i % 3 === 2 && n > 0)).toBe(true)
      expect(motion.array.some((n, i) => i % 3 === 2 && n < 0)).toBe(true)
      view.update({ x: 1579, z: 1536 })
      roofs.update({ x: 1579, z: 1536 })
      expect(batch.visible || steam.visible).toBe(false)
    } finally {
      view.dispose()
      roofs.dispose()
    }
  }, 30000)

  it('dresses the real base area within budget', async () => {
    const { loadApexWorld } = await import('./apexWorld')
    const { buildVillage } = await import('../src/world/village')
    const { grid, canopy, resort } = loadApexWorld(DATA)
    const buildings = buildBuildings(resort.buildings, grid.heightAt, { grid, canopy })
    for (const b of buildings) b.door = placeEntrance(b, resort.roads)
    expect(buildings.filter((b) => b.door).length).toBe(buildings.length)
    const village = buildVillage(grid, canopy, resort.roads, resort.runs, buildings, resort.lifts)
    const props = placeVillageProps(buildings, resort.roads, village.decks, {
      heightAt: grid.heightAt,
      avoid: resort.lifts.map((lift) => ({ line: lift.line, clear: 9 })),
    })
    const count = (kind: VillageProp['kind']) => props.filter((p) => p.kind === kind).length
    const bistro = buildings.find((b) => b.name === 'The Edge Bistro')!
    expect(props.filter((p) => p.kind === 'table' && p.building === bistro.id).length).toBeGreaterThanOrEqual(2)
    expect(count('rack')).toBeGreaterThanOrEqual(4)
    expect(count('woodpile')).toBeGreaterThan(10)
    for (const prop of props) {
      for (const [x, z] of propRing(prop)) {
        expect(buildings.some((b) => pointInRing(x, z, b.ring))).toBe(false)
        expect(village.decks.some((d) => pointInRing(x, z, d.corners))).toBe(false)
      }
    }
    const types = new Map<string, number>()
    for (const b of buildings) types.set(b.type, (types.get(b.type) ?? 0) + 1)
    expect(types.get('chalet')).toBeGreaterThan(20)
    expect(types.get('lodge')).toBeGreaterThan(4)
    const full = createBuildingView(buildings, null, { heightAt: grid.heightAt, decks: village.decks, props, detail: 'full' })
    const lite = createBuildingView(buildings, null, { heightAt: grid.heightAt, decks: village.decks, props, detail: 'lite' })
    console.log('village detail', JSON.stringify({ props: props.length, racks: count('rack'), tables: count('table'), benches: count('bench'), woodpiles: count('woodpile'), propane: count('propane'), types: Object.fromEntries(types), clusters: full.clusters, full: full.nearTriangles, lite: lite.nearTriangles }))
    // Every dressed cluster at once; the camera only ever sees a few of them dressed.
    expect(full.nearTriangles).toBeLessThan(450000)
    expect(lite.nearTriangles).toBeLessThan(full.nearTriangles)
    full.dispose()
    lite.dispose()
  }, 30000)
})
