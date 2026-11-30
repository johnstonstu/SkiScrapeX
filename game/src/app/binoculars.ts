/**
 * Binoculars on the backcountry: look across the mountain, aim at a start or any open patch of
 * snow, and drop in there. This file is the part with no screen or Three.js in it: where the aim
 * lands on the snow, which starts it snaps to, and whether a spot is safe to stand on.
 *
 * Frame: x east, z down the map (the mountain falls toward +z), y up. A heading of 0 faces +z.
 */

export interface DropTarget {
  id: string
  name: string
  x: number
  z: number
  heading: number
  /** Found by looking right at it; left out when flicking between starts. */
  hidden: boolean
}

/** A step on the mountain the rider must not stand on or just below (a cliff, a lip, a pillow drop). */
export interface Hazard {
  x: number
  z: number
  width: number
  /** How far uphill of the lip the block reaches. */
  depth: number
  height: number
}

export interface LookGround {
  width: number
  depth: number
  heightAt(x: number, z: number): number
  /** A tree trunk within `radius` m of this point. */
  treeAt?(x: number, z: number, radius: number): boolean
  hazards: readonly Hazard[]
  /** Round places to keep out of: built hits and the park lane, with what to say. */
  keepClear?: readonly { x: number; z: number; r: number; reason: string }[]
  /** What this part of the mountain is called (the zone down the main line), for the card. */
  placeName?(x: number, z: number): string | null
}

export type Vec3 = { x: number; y: number; z: number }

export type SpotCheck =
  | { ok: true; slopeDeg: number; heading: number }
  | { ok: false; reason: string }

export type Pick =
  | { kind: 'start'; target: DropTarget; x: number; z: number; heading: number; distance: number }
  | { kind: 'spot'; x: number; z: number; heading: number; distance: number; slopeDeg: number; moved: boolean }
  | { kind: 'none'; reason: string; x: number | null; z: number | null; distance: number | null }

/** Snow flatter than this holds a standing rider still; steeper than this is a rock face. */
export const SPOT_PITCH = { min: 8, max: 47 }
/** How far the glasses reach, metres: the whole mountain from the hut. */
export const LOOK_RANGE = 6500
/** Keep this far in from the map edge (the apron beyond it is not the mountain). */
const EDGE = 60
/** A start within this many metres of the aim point on the snow snaps the reticle to it. */
const SNAP_GROUND = 45
/** How far round a bad spot to look for a good one, metres. */
const SEARCH = 36

const toDeg = 180 / Math.PI

/** Where the aim ray first meets the snow, marching then halving the last step. */
export function castToSnow(eye: Vec3, dir: Vec3, heightAt: (x: number, z: number) => number, range = LOOK_RANGE, bounds?: { width: number; depth: number }): Vec3 | null {
  const length = Math.hypot(dir.x, dir.y, dir.z) || 1
  const dx = dir.x / length, dy = dir.y / length, dz = dir.z / length
  const above = (t: number) => eye.y + dy * t - heightAt(eye.x + dx * t, eye.z + dz * t)
  let t0 = 0
  let t = 0.5
  while (t <= range) {
    const x = eye.x + dx * t
    const z = eye.z + dz * t
    if (bounds && (x < 0 || z < 0 || x > bounds.width || z > bounds.depth)) return null
    if (above(t) <= 0) {
      let lo = t0, hi = t
      for (let i = 0; i < 24; i++) {
        const mid = (lo + hi) / 2
        if (above(mid) > 0) lo = mid
        else hi = mid
      }
      return { x: eye.x + dx * hi, y: eye.y + dy * hi, z: eye.z + dz * hi }
    }
    t0 = t
    // Fine steps near the eye, longer ones far out (one grid cell per step by about 40 m).
    t += Math.min(5, 0.5 + t * 0.12)
  }
  return null
}

/** Pitch and fall-line heading of the snow at a point, from a 5 m cross. */
export function fallLine(heightAt: (x: number, z: number) => number, x: number, z: number, d = 5): { slopeDeg: number; heading: number } {
  const gx = (heightAt(x + d, z) - heightAt(x - d, z)) / (2 * d)
  const gz = (heightAt(x, z + d) - heightAt(x, z - d)) / (2 * d)
  const grade = Math.hypot(gx, gz)
  // Downhill is minus the gradient; heading 0 faces +z and grows to the skier's right (toward -x).
  const heading = grade > 1e-6 ? Math.atan2(gx, -gz) : 0
  return { slopeDeg: Math.atan(grade) * toDeg, heading }
}

