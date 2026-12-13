/**
 * Park pace: the arcade speed control on a park's run-ins. Coming at a jump,
 * the speed you will have at the lip (coasting from here) is eased toward
 * the middle of that jump's landing window, so a rider who just points it
 * down the main line comes down in the sweet spot every time. Tuck to carry
 * more speed than the assist wants, brake to scrub more. Ahead of a rail or
 * box the speed is eased into the slide window instead.
 *
 * Pure: no DOM, so the park bots in the tests ride with the same assist.
 */
import { routedInput } from '../sim/leftPop'
import { nearestRail, railAt, type Rail, type SkiInput, type SkiState } from '../sim'
import { coastTo, featureAhead, jumpOutcome, lipUnder, popTop, type JumpOutcome, type PlacedFeature } from '../world/park'

/** Share of the gap to the wanted speed closed per second. */
const EASE = 2.4
/** The most the assist adds or takes away, m/s². A gentle pump, not a tow rope. */
const MAX_PUSH = 1.4
const MAX_SCRUB = 4
/**
 * Ahead of a slide: the speed that rides a box or rail cleanly, m/s. 7 until 2026-12-02; the park bot slides
 * the long rail at 13 to 16 m/s without trouble, and 7 left the rail lanes crawling beside the jump lines.
 */
const SLIDE_TARGET = 9
/** Where in a jump's window the assist aims, 0 (slowest) to 1 (fastest). */
const AIM = 0.5
/** Lip speeds this share of the window either side of the aim are left alone. */
const BAND = 0.2
/** The assist works over the last this-many metres to a lip, where the coasting estimate holds. */
const RANGE = 55
/** Never eases a rider below this, m/s: the park keeps you rolling. */
const MIN_ROLL = 4
/** On a run-in the assist holds at least this share of the jump's target speed. */
const HOLD_FLOOR = 0.8
/** At takeoff the lip speed is trimmed to this far inside the window either side. */
const SNAP_INSET = 0.12

export interface PaceCue {
  feature: PlacedFeature
  /** Metres to the lip along the direction of travel. */
  distance: number
  /** Speed at the lip if the rider coasts from here, m/s. */
  predicted: number
  /** The speed the assist is easing the lip speed toward, m/s. */
  target: number
}

/** The next jump ahead and the speed the rider would have at its lip, or null. */
export function paceCue(skier: SkiState, features: PlacedFeature[]): PaceCue | null {
  const travel = Math.hypot(skier.vx, skier.vz)
  if (travel < 1) return null
  const dirX = skier.vx / travel
  const dirZ = skier.vz / travel
  const next = featureAhead(features, skier.x, skier.z, dirX, dirZ, 60)
  const f = next?.feature
  if (!f || !f.lip || !f.window) return null
  const predicted = coastTo(skier.speed, skier.y - f.lip.y, next.distance)
  const [lo, hi] = f.window
  return { feature: f, distance: next.distance, predicted, target: lo + (hi - lo) * AIM }
}

/** A box or rail straight ahead within `range` metres, by its take-on. */
function slideAhead(skier: SkiState, rails: readonly Rail[], range = 30): boolean {
  const travel = Math.hypot(skier.vx, skier.vz)
  if (travel < 1) return false
  const dirX = skier.vx / travel
  const dirZ = skier.vz / travel
  for (const rail of rails) {
    const p = rail.points[0]
    if (!p) continue
    const dx = p.x - skier.x
    const dz = p.z - skier.z
    const ahead = dx * dirX + dz * dirZ
    if (ahead > 0 && ahead < range && Math.abs(-dx * dirZ + dz * dirX) < 2.5) return true
  }
  return false
}

/**
 * Per physics step, on the snow in a park: ease the speed toward what the
 * next feature wants. Changes the skier's velocity along its direction of
 * travel. `strength` 0 turns it off (the cue still shows), 1 is full.
 */
export function stepParkPace(skier: SkiState, input: SkiInput, features: PlacedFeature[], rails: readonly Rail[], dt: number, strength = 1): PaceCue | null {
  if (!skier.grounded || skier.rail || skier.crashed > 0 || strength <= 0) return null
  const cue = paceCue(skier, features)
  let want: number | null = null
  if (cue && cue.distance < RANGE) {
    const [lo, hi] = cue.feature.window!
    const band = (hi - lo) * BAND
    if (cue.predicted < cue.target - band || cue.predicted > cue.target + band) {
      // The current speed that coasts to the target at the lip (v² differs by the same amount all the way down).
      const gain = cue.predicted ** 2 - skier.speed ** 2
      // Never hold the rider far under the jump's own speed: on a steep run-in the takeoff snap trims the rest.
      want = Math.max(MIN_ROLL, cue.target * HOLD_FLOOR, Math.sqrt(Math.max(0, cue.target ** 2 - gain)))
    }
  } else if (cue) return cue
  // Far enough ahead to scrub down to slide speed: a fast rider (Prospector's dogleg, 2026-12-02) sees the rail sooner.
  else if (slideAhead(skier, rails, Math.max(30, (skier.speed ** 2 - SLIDE_TARGET ** 2) / (1.6 * MAX_SCRUB) + 6))) want = SLIDE_TARGET
  if (want === null) return cue
  let change = (want - skier.speed) * EASE * dt
  // The rider's own input wins: a tuck keeps the extra speed, the brake keeps scrubbing.
  const riding = routedInput(skier, input)
  if (change > 0 && riding.brake > 0.1) change = 0
  if (change < 0 && riding.tuck) change = 0
  change = Math.max(-MAX_SCRUB * dt, Math.min(MAX_PUSH * dt, change)) * strength
  const speed = skier.speed + change
  if (speed > 0.5 && skier.speed > 0.5) {
    const scale = speed / skier.speed
    skier.vx *= scale
    skier.vy *= scale
    skier.vz *= scale
    skier.speed = speed
  }
  return cue
}

