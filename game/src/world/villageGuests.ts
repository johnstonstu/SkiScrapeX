import type { Building } from './buildings'
import { nearestOnPolyline, pointInRing, type Lift } from './resort'
import type { Village } from './village'
import { propRing, type VillageProp } from './villageProps'

/** Local +Z runs from the first point toward the terminal or the end of the walk. */
export interface GuestLane {
  name: string
  x: number
  z: number
  yaw: number
  length: number
  queue: boolean
}

type Ground = (x: number, z: number) => number

/** Keep paths in open snow, including on Low where some obstacles are invisible. */
export function guestLanes(village: Village, buildings: Building[], props: VillageProp[], lifts: Lift[], ground: Ground) {
  const obstacles = [...buildings.map(b => b.ring), ...village.decks.map(d => d.corners), ...props.map(propRing)]
    .map(ring => ({ ring, edge: [...ring, ring[0]], radius: Math.max(...ring.map(([x,z]) => Math.hypot(x-ring[0][0], z-ring[0][1]))) }))
  function clear(x: number, z: number, margin: number) {
    for (const { ring, edge, radius } of obstacles) {
      if ((x-ring[0][0]) ** 2 + (z-ring[0][1]) ** 2 > (radius + margin) ** 2) continue
      if (pointInRing(x, z, ring) || nearestOnPolyline(x, z, edge).distanceSq < margin ** 2) return false
    }
    return !village.cars.some(c => (x-c.x) ** 2 + (z-c.z) ** 2 < (3 + margin) ** 2)
  }

  const lanes: GuestLane[] = []
  for (const deck of village.decks) {
    if (!deck.patio) continue
    const [a,, c, d] = deck.corners
    const length = Math.hypot(c[0]-d[0], c[1]-d[1])
    const yaw = Math.atan2(c[0]-d[0], c[1]-d[1])
    const depth = Math.hypot(d[0]-a[0], d[1]-a[1])
    const before = lanes.length
    for (const offset of [1.7, 3.15, 4.6, 6.05, 7.5, 8.95]) {
      if (lanes.length - before === 3 || (offset > 4.6 && lanes.length > before)) break
      const x = d[0] + offset * (d[0]-a[0]) / depth
      const z = d[1] + offset * (d[1]-a[1]) / depth
      const path = longestWalk(x, z, yaw, length, ground, clear)
      if (path) lanes.push({ ...path, name: deck.venue ?? '', yaw, queue: false })
    }
  }
  for (const lift of lifts) {
    if (lift.type !== 'chair_lift' && lift.type !== 't-bar') continue
    const line = queueLane(lift, ground, clear)
    if (line) lanes.push(line)
  }
  return lanes
}

type Clear = (x: number, z: number, margin: number) => boolean

function longestWalk(x: number, z: number, yaw: number, span: number, ground: Ground, clear: Clear) {
  const dx = Math.sin(yaw), dz = Math.cos(yaw)
  let start = -3, best = 0, length = 0
  let last = ground(x + dx * start, z + dz * start)
  for (let s = start; s <= span + 3; s += 0.5) {
    const px = x + dx * s, pz = z + dz * s
    const y = ground(px, pz)
    if (Math.abs(y - last) > 0.14 || !clear(px, pz, 0.85)) start = s + 0.5
    if (s - start > length) {
      best = start
      length = s - start
    }
    last = y
  }
  return length >= 6 ? { x: x + dx * best, z: z + dz * best, length } : null
}

/** Feed from the side, keeping the last eight metres open for the player. */
function queueLane(lift: Lift, ground: Ground, clear: Clear) {
  const [x, z] = lift.bottom
  const axis = Math.atan2(lift.top[0]-x, lift.top[1]-z)
  let lane: GuestLane | undefined
  let best = Infinity
  for (const side of [1, -1]) {
    const yaw = axis + side * Math.PI / 2
    const dx = Math.sin(yaw), dz = Math.cos(yaw)
    for (const shift of [0, -4, 4]) {
      const px = x - dx * 19 + dz * shift, pz = z - dz * 19 - dx * shift
      let cost = Math.abs(shift) * 0.01
      for (let step = 0; step <= 11; step++) {
        const u = px + dx * step, v = pz + dz * step
        if (!clear(u, v, 2)) { cost = Infinity; break }
        cost += Math.abs(ground(u, v) - ground(u + dx, v + dz))
          + Math.abs(ground(u + dz, v - dx) - ground(u - dz, v + dx))
      }
      if (cost >= best) continue
      best = cost
      lane = { name: lift.name, x: px, z: pz, yaw, length: 11, queue: true }
    }
  }
  return lane
}