/** Whether a rider can be put down here and ride away, and which way the snow falls. */
export function checkSpot(ground: LookGround, x: number, z: number): SpotCheck {
  if (x < EDGE || z < EDGE || x > ground.width - EDGE || z > ground.depth - EDGE) return { ok: false, reason: 'Off the mountain' }
  for (const hazard of ground.hazards) {
    const side = Math.abs(x - hazard.x) - hazard.width / 2
    // From the back of the block to well past its landing.
    const up = hazard.z - hazard.depth - 8
    const down = hazard.z + 10 + hazard.height * 2.5
    if (side < 8 && z > up && z < down) return { ok: false, reason: 'Too close to a drop' }
  }
  for (const place of ground.keepClear ?? []) {
    if ((x - place.x) ** 2 + (z - place.z) ** 2 < place.r * place.r) return { ok: false, reason: place.reason }
  }
  const { slopeDeg, heading } = fallLine(ground.heightAt, x, z)
  if (slopeDeg < SPOT_PITCH.min) return { ok: false, reason: 'Too flat to drop in' }
  if (slopeDeg > SPOT_PITCH.max) return { ok: false, reason: 'Too steep: rock' }
  // Room to stand and room to ride away: no trunk underfoot or in the first few metres down the fall line.
  if (ground.treeAt) {
    const sx = -Math.sin(heading), sz = Math.cos(heading)
    for (const ahead of [0, 6, 12, 18, 24]) {
      if (ground.treeAt(x + sx * ahead, z + sz * ahead, ahead ? 2.5 : 3.5)) return { ok: false, reason: 'In the trees' }
    }
  }
  return { ok: true, slopeDeg, heading }
}

/** The closest safe spot to (x, z) within `radius` m, rings outward; null when there is none. */
export function nearestSafe(ground: LookGround, x: number, z: number, radius = SEARCH): { x: number; z: number; slopeDeg: number; heading: number } | null {
  const here = checkSpot(ground, x, z)
  if (here.ok) return { x, z, slopeDeg: here.slopeDeg, heading: here.heading }
  for (let r = 6; r <= radius; r += 6) {
    const count = Math.max(8, Math.round((2 * Math.PI * r) / 6))
    let best: { x: number; z: number; slopeDeg: number; heading: number } | null = null
    let bestScore = Infinity
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2
      const px = x + Math.cos(a) * r
      const pz = z + Math.sin(a) * r
      const check = checkSpot(ground, px, pz)
      if (!check.ok) continue
      // Prefer the ring's spot nearest a riding pitch of about 30 degrees.
      const score = Math.abs(check.slopeDeg - 30)
      if (score < bestScore) {
        bestScore = score
        best = { x: px, z: pz, slopeDeg: check.slopeDeg, heading: check.heading }
      }
    }
    if (best) return best
  }
  return null
}

/** Angle between the aim and the line from the eye to a point, radians. */
function offAim(eye: Vec3, dir: Vec3, x: number, y: number, z: number): number {
  const tx = x - eye.x, ty = y - eye.y, tz = z - eye.z
  const tl = Math.hypot(tx, ty, tz) || 1
  const dl = Math.hypot(dir.x, dir.y, dir.z) || 1
  const cos = (tx * dir.x + ty * dir.y + tz * dir.z) / (tl * dl)
  return Math.acos(Math.max(-1, Math.min(1, cos)))
}

/**
 * What the reticle is on. A start snaps when the aim passes within a share of the view of it (so a start
 * behind a ridge can still be picked), or when the aim lands on the snow near it. Hidden starts only snap
 * from the snow, when they are in sight. Otherwise the aim point on the snow, moved to the nearest safe spot.
 */