/** What happened on a jump the assist saw: the feature and where it came down. */
export interface JumpLanding {
  feature: PlacedFeature
  outcome: JumpOutcome
  /** Lip speed as the rider left, m/s (after any snap). */
  lipSpeed: number
}

/**
 * The park assist for one rider. Call `step` after every physics step: it
 * trims the lip speed into the landing window on the step the rider takes
 * off (the arcade part: the jump flies to the sweet spot), notes where a
 * jump came down, and eases the run-in speed for the next step.
 */
export function createParkPace() {
  let flight: { feature: PlacedFeature; lipSpeed: number; at: number; popUp: number } | null = null
  /** Off a rail side hit: the rail the air is steered onto. */
  let sideHit: { rail: Rail; at: number } | null = null
  let wasOnSnow = true
  let landing: JumpLanding | null = null
  let cue: PaceCue | null = null
  return {
    /** The next jump and its predicted lip speed after the last step, if any. */
    get cue() {
      return cue
    },
    reset() {
      flight = null
      sideHit = null
      wasOnSnow = true
      landing = null
      cue = null
    },
    /** The jump that came down since the last call, if any. */
    takeLanding(): JumpLanding | null {
      const done = landing
      landing = null
      return done
    },
    /**
     * `strength`: the speed help (run-in ease and lip trim), 0 to 1. `lineUp`: the halfpipe wall and the
     * rail side hit putting the air back where it belongs, 0 to 1 (with the speed help unless given: the game
     * keeps it on when the speed help is off, so the two can be judged apart, Stu 2026-12-06).
     */
    step(skier: SkiState, input: SkiInput, features: PlacedFeature[], rails: readonly Rail[], dt: number, strength: number, lineUp = strength, trimLip = true): void {
      const onSnow = skier.grounded || Boolean(skier.rail)
      if (wasOnSnow && !onSnow && skier.crashed <= 0) {
        // Anywhere across the lip: the wide tables used to count only within 3.5 m of the middle, so a takeoff
        // toward an edge got no speed trim and no landing call (2026-12-02).
        const feature = lipUnder(features, skier.x, skier.z)
        sideHit = null
        const pipe = lineUp > 0 ? pipeWallAt(features, skier.x, skier.z) : null
        if (pipe) keepAirInPipe(skier, pipe)
        if (feature?.companion) {
          // A rail side hit: no landing window, the air is lined up onto the rail beside it instead.
          const hit = lineUp > 0 ? nearestRail(rails, skier.x, skier.z, SIDE_HIT_REACH) : null
          sideHit = hit ? { rail: hit.rail, at: skier.time } : null
          flight = null
        } else if (feature) {
          // For the pop it took off with: a pop carries further, so a fast one keeps a little less speed.
          const lift = skier.air?.popUp ?? 0
          if (trimLip && strength > 0) snapLipSpeed(skier, feature.window!, strength, popTop(feature, lift))
          flight = { feature, lipSpeed: skier.speed, at: skier.time, popUp: lift }
        } else flight = null
      }
      // A late pop (jump let go just after the lip) lifts the air after that trim: trim it again for the pop.
      const popUp = skier.air?.popUp ?? 0
      // Layout E resolves speed once at the lip. A delayed release adds lift only.
      if (trimLip && !skier.air?.leftPop && flight && !onSnow && strength > 0 && popUp > flight.popUp + 0.05 && skier.time - flight.at < 0.25) {
        flight.popUp = popUp
        snapLipSpeed(skier, flight.feature.window!, strength, popTop(flight.feature, popUp))
        flight.lipSpeed = skier.speed
      }
      if (flight && onSnow) {
        const done = flight
        flight = null
        // A hop off the transition before the lip is not the jump.
        if (skier.crashed <= 0 && !skier.rail && skier.time - done.at >= 0.3) {
          const outcome = jumpOutcome(done.feature, skier.x, skier.z)
          if (outcome) landing = { feature: done.feature, outcome, lipSpeed: done.lipSpeed }
        }
      }
      if (sideHit && (onSnow || skier.crashed > 0 || skier.time - sideHit.at > 2.5)) sideHit = null
      if (sideHit) steerOntoRail(skier, sideHit.rail, dt, lineUp)
      wasOnSnow = onSnow
      cue = stepParkPace(skier, input, features, rails, dt, strength) ?? (onSnow ? paceCue(skier, features) : null)
    },
  }
}

