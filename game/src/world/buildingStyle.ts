import type { Building } from './buildings'
import { makeRandom } from './forest'
import { nearestOnPolyline, pointInRing, type Point2 } from './resort'

/**
 * How each village building is dressed: wall cladding, window pattern, roof
 * extras and where its front door is. Pure data, so the choices are tested;
 * `render/scenery/buildingView.ts` turns them into geometry and shader codes.
 *
 * The types follow the 2023 trail map's base-area photo: timber chalets with
 * steep snow-loaded roofs among the trees, three- and four-storey lodges with
 * dormers and balconies at the base, townhouse rows, and small board sheds.
 */
export type BuildingType = 'chalet' | 'lodge' | 'terrace' | 'shed' | 'civic'

/** Wall cladding, as the shader reads it. */
export const SIDING = { stucco: 0, lap: 1, batten: 2, log: 3 } as const
/** Window pattern, as the shader reads it. */
export const WINDOWS = { none: 0, chalet: 1, lodge: 2, shop: 3, shed: 4, garage: 5 } as const

/** Roof pitch by type, degrees: steep chalets shed snow, big lodges carry it. */
export const ROOF_PITCH_DEGREES: Record<BuildingType, number> = { chalet: 40, lodge: 32, terrace: 34, shed: 26, civic: 30 }
/** Storey height used to lay out window rows, metres. */
export const STOREY = 2.9

export interface BuildingStyle {
  siding: number
  windows: number
  /** Darker lower storey (stone or stained timber) under the main wall colour. */
  twoTone: boolean
  chimneys: number
  dormers: boolean
  balconies: boolean
  /** Icicles per metre of eave, about. */
  icicles: number
  /** Door colour index (shader palette). */
  door: number
  /** 0 to 1 per building, for window and colour variation. */
  seed: number
}

/** Public buildings at the base get shop fronts on the ground floor. */
const SHOPS = /bistro|ticket|saloon|shop|store|cafe|lodge|inn/i

export function buildingType(kind: string, area: number, levels: number, name: string | null): BuildingType {
  if (name && /fire hall/i.test(name)) return 'civic'
  if (name && /shack|carpet|shed/i.test(name)) return 'shed'
  if (kind === 'service' || kind === 'shed' || kind === 'garage' || kind === 'hut' || area < 45) return 'shed'
  if (kind === 'terrace') return 'terrace'
  if (kind === 'apartments' || kind === 'hotel' || area > 420 || levels >= 3) return 'lodge'
  if (name && SHOPS.test(name)) return 'lodge'
  return 'chalet'
}

export function styleFor(building: Building): BuildingStyle {
  const random = makeRandom(hash(building.id) ^ 0x5bd1e995)
  const roll = random()
  const type = building.type
  const shop = Boolean(building.name && SHOPS.test(building.name))
  let siding: number = SIDING.lap
  if (type === 'chalet') siding = roll < 0.28 ? SIDING.log : roll < 0.66 ? SIDING.batten : SIDING.lap
  else if (type === 'lodge') siding = roll < 0.45 ? SIDING.lap : roll < 0.8 ? SIDING.batten : SIDING.stucco
  else if (type === 'terrace') siding = roll < 0.5 ? SIDING.batten : SIDING.lap
  else if (type === 'shed') siding = roll < 0.7 ? SIDING.batten : SIDING.log
  const windows =
    type === 'shed' ? WINDOWS.shed : type === 'civic' ? WINDOWS.garage : shop ? WINDOWS.shop : type === 'chalet' ? WINDOWS.chalet : WINDOWS.lodge
  const storeys = (building.eaves - building.base) / STOREY
  return {
    siding,
    windows,
    twoTone: type !== 'shed' && siding !== SIDING.log && random() < (type === 'chalet' ? 0.3 : 0.5),
    chimneys: type === 'chalet' ? 1 : type === 'lodge' && building.roof ? (random() < 0.5 ? 2 : 1) : type === 'terrace' ? 2 : 0,
    dormers: (type === 'lodge' || type === 'terrace') && storeys >= 2,
    balconies: (type === 'lodge' || type === 'terrace') && storeys >= 2.2,
    icicles: type === 'shed' ? 1.2 : 1.8,
    door: Math.floor(random() * 4),
    seed: random(),
  }
}

/**
 * The ring moved `distance` metres inward (negative: outward), with mitred
 * corners capped at three times the distance. Null when the offset ring
 * folds over itself (a wing narrower than twice the distance), so callers can
 * try a smaller distance.
 */
