import type { Building } from './buildings'
import { outwardNormal } from './buildingStyle'
import { makeRandom } from './forest'
import { nearestOnPolyline, pointInRing, type Point2 } from './resort'
import type { Deck } from './village'

/**
 * People-scale props around the village buildings, as pure data so placement
 * is tested and the bigger ones can be solid: ski racks and benches by the
 * doors of lodges and public buildings, red picnic tables out in the snow in
 * front of the bistro and the saloon (and a snowman near the first of them, as
 * in the base-area video), and woodpiles and propane tanks against the side
 * walls of chalets. `render/scenery/buildingView.ts` draws them into
 * the owning building's dressed mesh, so they cost no extra draw calls and
 * share its distance switch.
 */
export type PropKind = 'rack' | 'bench' | 'table' | 'woodpile' | 'propane' | 'snowman'

export interface VillageProp {
  kind: PropKind
  /** Id of the building it stands by: drawn with that building's cluster. */
  building: string
  /** Footprint centre on the ground, metres. */
  x: number
  z: number
  /** Unit vector along the prop's long side. */
  axis: Point2
  /** Unit vector from the prop's back to its front (away from the wall). */
  facing: Point2
  halfLength: number
  halfWidth: number
  /** Top of the prop above the ground, metres: riders in the air above it clear it. */
  height: number
  /** 0 to 1, for colours and the skis in a rack. */
  seed: number
}

/** Buildings people come and go from: racks and benches at the door, café lights along it. */
export const PUBLIC_BUILDING = /bistro|ticket|saloon|shop|store|cafe|lodge|inn|club|school/i
/** Places to eat outside: picnic tables in the snow. */
const PICNIC = /bistro|saloon|cafe/i
/** Hand-built hero models keep their own dressing. */
const MODELLED = new Set(['Gunbarrel Saloon', 'Apex Mountain Inn'])

const SIZE: Record<PropKind, { halfLength: number; halfWidth: number; height: number }> = {
  rack: { halfLength: 1.35, halfWidth: 0.4, height: 1.75 },
  bench: { halfLength: 0.8, halfWidth: 0.28, height: 0.9 },
  table: { halfLength: 0.9, halfWidth: 0.78, height: 0.85 },
  woodpile: { halfLength: 1.0, halfWidth: 0.3, height: 1.15 },
  propane: { halfLength: 0.62, halfWidth: 0.42, height: 1.0 },
  snowman: { halfLength: 0.5, halfWidth: 0.5, height: 1.75 },
}

/** Picnic tables per bistro or saloon. */
const TABLES = 4
/** Plowed roads are 3.6 m half width with banks out to about 6 m. */
const ROAD_CLEAR = 6.8
/** Lift lines and loading areas, metres (for callers building `avoid`). */
export const LIFT_CLEAR = 9
/** Park lanes, metres from the feature line. */
export const PARK_CLEAR = 14