/** The halfpipe whose wall (past the flat bottom) is under (x, z), if any. */
function pipeWallAt(features: PlacedFeature[], x: number, z: number): PlacedFeature | null {
  for (const f of features) {
    if (f.spec.kind !== 'halfpipe') continue
    const u = (x - f.x) * f.dirX + (z - f.z) * f.dirZ
    const v = -(x - f.x) * f.dirZ + (z - f.z) * f.dirX
    if (u >= 0 && u <= f.footprint && Math.abs(v) > (f.spec.width ?? 15) / 2 && Math.abs(v) < f.halfWidth) return f
  }
  return null
}

/**
 * Off a halfpipe wall the air goes straight up, as off a vertical lip: the
 * speed across the pipe is set to a little back toward the middle, so the
 * rider comes down on the same wall instead of out onto the deck.
 */
function keepAirInPipe(skier: SkiState, pipe: PlacedFeature): void {
  const rightX = -pipe.dirZ
  const rightZ = pipe.dirX
  const v = -(skier.x - pipe.x) * pipe.dirZ + (skier.z - pipe.z) * pipe.dirX
  const across = skier.vx * rightX + skier.vz * rightZ
  const want = -Math.sign(v) * 0.8
  skier.vx += rightX * (want - across)
  skier.vz += rightZ * (want - across)
  skier.speed = Math.hypot(skier.vx, skier.vy, skier.vz)
}

/** A side hit counts for a rail whose line passes within this many metres of its lip. */
const SIDE_HIT_REACH = 6
/** The most the side-hit assist moves you sideways, m/s. */
const SIDE_HIT_MAX = 4
/** Maximum lateral correction, m/s². */
const SIDE_HIT_ACCEL = 5
/** Correct only near misses, measured across the rail at the predicted touchdown, m. */
const SIDE_HIT_MISS = 2.2

/**
 * In the air off a rail side hit (Stu, 2026-12-02: miss the start of the long
 * rail and get back on it): ease small corrections into a line the rider is already
 * setting on approach. Keep a line headed away from the rail or outside its reach.
 */
export function steerOntoRail(skier: SkiState, rail: Rail, dt: number, strength = 1): void {
  const here = nearestRail([rail], skier.x, skier.z, SIDE_HIT_REACH)
  if (!here) return
  const { tangent } = here
  const th = Math.hypot(tangent.x, tangent.z) || 1
  const tx = tangent.x / th
  const tz = tangent.z / th
  const grade = tangent.y / th
  // Fall the ballistic air forward to the first moment it is coming down through the rail's top.
  const vAlong = skier.vx * tx + skier.vz * tz
  let t = 0
  for (; t < 2.5; t += 1 / 60) {
    const y = skier.y + skier.vy * t - 0.5 * 9.81 * t * t
    const top = here.top + grade * vAlong * t
    if (skier.vy - 9.81 * t < 0 && y <= top) break
  }
  if (t >= 2.5 || t < 1 / 30) return
  // Signed distance across the rail (to the right of its direction), and the speed across that closes it in time.
  const point = railAt(rail, here.s).point
  const rightX = -tz
  const rightZ = tx
  const offsetRight = (skier.x - point.x) * rightX + (skier.z - point.z) * rightZ
  const want = Math.max(-SIDE_HIT_MAX, Math.min(SIDE_HIT_MAX, -offsetRight / t))
  const now = skier.vx * rightX + skier.vz * rightZ
  if (now * offsetRight >= 0 || Math.abs(offsetRight + now * t) > SIDE_HIT_MISS) return
  const maxChange = SIDE_HIT_ACCEL * dt
  const change = Math.max(-maxChange, Math.min(maxChange, want - now)) * strength
  skier.vx += rightX * change
  skier.vz += rightZ * change
}

/**
 * Scale the velocity (keeping the launch angle) so the speed sits inside the window. `top` caps
 * the window's top for a rider who popped (`popTop`): a pop carries further.
 */
export function snapLipSpeed(skier: SkiState, [lo, hi]: [number, number], strength = 1, top = Infinity): void {
  const inset = (hi - lo) * SNAP_INSET
  const clamped = Math.min(Math.min(hi, top) - inset, Math.max(lo + inset, skier.speed))
  const speed = skier.speed + (clamped - skier.speed) * strength
  if (skier.speed < 0.5 || Math.abs(speed - skier.speed) < 1e-3) return
  const scale = speed / skier.speed
  skier.vx *= scale
  skier.vy *= scale
  skier.vz *= scale
  skier.speed = speed
}