export function offsetRing(ring: Point2[], distance: number): Point2[] | null {
  const n = ring.length
  if (n < 3) return null
  const area = ringArea(ring)
  // Inward normal of edge (a, b) for a ring of this winding.
  const sign = area > 0 ? 1 : -1
  const normals: Point2[] = []
  for (let i = 0; i < n; i++) {
    const [ax, az] = ring[i]
    const [bx, bz] = ring[(i + 1) % n]
    const length = Math.hypot(bx - ax, bz - az)
    if (length < 1e-6) return null
    normals.push([(-(bz - az) / length) * sign, ((bx - ax) / length) * sign])
  }
  const out: Point2[] = []
  for (let i = 0; i < n; i++) {
    const n1 = normals[(i + n - 1) % n]
    const n2 = normals[i]
    let mx = n1[0] + n2[0]
    let mz = n1[1] + n2[1]
    const ml = Math.hypot(mx, mz)
    if (ml < 1e-6) return null
    mx /= ml
    mz /= ml
    const cos = mx * n2[0] + mz * n2[1]
    const reach = Math.min(Math.abs(distance) * 3, distance / Math.max(cos, 0.2))
    const along = distance >= 0 ? reach : -Math.min(Math.abs(distance) * 3, -distance / Math.max(cos, 0.2))
    out.push([ring[i][0] + mx * along, ring[i][1] + mz * along])
  }
  // Every edge must keep its direction and some length; an inset ring must stay inside.
  for (let i = 0; i < n; i++) {
    const [ax, az] = ring[i]
    const [bx, bz] = ring[(i + 1) % n]
    const [cx, cz] = out[i]
    const [dx, dz] = out[(i + 1) % n]
    if ((bx - ax) * (dx - cx) + (bz - az) * (dz - cz) <= 0) return null
    if (Math.hypot(dx - cx, dz - cz) < 0.15) return null
    if (distance > 0 && !pointInRing(cx, cz, ring)) return null
  }
  if (selfIntersects(out)) return null
  return out
}

/** Signed shoelace area in the x, z plane (the sign depends on winding only). */
export function ringArea(ring: Point2[]): number {
  let sum = 0
  for (let i = 0; i < ring.length; i++) {
    const [ax, az] = ring[i]
    const [bx, bz] = ring[(i + 1) % ring.length]
    sum += ax * bz - bx * az
  }
  return sum / 2
}

function selfIntersects(ring: Point2[]): boolean {
  const n = ring.length
  for (let i = 0; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n]
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue
      const c = ring[j], d = ring[(j + 1) % n]
      if (segmentsCross(a, b, c, d)) return true
    }
  }
  return false
}

function segmentsCross(a: Point2, b: Point2, c: Point2, d: Point2): boolean {
  const o = (p: Point2, q: Point2, r: Point2) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
  const d1 = o(c, d, a), d2 = o(c, d, b), d3 = o(a, b, c), d4 = o(a, b, d)
  return d1 * d2 < 0 && d3 * d4 < 0
}

/** Outward unit normal of edge i (away from the footprint's inside). */
export function outwardNormal(ring: Point2[], i: number): Point2 {
  const [ax, az] = ring[i]
  const [bx, bz] = ring[(i + 1) % ring.length]
  const length = Math.hypot(bx - ax, bz - az) || 1
  let nx = (bz - az) / length
  let nz = -(bx - ax) / length
  // Probe just off the middle of the edge; flip when that lands inside.
  if (pointInRing((ax + bx) / 2 + nx * 0.05, (az + bz) / 2 + nz * 0.05, ring)) {
    nx = -nx
    nz = -nz
  }
  return [nx, nz]
}

export interface Entrance {
  /** Wall (ring edge) index. */
  edge: number
  /** Metres along that wall from its first corner to the middle of the door. */
  at: number
}

/**
 * The front door of each building: the wall that looks most toward the nearest
 * road (the street side), at least 2.4 m long, the door 30 to 70% along it and
 * clear of the corners. Without a road nearby the longest wall gets it.
 */
export function placeEntrance(building: Building, roads: Point2[][]): Entrance | null {
  const ring = building.ring
  const random = makeRandom(hash(building.id) ^ 0x2f6b)
  let best: Entrance | null = null
  let bestScore = -Infinity
  for (let i = 0; i < ring.length; i++) {
    const [ax, az] = ring[i]
    const [bx, bz] = ring[(i + 1) % ring.length]
    const length = Math.hypot(bx - ax, bz - az)
    if (length < 2.4) continue
    const [nx, nz] = outwardNormal(ring, i)
    const mx = (ax + bx) / 2, mz = (az + bz) / 2
    let toward = 0
    let nearest = Infinity
    for (const road of roads) {
      const hit = nearestOnPolyline(mx, mz, road)
      if (hit.distanceSq < nearest) nearest = hit.distanceSq
    }
    if (nearest < 120 * 120) {
      // Direction to the road: step along the normal and see if the road gets closer.
      let closer = Infinity
      for (const road of roads) closer = Math.min(closer, nearestOnPolyline(mx + nx * 4, mz + nz * 4, road).distanceSq)
      toward = (Math.sqrt(nearest) - Math.sqrt(closer)) / 4
    }
    const score = toward * 2 + Math.min(length, 14) * 0.04
    if (score > bestScore) {
      bestScore = score
      const margin = Math.min(1.1, length / 2)
      const at = Math.max(margin, Math.min(length - margin, length * (0.3 + random() * 0.4)))
      best = { edge: i, at }
    }
  }
  return best
}

/** Townhouse units along a wall: one door each, about 7 m wide. */
export function terraceUnits(length: number): number {
  return Math.max(1, Math.round(length / 7))
}

function hash(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return h >>> 0
}