export function pickTarget(eye: Vec3, dir: Vec3, fovRad: number, targets: readonly DropTarget[], ground: LookGround, prefer: string | null = null): Pick {
  const hit = castToSnow(eye, dir, ground.heightAt, LOOK_RANGE, ground)
  const snapAngle = Math.max(0.006, fovRad * 0.05)
  let best: DropTarget | null = null
  let bestScore = Infinity
  for (const target of targets) {
    const ty = ground.heightAt(target.x, target.z) + 2
    // Not the start you are standing on.
    if (Math.hypot(target.x - eye.x, target.z - eye.z) < 25) continue
    // A start just flicked to holds the reticle more loosely, so a glide that stops a hair short still lands on it.
    const angle = offAim(eye, dir, target.x, ty, target.z) * (target.id === prefer ? 0.25 : 1)
    const onSnow = hit ? Math.hypot(hit.x - target.x, hit.z - target.z) : Infinity
    const near = onSnow < SNAP_GROUND
    if (!near && (target.hidden || angle > snapAngle)) continue
    const score = near ? onSnow / SNAP_GROUND * snapAngle * 0.5 : angle
    if (score < bestScore) {
      bestScore = score
      best = target
    }
  }
  if (best) {
    return { kind: 'start', target: best, x: best.x, z: best.z, heading: best.heading, distance: Math.hypot(best.x - eye.x, best.z - eye.z) }
  }
  if (!hit) return { kind: 'none', reason: 'Nothing to drop onto', x: null, z: null, distance: null }
  const distance = Math.hypot(hit.x - eye.x, hit.z - eye.z)
  if (distance < 30) return { kind: 'none', reason: 'Too close: look further out', x: hit.x, z: hit.z, distance }
  const spot = nearestSafe(ground, hit.x, hit.z)
  if (!spot) {
    const why = checkSpot(ground, hit.x, hit.z)
    return { kind: 'none', reason: why.ok ? 'Nowhere safe here' : why.reason, x: hit.x, z: hit.z, distance }
  }
  const moved = Math.hypot(spot.x - hit.x, spot.z - hit.z) > 1
  return { kind: 'spot', x: spot.x, z: spot.z, heading: spot.heading, distance: Math.hypot(spot.x - eye.x, spot.z - eye.z), slopeDeg: spot.slopeDeg, moved }
}

/**
 * The next start round from the current aim, flicking right (+1) or left (-1). Bearings use the
 * compass of the map: yaw 0 looks down +z, positive yaw turns toward -x (the skier's right).
 */
export function nextTarget(eye: Vec3, yaw: number, way: 1 | -1, targets: readonly DropTarget[], current: string | null): DropTarget | null {
  const listed = targets.filter((t) => !t.hidden && Math.hypot(t.x - eye.x, t.z - eye.z) >= 25)
  if (!listed.length) return null
  const turn = (t: DropTarget) => {
    // How far the aim must swing to the right (+) to face this start, -pi..pi.
    const bearing = Math.atan2(-(t.x - eye.x), t.z - eye.z)
    let d = bearing - yaw
    while (d > Math.PI) d -= Math.PI * 2
    while (d < -Math.PI) d += Math.PI * 2
    return d
  }
  // Starts in order round the circle from the aim, in the direction asked; the current one goes last.
  const ordered = listed
    .map((t) => ({ t, d: turn(t) * way }))
    .map(({ t, d }) => ({ t, d: t.id === current ? Math.PI * 4 : d <= 0.002 ? d + Math.PI * 2 : d }))
    .sort((a, b) => a.d - b.d)
  return ordered[0].t
}

/** Yaw and pitch that look from the eye at a point. */
export function aimAt(eye: Vec3, x: number, y: number, z: number): { yaw: number; pitch: number } {
  const dx = x - eye.x, dz = z - eye.z
  return { yaw: Math.atan2(-dx, dz), pitch: Math.atan2(y - eye.y, Math.hypot(dx, dz)) }
}

/** The look direction for a yaw and pitch (same convention as `aimAt`). */
export function aimDir(yaw: number, pitch: number): Vec3 {
  const c = Math.cos(pitch)
  return { x: -Math.sin(yaw) * c, y: Math.sin(pitch), z: Math.cos(yaw) * c }
}

/** "1.4 km" or "380 m". */
export function formatDistance(metres: number): string {
  return metres >= 1000 ? `${(metres / 1000).toFixed(1)} km` : `${Math.round(metres / 10) * 10} m`
}