export function placeVillageProps(
  buildings: Building[],
  roads: Point2[][],
  decks: Deck[],
  options: {
    heightAt?: (x: number, z: number) => number
    /** Lines to keep clear of and by how far, metres: lift lines, park lanes. */
    avoid?: { line: Point2[]; clear: number }[]
    seed?: number
  } = {},
): VillageProp[] {
  const props: VillageProp[] = []
  const random = makeRandom(options.seed ?? 4242)
  const deckRings = decks.map((d) => d.corners)
  const avoid = options.avoid ?? []

  const footprint = (p: { x: number; z: number; axis: Point2; halfLength: number; halfWidth: number }, grow: number): Point2[] => {
    const [ux, uz] = p.axis
    const sx = -uz, sz = ux
    const a = p.halfLength + grow, b = p.halfWidth + grow
    return [
      [p.x - ux * a - sx * b, p.z - uz * a - sz * b],
      [p.x + ux * a - sx * b, p.z + uz * a - sz * b],
      [p.x + ux * a + sx * b, p.z + uz * a + sz * b],
      [p.x - ux * a + sx * b, p.z - uz * a + sz * b],
    ]
  }
  // `foot` is the ground at the wall the prop stands by; `reach` how far it may differ.
  const clear = (p: VillageProp, foot: number, reach: number): boolean => {
    const corners = footprint(p, 0.3)
    const points: Point2[] = [[p.x, p.z], ...corners]
    for (const [x, z] of points) {
      for (const b of buildings) if (pointInRing(x, z, b.ring)) return false
      for (const ring of deckRings) if (pointInRing(x, z, ring)) return false
      for (const road of roads) if (nearestOnPolyline(x, z, road).distanceSq < ROAD_CLEAR ** 2) return false
      for (const { line, clear } of avoid) if (nearestOnPolyline(x, z, line).distanceSq < clear ** 2) return false
    }
    // No overlap with props already placed (bounding circles).
    const r = Math.hypot(p.halfLength, p.halfWidth)
    for (const q of props) if (Math.hypot(q.x - p.x, q.z - p.z) < r + Math.hypot(q.halfLength, q.halfWidth) + 0.4) return false
    // On fairly level ground near the wall's foot, not over a drop or into a bank.
    if (options.heightAt && Number.isFinite(foot)) {
      let low = Infinity
      let high = -Infinity
      for (const [x, z] of points) {
        const h = options.heightAt(x, z)
        if (!Number.isFinite(h)) return false
        low = Math.min(low, h)
        high = Math.max(high, h)
      }
      if (high - low > 0.8 || Math.max(high - foot, foot - low) > reach) return false
    }
    return true
  }
  /**
   * Place a prop by wall `edge`, `at` metres along it, its centre `out` metres
   * from the wall, turned `turn` radians; false when the spot is not clear.
   */
  const tryPlace = (kind: PropKind, home: Building, edge: number, at: number, out: number, turn = 0): boolean => {
    const ring = home.ring
    const [ax, az] = ring[edge]
    const [bx, bz] = ring[(edge + 1) % ring.length]
    const length = Math.hypot(bx - ax, bz - az) || 1
    const ux = (bx - ax) / length, uz = (bz - az) / length
    const [nx, nz] = outwardNormal(ring, edge)
    const c = Math.cos(turn), s = Math.sin(turn)
    const prop: VillageProp = {
      kind,
      building: home.id,
      x: ax + ux * at + nx * out,
      z: az + uz * at + nz * out,
      axis: [ux * c - uz * s, uz * c + ux * s],
      facing: [nx * c - nz * s, nz * c + nx * s],
      ...SIZE[kind],
      seed: random(),
    }
    const foot = options.heightAt?.(ax + ux * at + nx * 0.3, az + uz * at + nz * 0.3) ?? NaN
    if (!clear(prop, foot, kind === 'table' ? 2.5 : 1.0)) return false
    props.push(prop)
    return true
  }
  const wallLength = (ring: Point2[], i: number) => {
    const [ax, az] = ring[i]
    const [bx, bz] = ring[(i + 1) % ring.length]
    return Math.hypot(bx - ax, bz - az)
  }

  let snowmen = 0
  for (const home of buildings) {
    const ring = home.ring
    const door = home.door ?? null
    const modelled = Boolean(home.name && MODELLED.has(home.name))
    const isPublic = Boolean(home.name && PUBLIC_BUILDING.test(home.name))
    if (door && !modelled && (isPublic || home.type === 'lodge')) {
      const length = wallLength(ring, door.edge)
      const doorHalf = home.name && /bistro|shop|store|cafe|ticket/i.test(home.name) ? 1.3 : 0.85
      // Rack on the side with more wall, a bench on the other; either may swap when its side is blocked.
      const left = door.at - doorHalf, right = length - door.at - doorHalf
      const first = right >= left ? 1 : -1
      const sides: number[] = []
      for (const [kind, out] of [['rack', 1.7], ['bench', 0.75]] as [PropKind, number][]) {
        if (kind === 'bench' && !isPublic) continue
        const half = SIZE[kind].halfLength
        let placed = false
        for (const side of kind === 'rack' ? [first, -first] : [-sides[0] || -first, sides[0] || first]) {
          if (placed || sides.includes(side)) continue
          for (const gap of [0.7, 1.5, 2.6]) {
            const at = door.at + side * (doorHalf + gap + half)
            if (at - half < 0.4 || at + half > length - 0.4) continue
            if (tryPlace(kind, home, door.edge, at, out) || tryPlace(kind, home, door.edge, at, out + 0.6)) {
              sides.push(side)
              placed = true
              break
            }
          }
        }
      }
    }
    if (home.name && PICNIC.test(home.name)) {
      // Tables out in the snow, the door wall first, then the longest walls.
      const walls = ring.map((_, i) => i).sort((a, b) => (b === door?.edge ? 1 : 0) - (a === door?.edge ? 1 : 0) || wallLength(ring, b) - wallLength(ring, a))
      let placed = 0
      for (const edge of walls) {
        const length = wallLength(ring, edge)
        if (length < 6) continue
        for (const t of [0.2, 0.5, 0.8, 0.35, 0.65]) {
          if (placed >= TABLES) break
          const at = length * t
          if (door && edge === door.edge && Math.abs(at - door.at) < 2.4) continue
          for (const out of [5.5, 7.5]) {
            if (tryPlace('table', home, edge, at, out, (random() - 0.5) * 0.5)) {
              placed++
              break
            }
          }
        }
        if (placed >= TABLES) break
      }
      // One snowman in the village, off to the side of the tables.
      for (const edge of walls) {
        if (snowmen > 0) break
        const length = wallLength(ring, edge)
        for (const t of [0.1, 0.9, 0.5]) {
          if (door && edge === door.edge && Math.abs(length * t - door.at) < 2.4) continue
          if (tryPlace('snowman', home, edge, length * t, 4.2, (random() - 0.5) * 0.8)) {
            snowmen++
            break
          }
        }
      }
    }
    if (!modelled && (home.type === 'chalet' || (home.type === 'shed' && home.kind !== 'garage'))) {
      // Woodpile and propane against the side or back walls, away from the door and decks.
      const walls = ring
        .map((_, i) => i)
        .filter((i) => i !== door?.edge && wallLength(ring, i) >= 3.2)
        .sort((a, b) => wallLength(ring, b) - wallLength(ring, a))
      const wood = walls[Math.floor(random() * Math.min(2, walls.length))]
      if (wood !== undefined && random() < 0.8) {
        const length = wallLength(ring, wood)
        const half = SIZE.woodpile.halfLength
        const at = half + 0.5 + random() * Math.max(0, length - 2 * half - 1)
        if (!tryPlace('woodpile', home, wood, at, 0.62)) tryPlace('woodpile', home, wood, length - at, 0.62)
      }
      const tankWall = walls.find((i) => i !== wood)
      if (home.type === 'chalet' && tankWall !== undefined && random() < 0.55) {
        const length = wallLength(ring, tankWall)
        const nearStart = random() < 0.5
        if (!tryPlace('propane', home, tankWall, nearStart ? 1.3 : length - 1.3, 1.0)) tryPlace('propane', home, tankWall, nearStart ? length - 1.3 : 1.3, 1.0)
      }
    }
  }
  return props
}

/** A prop's footprint ring, wound like the building rings (positive `signedArea`), for collisions. */
export function propRing(prop: VillageProp): Point2[] {
  const [ux, uz] = prop.axis
  const sx = -uz, sz = ux
  const a = prop.halfLength, b = prop.halfWidth
  return [
    [prop.x - ux * a + sx * b, prop.z - uz * a + sz * b],
    [prop.x + ux * a + sx * b, prop.z + uz * a + sz * b],
    [prop.x + ux * a - sx * b, prop.z + uz * a - sz * b],
    [prop.x - ux * a - sx * b, prop.z - uz * a - sz * b],
  ]
}

export const PROP_NAMES: Record<PropKind, string> = {
  rack: 'Ski rack',
  bench: 'Bench',
  table: 'Picnic table',
  woodpile: 'Woodpile',
  propane: 'Propane tank',
  snowman: 'Snowman',
}
