import { PHYSICS } from './constants'
import { nearestRail, railAt, railLength, type Rail, type RailHit } from './rails'
import type { SampleTerrain } from './slopes'
import { clamp, dot, moveTowardZero, projectOnPlane, wrapAngle, type Vec3 } from './vec'
import { LEGS, POSE_NAMES, POSE_STYLE, type LegPose } from './legs'

/**
 * Freestyle: pop, air rotation, grabs, landing grades and rails.
 * Model and starting values from game/research/ski-physics-and-freestyle.md
 * (POWDER LINE, SnowGlider and Bord techniques reimplemented; equivalent fall
 * height from McNeil and Hubbard). No code is copied from those projects.
 */
import { FEEL, type Feel } from './feel'

export const FREESTYLE = {
  /** Pop speed along the surface normal at zero and full charge, m/s. Full charge on the flat is about a 0.3 m ollie. */
  popMin: 1.0,
  popMax: 2.4,
  /**
   * Popping while a ramp is already lifting you adds less: the legs cannot
   * extend much faster than the lip is pushing up. The pop is scaled by
   * 1 - rise / popRampSpeed, but never below popRampMin.
   */
  popRampSpeed: 5,
  popRampMin: 0.35,
  /** Seconds to reach full crouch charge. */
  chargeTime: 0.4,
  spinRateMax: 7.9,
  /** Spin rate (rad/s) past which pitch corks the spin instead of flipping. */
  corkSpinRate: 3,
  /** Cork tilt rates in and out, per second. */
  corkIn: 2.6,
  corkOut: 2.2,
  spinAccel: 14,
  flipRateMax: 5.7,
  flipAccel: 10,
  /** A flip let go further round than this (radians) finishes itself to the next upright. */
  flipFinishFrom: 0.35,
  /** ...opening out to stop it this hard, rad/s²: a flip at full rate let go 45° short of upright still stops on it. */
  flipBrake: 22,
  /** Rotation authority in the air without pre-wind (0..1). */
  airAuthority: 0.6,
  /** In the last this-many seconds before landing, rotation snaps to a landable angle. */
  assistWindow: 0.6,
  /** Equivalent fall height limits, metres: perfect, clean, sketchy. */
  efhPerfect: 1.0,
  efhClean: 2.4,
  efhSketchy: 5.5,
  /**
   * Extra EFH headroom when the skis are nearly upright and pointed with travel.
   * Big park landings often sit above `efhSketchy` even when the body looks fine.
   */
  efhUprightBonus: 1.7,
  /** Rail capture: horizontal reach beyond half width, vertical window around the top. */
  railReach: 0.75,
  railBelow: -0.28,
  railAbove: 0.55,
  railMaxRise: 1.05,
  railAlignDeg: 42,
  railFriction: 0.06,
  boxFriction: 0.04,
  /** Balance is an unstable pendulum: b'' = λ² b − c b' + K·steer + noise. */
  balanceLambda: 1.9,
  balanceDamping: 1.0,
  balanceGain: 8,
  /**
   * Rail entry and balance feel, by control feel: regular controls are the forgiving 'arcade',
   * steer + body the touchier 'sim'. Stu, 2026-12-02: "you just clunk right onto the middle of
   * it, no matter what you go to it from"; you should "find your balance point pretty easily".
   * See `RAIL_FEEL`.
   */
  /** Rail presses: pitch past this for `pressDelay` s starts one. */
  pressThreshold: 0.5,
  pressDelay: 0.15,
  /** A press narrows the support: the unstable balance term is scaled by this. */
  pressInstability: 1.3,
  boxPressInstability: 1.15,
  /** Points per metre pressed, counting only presses held this long. */
  pressPointsPerMetre: 40,
  pressMinTime: 0.3,
  /** Curvature takeoff: leave the snow when moving away from the next surface faster than this, m/s. */
  takeoffNormalSpeed: 1.5,
  /**
   * Mogul takeoffs: the most speed off the slope under the bumps (m/s) a launch keeps, the
   * rest soaked up by the legs. Riding up a bump face at 50 to 65 km/h used to throw the rider
   * off at up to 8 m/s, a 3 m, 1.6 s air (Stu, 2026-11-29: "once in a while... a really big,
   * huge pop"). A pop keeps a full pop's worth on top of a crest's.
   */
  mogulCrestAway: 1.4,
  mogulPopAway: 3.0,
  crashTime: 1.6,
  /**
   * Hop 180: letting go of jump with a direction held on plain snow spins exactly half a turn,
   * timed to the landing, so a rider who ended up switch can hop back round (and a forward
   * rider can hop to switch). Stu, 2026-11-28: riding out of switch "needs to be a little bit
   * easier, more forgiving... press jump with a right or left direction and pop you 180".
   * All guesses, tune in play.
   *
   * The pop is at least `hop180Pop` m/s (about 0.4 s of air), the spin is done `hop180Early`
   * seconds before touchdown and never turns faster than `hop180RateMax` rad/s. If the snow
   * comes up early (a bump, a steep roll), the rest of the turn is pivoted on the snow at that
   * rate (`SkiState.pivot`) instead of landing sideways.
   */
  hop180Pop: 1.9,
  hop180Early: 0.07,
  hop180RateMax: 11,
  /** Only short airs: a takeoff predicted to fly longer than this is a jump, and spins by hand as before, seconds. */
  hop180MaxAir: 0.75,
  /** From forward the crouch must be held to this charge first (about 0.16 s), so a tapped ollie mid-turn stays an ollie. Out of switch any tap will do. */
  hop180SwitchCharge: 0.4,
  /** A direction let go this far (0..1, decaying) before the pop still counts, and one pressed within `hop180Late` seconds after it. */
  hop180Windup: 0.1,
  hop180Late: 0.12,
  /** Flat score, under the combo's `COMBO_MIN_POINTS` so hops cannot farm a multiplier. */
  hop180Points: 60,
  /**
   * Rail pops. Stu, 2026-12-01: "press A to jump off the rail and then turn forwards again",
   * switch-ups mid-rail, and "2 pretzel 2" (270 on, pretzel 270 out). A pop on a rail comes
   * back down on it while there is rail left under you (a switch-up) and on the snow when
   * there is not (an exit). Its spin is a whole number of quarter turns paced to the catch
   * or the touchdown, as the hop 180 is: back on a rail any quarter is a stop, on the snow
   * only the ones lined up with travel. With no direction a slide turns the short way to
   * forward, so riding or popping off sideways no longer lands sideways. All guesses, tune
   * in play.
   */
  /** The stick past this while crouched (jump held) winds up a rail spin that way. */
  railWindupSteer: 0.5,
  /**
   * The stick held that way this long while crouched (seconds) goes one stop further: 270 on,
   * a swap, a 270 out. Only the crouch counts: a player steering in the air toward forward
   * after a pop keeps the short turn instead of being carried on round to switch.
   */
  railWindupFull: 0.18,
  /** A wind-up let go of for this long no longer counts, seconds. */
  railWindupForget: 0.25,
  /** Crouched on a rail, a stick pushed past `railWindupSteer` balances only this much beyond it. */
  railCrouchBalance: 0.3,
  /** Rail spins turn no faster than this (rad/s) and finish this long before the catch or touchdown (s). */
  railSpinRateMax: 14,
  railSpinEarly: 0.06,
  /** With no wind-up, a direction pushed this soon after the pop still picks the spin, seconds. */
  railLate: 0.12,
  /** A pop within this many metres of where a rail was caught is still the spin on. */
  railOnGrace: 1.2,
  /** Crouched within this many metres of a rail's start and lined up with it, the stick winds up instead of steering. */
  railTakeOnReach: 4,
  /** Rail trick points: each quarter of a spin on or out of 180 or more, a 90 switch-up, a 180 swap; a pretzel out scores this much more. */
  railQuarterPoints: 120,
  railSwitchUpPoints: 200,
  railSwapPoints: 350,
  railPretzelBonus: 1.25,
} as const

/**
 * How a rail meets you and holds you, per control feel.
 * - `lean`: balance at the catch per unit of offset from the centreline (1 = the edge of the reach).
 *   Caught right of the rail's line, the body is still out to the right and starts tipping that way.
 * - `drift`: balance rate (1/s) per m/s of speed across the rail at the catch: momentum carries on over it.
 * - `maxLean`, `maxRate`: caps on that kick, so an entry is a lean to save, never a fall.
 * - `settle`: seconds (time constant) for the skis to slide from where they met the rail onto its top.
 * - `well`, `hold`: the balance point. Within `well` of the middle the tipping is weaker, down to
 *   (1 - hold) of it at dead centre, and better damped (`wellDamping`), so once there it sits.
 * - `steerIn`: seconds over which the stick grows to full say over the balance after the catch;
 *   the steer that lined you up does not throw you straight off.
 * - `exitDrift`: m/s sideways a ride off the end carries per unit of lean (pops get half).
 */
export interface RailFeel {
  lean: number
  drift: number
  maxLean: number
  maxRate: number
  settle: number
  well: number
  hold: number
  wellDamping: number
  steerIn: number
  exitDrift: number
}

export const RAIL_FEEL: Record<'arcade' | 'sim', RailFeel> = {
  arcade: { lean: 0.3, drift: 0.18, maxLean: 0.4, maxRate: 0.75, settle: 0.09, well: 0.22, hold: 0.75, wellDamping: 2.2, steerIn: 0.2, exitDrift: 1.1 },
  sim: { lean: 0.5, drift: 0.38, maxLean: 0.6, maxRate: 1.5, settle: 0.07, well: 0.12, hold: 0.5, wellDamping: 1.2, steerIn: 0, exitDrift: 1.5 },
}

export type GrabKind = 'mute' | 'safety' | 'japan' | 'tail' | 'nose' | 'critical' | 'truck'
export type LandingGrade = 'perfect' | 'clean' | 'sketchy' | 'crash'

export interface TrickEvent {
  /** Increments on every event so the game can tell new ones apart. */
  seq: number
  /** `snow`: a press or butter on the snow (two-stick skis), a small flat score like a hop 180. */
  kind: 'air' | 'rail' | 'snow'
  name: string
  points: number
  grade: LandingGrade
  efh: number
  airTime: number
  spinDeg: number
  flips: number
  grab: GrabKind | null
  grabTime: number
  switchLanding: boolean
  railMetres: number
  /** A hop 180 on plain snow: a small flat score that neither builds nor holds a combo. */
  hop?: boolean
  /** A rail trick that ended falling off the side. */
  slipped?: boolean
}

export interface AirState {
  time: number
  spin: number
  spinRate: number
  flip: number
  flipRate: number
  grab: GrabKind | null
  grabTime: number
  /** Seconds until the predicted landing, or Infinity. */
  timeToLand: number
  predictedFrom: number
  /** 0..1 tilt of the spin axis: a cork. Signed by the stick (forward or back). */
  cork: number
  /** Seconds spent with the axis tilted past halfway. */
  corkTime: number
  /** Hop 180: the spin this air is turning to (plus or minus pi), or 0 for an ordinary air. */
  quick?: number
  /** Hop 180: a direction pressed just after this pop may still start one. */
  quickArmed?: boolean
  /** `quick` is a rail spin: paced to the predicted catch or touchdown, never cancelled for a long air. */
  quickRail?: boolean
  /** A pop onto, along or off a rail. */
  rail?: RailAir
  /** Left the snow crouched without popping (a take-on's lip): the charge, so a release a beat later still pops onto the rail. */
  coyote?: number
  /** Two-stick skis: seconds each leg pose was held this air. */
  poses?: Partial<Record<LegPose, number>>
  /** Two-stick skis: a pose is held right now (landing in one is like landing in a grab). */
  posing?: boolean
  /** Two-stick skis: said before the trick's name, such as "Nollie" or "Nose Butter". */
  prefix?: string
  /** Two-stick skis: points brought from the snow (a butter popped into the air), kept unless it ends in a crash. */
  bonus?: number
  /** Two-stick skis: the butter's swing on the snow before the pop, signed radians, named with the spin. */
  snowSpin?: number
}

/** An air that starts on a rail or is aimed at one. */
export interface RailAir {
  /** 'on': popped from the snow onto a rail. 'pop': popped from a rail. 'off': rode or slipped off one. */
  kind: 'on' | 'pop' | 'off'
  /** The rail ridden off ('off' never catches it again). */
  from: Rail | null
  /** Predicted to come down on a rail (a switch-up or spin on) rather than on the snow. */
  catches: boolean
  /** The wound-up direction (-1, 0, 1) and whether it was held long enough while crouched to go one stop further. */
  dir: number
  full: boolean
  /** The skis' heading relative to travel at the pop, radians. */
  rel: number
  /** Counts as the spin onto the rail. */
  spinOn: boolean
  /** Coming down on a rail: the air time (from the pop) by which it must be caught. */
  last: number
  /** With no wind-up, a direction pushed after the stick has been near the middle still picks the spin. */
  lateArmed: boolean
}

export interface RailState {
  rail: Rail
  s: number
  /** Signed speed along the rail tangent, m/s. */
  vs: number
  /** -1..1 balance; past ±1 the skier falls off. */
  balance: number
  balanceRate: number
  style: '5050' | 'slide'
  /** Heading relative to the rail tangent, kept while sliding. */
  headingOffset: number
  entrySpeed: number
  metres: number
  /** Nose or tail press, from pitch held on the rail (rider-relative, so it holds when switch). */
  press: RailPress
  /** Seconds the current press has been held. */
  pressTime: number
  /** Seconds the pitch has been past the threshold toward a new press. */
  pressCharge: number
  /** False while pitch held from before the rail is still down (Down is also the brake). */
  pressArmed: boolean
  /** Total seconds and metres spent in each press, for the trick name and points. */
  noseTime: number
  tailTime: number
  pressMetres: number
  /** Caught out of a real air (a pop or a spin on), not rolled onto off the take-on. */
  fromAir?: boolean
  /** Seconds on this rail since the catch. */
  age?: number
  /** Where the skis still are from the rail's top, world metres: eases to zero after the catch. */
  settle?: Vec3
}

export type RailPress = 'none' | 'nose' | 'tail'

/**
 * A whole rail trick, from the first catch to the landing on the snow: the spin on, any
 * switch-ups and the spin out. It is named and scored once, when the skis land, so a
 * 270 out counts and an exit that bails does not.
 */
export interface RailLine {
  rail: Rail
  /** Spin onto the rail in quarter turns, signed (positive to the skier's right). */
  on: number
  /** The first position on the rail. */
  style: RailState['style']
  /** Switch-ups along the rail: each turn in quarters (signed), and for a 180 which way it faced first (frontswap faces downhill). */
  ups: { turn: number; side: 'front' | 'back' | null }[]
  /** Sign of the last turn onto or along the rail, for a pretzel out. */
  lastTurn: number
  metres: number
  pressMetres: number
  noseTime: number
  tailTime: number
  slid: boolean
  fell: boolean
}

export function newRailLine(ride: RailState, on = 0): RailLine {
  return {
    rail: ride.rail,
    on,
    style: ride.style,
    ups: [],
    lastTurn: Math.sign(on),
    metres: 0,
    pressMetres: 0,
    noseTime: 0,
    tailTime: 0,
    slid: ride.style === 'slide',
    fell: false,
  }
}

/** Add one ride along the rail (from a catch until the skis leave it) to the line. */
export function foldRailRide(line: RailLine, ride: RailState): void {
  line.metres += ride.metres
  line.pressMetres += ride.pressMetres
  line.noseTime += ride.noseTime
  line.tailTime += ride.tailTime
  if (ride.style === 'slide') line.slid = true
}

/** Quarter turns from forward: 0 forward, 1 skis turned right, 2 switch, 3 turned left. */
export function quarterOf(rel: number): number {
  return ((Math.round(rel / (Math.PI / 2)) % 4) + 4) % 4
}

/**
 * The spin (radians from the pop, signed: positive to the skier's right) for a pop onto,
 * along or off a rail, from skis `rel` radians off the direction of travel at the pop. Coming
 * down on a rail (`catches`) every quarter is a stop, and a spin onto one (`spinOn`) stops in
 * a slide, 90 or 270. On the snow only the stops lined up with travel will do. With a
 * direction the first stop that way is taken, the next one with a full wind-up. With none, a
 * slide turns the short way to forward and a 50-50 stays as it is. `done` radians of it are
 * already turned with `timeLeft` seconds to go; a stop that cannot be reached in time falls
 * back to the one before it.
 */
export function railSpinTarget(rel: number, dir: number, full: boolean, catches: boolean, spinOn: boolean, timeLeft: number, done = 0): number {
  const quarter = Math.PI / 2
  const q0 = quarterOf(rel)
  // How far the skis are past their nearest quarter: every stop lines up exactly.
  const residual = wrapAngle(rel - q0 * quarter)
  const home = q0 === 1 ? -1 : q0 === 3 ? 1 : 0
  const budget = Math.max(timeLeft - FREESTYLE.railSpinEarly, 0.05) * FREESTYLE.railSpinRateMax
  if (dir !== 0) {
    const stops: number[] = []
    for (let k = 1; k <= 4 && stops.length < 2; k++) {
      const odd = (q0 + k) % 2 === 1
      if (catches ? !spinOn || odd : !odd) stops.push(dir * k)
    }
    for (let i = full ? 1 : 0; i >= 0; i--) {
      const spin = stops[i] * quarter - residual
      if (Math.abs(spin - done) <= budget) return spin
    }
  }
  // No direction, or no time for one: a spin onto a rail lands as it faces, anything else goes home.
  return spinOn && catches ? 0 : home * quarter - residual
}

/** The press held longest along a rail line, if it lasted long enough to count. */
function linePress(line: RailLine): RailPress {
  const best = Math.max(line.noseTime, line.tailTime)
  if (best < FREESTYLE.pressMinTime) return 'none'
  return line.noseTime >= line.tailTime ? 'nose' : 'tail'
}

/** A spin out the other way to the last turn onto or along the rail. */
function isPretzel(line: RailLine, out: number): boolean {
  return Math.abs(out) >= 2 && line.lastTurn !== 0 && Math.sign(out) === -line.lastTurn
}

/**
 * "50-50 Rail", "Nose Press Slide Box", "270 On Slide Rail, Frontswap, Pretzel 270 Out" or,
 * for 270 on and a pretzel 270 out with nothing between, "2 Pretzel 2 Rail". `out` is the spin
 * off the end in quarter turns; `landedSwitch` whether it came down switch.
 */
export function railLineName(line: RailLine, out = 0, landedSwitch = false): string {
  const kind = line.rail.kind === 'box' ? 'Box' : 'Rail'
  const on = Math.abs(line.on)
  const quarters = Math.abs(out)
  const pretzel = isPretzel(line, out)
  const slipped = line.fell ? ' (slipped off)' : ''
  if (on === 3 && quarters === 3 && pretzel && !line.ups.length) return `2 Pretzel 2 ${kind}${slipped}`
  const press = linePress(line)
  const parts = [`${on >= 2 ? `${on * 90} On ` : ''}${press === 'nose' ? 'Nose Press ' : press === 'tail' ? 'Tail Press ' : ''}${line.style === 'slide' ? 'Slide' : '50-50'} ${kind}`]
  for (const up of line.ups) parts.push(Math.abs(up.turn) >= 2 ? (up.side === 'front' ? 'Frontswap' : up.side === 'back' ? 'Backswap' : '180 Switch-Up') : 'Switch-Up')
  if (quarters >= 2) parts.push(`${pretzel ? 'Pretzel ' : ''}${quarters * 90} Out`)
  else if (quarters === 1 && landedSwitch) parts.push('Out to Switch')
  return parts.join(', ') + slipped
}

/** Points for a rail line: length, slides and presses as before, plus spins on, switch-ups and spins out. */
export function railLinePoints(line: RailLine, out = 0, landedSwitch = false): number {
  const { railQuarterPoints: quarterPts, railSwitchUpPoints, railSwapPoints, railPretzelBonus, pressPointsPerMetre } = FREESTYLE
  let points = 150 + 60 * line.metres + (line.slid ? 100 : 0) + pressPointsPerMetre * line.pressMetres
  const on = Math.abs(line.on)
  if (on >= 2) points += quarterPts * on
  for (const up of line.ups) points += Math.abs(up.turn) >= 2 ? railSwapPoints : railSwitchUpPoints
  const quarters = Math.abs(out)
  if (quarters >= 2) points += quarterPts * quarters * (isPretzel(line, out) ? railPretzelBonus : 1)
  else if (quarters === 1 && landedSwitch) points += quarterPts / 2
  return Math.round(points * (line.fell ? 0.3 : 1))
}

/**
 * Where a rail can catch a rider dropping onto it: within reach of the rail, coming down
 * (not rising relative to the rail) to within a few centimetres of its top, travelling
 * along it, and inside its ends. `skip` is a rail that may not catch them.
 */
export function railCatchAt(rails: readonly Rail[], position: Vec3, velocity: Vec3, skip: Rail | null = null, above = 0.04): RailHit | null {
  const hit = nearestRail(skip ? rails.filter((r) => r !== skip) : rails, position.x, position.z, FREESTYLE.railReach)
  if (!hit) return null
  const dy = position.y - hit.top
  if (dy < FREESTYLE.railBelow || dy > above) return null
  const vAlong = dot(velocity, hit.tangent)
  if (velocity.y - vAlong * hit.tangent.y > 0) return null
  if (hit.s < 0.1 || hit.s > railLength(hit.rail) - 0.25) return null
  const tangentHeading = Math.atan2(-hit.tangent.x, hit.tangent.z)
  const travelOff = Math.abs(wrapAngle(Math.atan2(-velocity.x, velocity.z) - tangentHeading))
  const align = (FREESTYLE.railAlignDeg * Math.PI) / 180
  if (travelOff > align && Math.PI - travelOff > align) return null
  return hit
}

/** The rails passing within `reach` metres (horizontally) of (x, z). */
export function railsWithin(rails: readonly Rail[], x: number, z: number, reach: number): readonly Rail[] {
  return rails.length ? rails.filter((rail) => nearestRail([rail], x, z, reach) !== null) : rails
}

/**
 * The rails with some of their length straight ahead of a rider at (x, z) travelling (vx, vz):
 * within `reach` metres along the line of travel and close beside it. A pop toward a
 * kicker, with the jib lane off to one side, has none.
 */
export function railsAhead(rails: readonly Rail[], x: number, z: number, vx: number, vz: number, reach: number): readonly Rail[] {
  const speed = Math.hypot(vx, vz)
  if (speed < 0.5) return []
  const ux = vx / speed
  const uz = vz / speed
  const beside = FREESTYLE.railReach + 1
  return rails.filter((rail) =>
    rail.points.some((p) => {
      const along = (p.x - x) * ux + (p.z - z) * uz
      return along > 0 && along < reach && Math.abs((p.z - z) * ux - (p.x - x) * uz) < beside
    }),
  )
}

/**
 * A rail or box starting just ahead and lined up with travel: on its take-on, where a
 * crouched rider's stick winds up a spin onto it rather than steering off the line.
 */
export function railStartAhead(rails: readonly Rail[], position: Vec3, velocity: Vec3): boolean {
  const speed = Math.hypot(velocity.x, velocity.z)
  if (speed < 1) return false
  const ux = velocity.x / speed
  const uz = velocity.z / speed
  const align = Math.cos((FREESTYLE.railAlignDeg * Math.PI) / 180)
  for (const rail of rails) {
    const a = rail.points[0]
    const b = rail.points[1]
    const dx = a.x - position.x
    const dz = a.z - position.z
    const ahead = dx * ux + dz * uz
    if (ahead < -0.5 || ahead > FREESTYLE.railTakeOnReach) continue
    const tx = b.x - a.x
    const tz = b.z - a.z
    const length = Math.hypot(tx, tz)
    if (length < 1e-6 || (tx * ux + tz * uz) / length < align) continue
    if (Math.abs(dz * tx - dx * tz) / length <= FREESTYLE.railReach + 0.5) return true
  }
  return false
}

/**
 * Where a pop onto, along or off a rail comes down: on the first rail it drops back onto
 * (`railCatchAt`) or on the snow. For a rail, `first` is when the skis first meet its top and
 * `time` the last moment it can still be caught (before they drop below the top or run off
 * its end), so a late spin has all the air there is. On the snow both are the touchdown.
 * Gravity only; `skip` is a rail that cannot catch it.
 */
export function predictRailAir(
  rails: readonly Rail[],
  position: Vec3,
  velocity: Vec3,
  sampleTerrain: SampleTerrain,
  skip: Rail | null = null,
  horizon = 1.6,
  step = 1 / 120,
): { time: number; first: number; rail: Rail | null } {
  let { x, y, z } = position
  let vy = velocity.y
  const near = railsWithin(rails, x, z, Math.hypot(velocity.x, velocity.z) * horizon + FREESTYLE.railReach + 1)
  let caught: Rail | null = null
  let first = 0
  let last = 0
  for (let t = step; t <= horizon; t += step) {
    x += velocity.x * step
    z += velocity.z * step
    vy -= PHYSICS.gravity * step
    y += vy * step
    const hit = near.length ? railCatchAt(near, { x, y, z }, { x: velocity.x, y: vy, z: velocity.z }, skip) : null
    if (hit && (!caught || hit.rail === caught)) {
      if (!caught) first = t
      caught = hit.rail
      last = t
      continue
    }
    if (caught) break
    const ground = sampleTerrain(x, z)
    if (!ground || y <= ground.height) return { time: t, first: t, rail: null }
  }
  return caught ? { time: Math.max(step, last - step), first, rail: caught } : { time: horizon, first: horizon, rail: null }
}

/** Fresh press fields for a new rail. `armed` is false when pitch is already held. */
export function newPressState(armed: boolean): Pick<RailState, 'press' | 'pressTime' | 'pressCharge' | 'pressArmed' | 'noseTime' | 'tailTime' | 'pressMetres'> {
  return { press: 'none', pressTime: 0, pressCharge: 0, pressArmed: armed, noseTime: 0, tailTime: 0, pressMetres: 0 }
}

export function newAir(windup: number): AirState {
  return {
    time: 0,
    spin: 0,
    spinRate: windup * FREESTYLE.spinRateMax,
    flip: 0,
    flipRate: 0,
    grab: null,
    grabTime: 0,
    timeToLand: Infinity,
    predictedFrom: 0,
    cork: 0,
    corkTime: 0,
    quick: 0,
    quickArmed: false,
  }
}

/** Rotate in the air toward the stick, with a landing snap assist near touchdown. */
export function stepRotation(
  air: AirState,
  input: { steer: number; pitch: number; grab: boolean; grabKind?: GrabKind; momentum?: boolean; feel?: Feel },
  dt: number,
  assist: boolean,
): number {
  air.time += dt
  const feel = input.feel ?? FEEL.sim
  const authority = Math.abs(air.spinRate) > 0.5 ? 1 : feel.airAuthority
  // Two-stick skis: a spin keeps its momentum with the stick let go; the stick only speeds it up or slows it.
  // Pulled straight back or pushed straight forward is asking for a flip, so the spin eases off as it
  // does on one stick: a little spin carried off the lip must not turn every flip into a cork.
  const coasting = input.momentum && Math.abs(input.steer) < 0.05 && Math.abs(input.pitch) < 0.05
  const spinTarget = coasting ? air.spinRate : input.steer * FREESTYLE.spinRateMax * authority
  // Pitch during an established spin tilts the spin axis (a cork) instead of
  // starting a flip. Letting go brings the axis back level for the landing.
  const spinning = Math.abs(air.spinRate) > FREESTYLE.corkSpinRate
  // Two-stick skis: a cork is the stick held on the diagonal. Straight back or forward is a flip even
  // out of a thrown spin, which then eases off.
  const flipOnly = Boolean(input.momentum) && Math.abs(input.steer) < 0.05
  const corking = spinning && !flipOnly && Math.abs(input.pitch) > 0.4 && Math.abs(air.flip) < 0.3
  const corkTarget = corking ? Math.sign(input.pitch) : 0
  air.cork = approach(air.cork, corkTarget, (corking ? FREESTYLE.corkIn : FREESTYLE.corkOut) * dt)
  if (Math.abs(air.cork) > 0.5) air.corkTime += dt
  let flipAccel: number = FREESTYLE.flipAccel * feel.rotationAccel
  let flipTarget = corking || (Math.abs(air.cork) > 0.05 && !flipOnly) ? 0 : input.pitch * FREESTYLE.flipRateMax
  // Let go mid-flip, it carries on round to the next upright and settles there (or eases back, let go
  // in the first quarter), rather than hanging where it was left or coasting past and rocking back.
  if (Math.abs(input.pitch) < 0.05 && !corking && Math.abs(air.cork) <= 0.05 && Math.abs(air.flip) > FREESTYLE.flipFinishFrom) {
    const left = nearestMultiple(air.flip, Math.PI * 2, air.flipRate) - air.flip
    flipTarget = Math.abs(left) < 0.02 ? 0 : Math.sign(left) * Math.min(FREESTYLE.flipRateMax, Math.sqrt(2 * FREESTYLE.flipBrake * Math.abs(left)) * 0.85)
    flipAccel = FREESTYLE.flipBrake
  }
  air.spinRate = approach(air.spinRate, spinTarget, FREESTYLE.spinAccel * feel.rotationAccel * dt)
  air.flipRate = approach(air.flipRate, flipTarget, flipAccel * dt)

  // A hop that turns out to be a real jump is spun by hand, as any other air.
  if (air.quick && !air.quickRail && air.time <= dt && air.timeToLand > FREESTYLE.hop180MaxAir) air.quick = 0
  const quick = air.quick ?? 0
  const hop180 = quick !== 0
  if (hop180) {
    // Half a turn (or a rail spin's quarters), paced to be round just before the skis touch; the stick is not needed.
    const early = air.quickRail ? FREESTYLE.railSpinEarly : FREESTYLE.hop180Early
    const rateMax = air.quickRail ? FREESTYLE.railSpinRateMax : FREESTYLE.hop180RateMax
    const left = Math.max(air.timeToLand - early, 0.03)
    air.spinRate = clamp((quick - air.spin) / left, -rateMax, rateMax)
  }
  if (assist && air.timeToLand < feel.assistWindow) {
    const left = Math.max(air.timeToLand, 0.05)
    const spinGoal = nearestMultiple(air.spin, Math.PI, air.spinRate)
    const flipGoal = nearestMultiple(air.flip, Math.PI * 2, air.flipRate)
    if (!hop180) air.spinRate = clamp((spinGoal - air.spin) / left, -FREESTYLE.spinRateMax * 1.2, FREESTYLE.spinRateMax * 1.2)
    air.flipRate = clamp((flipGoal - air.flip) / left, -FREESTYLE.flipRateMax * 1.2, FREESTYLE.flipRateMax * 1.2)
    air.cork = approach(air.cork, 0, (Math.abs(air.cork) / left) * dt * 1.2)
  }
  const dSpin = air.spinRate * dt
  air.spin += dSpin
  air.flip += air.flipRate * dt
  air.timeToLand -= dt

  if (input.grab) {
    // A second hand joining a grab makes it a truck driver.
    if (!air.grab || (input.grabKind === 'truck' && air.grab !== 'truck')) air.grab = input.grabKind ?? 'mute'
    air.grabTime += dt
  } else if (air.grab && air.grabTime < 0.15) {
    // A tap shorter than this does not count as a grab.
    air.grab = null
    air.grabTime = 0
  }
  return dSpin
}

/** Ballistic look-ahead for the assist and the camera. Returns seconds to touchdown or Infinity. */
export function predictLanding(
  position: Vec3,
  velocity: Vec3,
  sampleTerrain: SampleTerrain,
  horizon = 3,
  step = 0.04,
): number {
  let { x, y, z } = position
  let vy = velocity.y
  for (let t = step; t <= horizon; t += step) {
    x += velocity.x * step
    z += velocity.z * step
    vy -= PHYSICS.gravity * step
    y += vy * step
    const ground = sampleTerrain(x, z)
    if (!ground) return Infinity
    if (y <= ground.height) return t
  }
  return Infinity
}

export interface LandingResult {
  grade: LandingGrade
  efh: number
  spinErrDeg: number
  flipErrDeg: number
  switchLanding: boolean
  /** Multiply tangential speed by this. */
  keep: number
}

/**
 * Grade a touchdown from the equivalent fall height (normal impact), how far
 * the skis are from the direction of travel (switch allowed) and how far the
 * body is from upright.
 */
export function gradeLanding(
  velocity: Vec3,
  normal: Vec3,
  heading: number,
  air: AirState,
  grabHeld: boolean,
  feel: Feel = FEEL.sim,
): LandingResult {
  const vn = dot(velocity, normal)
  const efh = (vn * vn) / (2 * PHYSICS.gravity)
  const slack = feel.landingSlack
  const tangent = projectOnPlane(velocity, normal)
  const travel = Math.atan2(-tangent.x, tangent.z)
  const misalign = Math.abs(wrapAngle(heading - travel))
  const switchLanding = misalign > Math.PI / 2
  const spinErr = switchLanding ? Math.PI - misalign : misalign
  // Landing still corked is landing off-axis.
  const flipErr = Math.abs(wrapAngle(air.flip)) + Math.abs(air.cork) * (70 * Math.PI) / 180
  const spinErrDeg = (spinErr * 180) / Math.PI
  const flipErrDeg = (flipErr * 180) / Math.PI
  const speed = Math.hypot(tangent.x, tangent.y, tangent.z)
  const slow = speed < 2
  // Nearly upright and lined up with travel: allow a much bigger drop before a bail.
  const upright = flipErrDeg < 18 * slack && spinErrDeg < 28 * slack
  const efhCleanLimit = FREESTYLE.efhClean * slack * (upright ? 1.2 : 1)
  const efhSketchyLimit = FREESTYLE.efhSketchy * slack * (upright ? FREESTYLE.efhUprightBonus : 1)

  let grade: LandingGrade
  if ((spinErrDeg < 10 * slack || slow) && flipErrDeg < 12 * slack && efh < FREESTYLE.efhPerfect * slack && !grabHeld) grade = 'perfect'
  else if ((spinErrDeg < 20 * slack || slow) && flipErrDeg < 25 * slack && efh < efhCleanLimit) grade = 'clean'
  else if ((spinErrDeg < 55 * slack || slow) && flipErrDeg < 60 * slack && efh < efhSketchyLimit && !(grabHeld && flipErrDeg > 35 * slack)) grade = 'sketchy'
  // Stomp: skis look landable but the drop is huge — scrub hard, do not wipe out.
  else if (upright && !grabHeld && efh < FREESTYLE.efhSketchy * slack * FREESTYLE.efhUprightBonus * 1.15) grade = 'sketchy'
  else grade = 'crash'

  const keep =
    grade === 'perfect'
      ? 1.03
      : grade === 'clean'
        ? 1
        : grade === 'sketchy'
          ? 1 - (0.12 + 0.22 * Math.min(1, efh / 5)) * feel.sketchyScrub
          : 0
  return { grade, efh, spinErrDeg, flipErrDeg, switchLanding, keep }
}

/** Trick name such as "Switch 540 Mute" or "Backflip Japan"; two-stick skis add a leg pose ("360 Daffy") and a takeoff ("Nollie 360"). */
export function trickName(spin: number, flip: number, grab: GrabKind | null, switchTakeoff: boolean, corkTime = 0, pose: LegPose | null = null, prefix = ''): string {
  const spinDeg = Math.round(Math.abs(spin) / Math.PI) * 180
  const flips = Math.round(Math.abs(flip) / (Math.PI * 2))
  const parts: string[] = []
  if (switchTakeoff) parts.push('Switch')
  if (prefix) parts.push(prefix)
  const cork = corkLevel(spinDeg, corkTime)
  if (cork) parts.push(cork === 2 ? 'Double Cork' : 'Cork')
  if (flips > 0) {
    const count = flips === 1 ? '' : flips === 2 ? 'Double ' : flips === 3 ? 'Triple ' : `${flips}x `
    parts.push(`${count}${flip > 0 ? 'Front' : 'Back'}flip`)
  }
  if (spinDeg > 0) parts.push(String(spinDeg))
  if (pose) parts.push(POSE_NAMES[pose])
  if (grab) parts.push(GRAB_NAMES[grab])
  if (!parts.length || (parts.length === 1 && (switchTakeoff || prefix)) || (parts.length === 2 && switchTakeoff && prefix)) parts.push('Air')
  return parts.join(' ')
}

/** Two-stick skis: the leg pose held longest this air, if held long enough to count. */
export function heldPose(air: AirState): { pose: LegPose; time: number } | null {
  let best: { pose: LegPose; time: number } | null = null
  for (const [pose, time] of Object.entries(air.poses ?? {}) as [LegPose, number][]) {
    if (time >= LEGS.poseMinTime && (!best || time > best.time)) best = { pose, time }
  }
  return best
}

export const GRAB_NAMES: Record<GrabKind, string> = {
  mute: 'Mute',
  safety: 'Safety',
  japan: 'Japan',
  tail: 'Tail Grab',
  nose: 'Nose Grab',
  critical: 'Critical',
  truck: 'Truck Driver',
}

/** Harder or more stylish grabs score a little more per second held. */
export const GRAB_STYLE: Record<GrabKind, number> = { mute: 1, safety: 1, tail: 1, nose: 1.1, japan: 1.15, critical: 1.15, truck: 1.3 }

const GRADE_FACTOR: Record<LandingGrade, number> = { perfect: 1.25, clean: 1, sketchy: 0.5, crash: 0 }

/** 0 no cork, 1 cork (540+ held off-axis 0.25 s), 2 double cork (1080+ held 0.7 s). */
export function corkLevel(spinDeg: number, corkTime: number): 0 | 1 | 2 {
  if (spinDeg >= 1080 && corkTime >= 0.7) return 2
  if (spinDeg >= 540 && corkTime >= 0.25) return 1
  return 0
}

export function trickPoints(air: AirState, grade: LandingGrade): number {
  const spinHalf = Math.round(Math.abs(air.spin) / Math.PI)
  const flips = Math.round(Math.abs(air.flip) / (Math.PI * 2))
  const pose = heldPose(air)
  const posePoints = pose ? LEGS.posePoints * Math.min(pose.time, 2) * POSE_STYLE[pose.pose] : 0
  const base = 120 * air.time + 280 * spinHalf + 900 * flips + 320 * Math.min(air.grabTime, 2) * (air.grab ? GRAB_STYLE[air.grab] : 1) + posePoints
  const cork = corkLevel(Math.round(Math.abs(air.spin) / Math.PI) * 180, air.corkTime)
  return Math.round(base * GRADE_FACTOR[grade] * (cork === 2 ? 1.7 : cork === 1 ? 1.35 : 1))
}

/** Snap onto a rail if position, height, vertical speed and direction all fit. */
export function tryCaptureRail(
  rails: readonly Rail[],
  position: Vec3,
  velocity: Vec3,
  heading: number,
): RailState | null {
  if (!rails.length) return null
  const hit = nearestRail(rails, position.x, position.z, FREESTYLE.railReach)
  if (!hit) return null
  const dy = position.y - hit.top
  if (dy < FREESTYLE.railBelow || dy > FREESTYLE.railAbove) return null
  const vAlong = dot(velocity, hit.tangent)
  const riseRelative = velocity.y - vAlong * hit.tangent.y
  if (riseRelative > FREESTYLE.railMaxRise) return null
  const horizontal = Math.hypot(velocity.x, velocity.z)
  if (horizontal < 1) return null
  const tangentHeading = Math.atan2(-hit.tangent.x, hit.tangent.z)
  const travel = Math.atan2(-velocity.x, velocity.z)
  const travelOff = Math.abs(wrapAngle(travel - tangentHeading))
  const align = (FREESTYLE.railAlignDeg * Math.PI) / 180
  if (travelOff > align && Math.PI - travelOff > align) return null
  return captureRail(hit, velocity, heading)
}

/** The rail ride that starts at `hit` for skis on `heading`: along the rail (50-50) or across it (slide), either way round. */
export function captureRail(hit: RailHit, velocity: Vec3, heading: number): RailState {
  const align = (FREESTYLE.railAlignDeg * Math.PI) / 180
  const vAlong = dot(velocity, hit.tangent)
  const tangentHeading = Math.atan2(-hit.tangent.x, hit.tangent.z)
  const skiOff = wrapAngle(heading - tangentHeading)
  const along = Math.min(Math.abs(skiOff), Math.PI - Math.abs(skiOff))
  const style: RailState['style'] = along < align ? '5050' : Math.abs(along - Math.PI / 2) < align ? 'slide' : '5050'
  const headingOffset =
    style === '5050' ? (Math.abs(skiOff) < Math.PI / 2 ? 0 : Math.PI) : Math.sign(skiOff || 1) * (Math.PI / 2)
  return {
    rail: hit.rail,
    s: hit.s,
    vs: vAlong,
    balance: 0,
    balanceRate: 0,
    style,
    headingOffset,
    entrySpeed: Math.abs(vAlong),
    metres: 0,
    ...newPressState(true),
  }
}

/**
 * Meet the rail the way you came at it: an offset from its line starts a lean that way, speed
 * across it a tip the way you were going, and the skis slide onto its top instead of snapping
 * there. `position` is where the catch happened, `velocity` the speed before it.
 */
export function enterRail(rail: RailState, position: Vec3, velocity: Vec3, feel: RailFeel): void {
  const { point, tangent } = railAt(rail.rail, rail.s)
  const th = Math.hypot(tangent.x, tangent.z) || 1
  // Right of the rail's direction, as the balance is.
  const sideX = -tangent.z / th
  const sideZ = tangent.x / th
  const reach = FREESTYLE.railReach + rail.rail.width / 2
  const offset = clamp((position.x - point.x) * sideX + (position.z - point.z) * sideZ, -reach, reach)
  const across = velocity.x * sideX + velocity.z * sideZ
  rail.balance = clamp((feel.lean * offset) / reach, -feel.maxLean, feel.maxLean)
  rail.balanceRate = clamp(feel.drift * across, -feel.maxRate, feel.maxRate)
  rail.age = 0
  rail.settle = { x: position.x - point.x, y: clamp(position.y - point.y, -0.4, 0.6), z: position.z - point.z }
}

export type RailOutcome = 'riding' | 'end' | 'fell'

/** Start, hold or end a nose or tail press from the pitch input (positive is forward, the nose). */
function stepPress(rail: RailState, pitch: number, dt: number): void {
  const { pressThreshold, pressDelay } = FREESTYLE
  const want: RailPress = pitch > pressThreshold ? 'nose' : pitch < -pressThreshold ? 'tail' : 'none'
  if (!rail.pressArmed) {
    if (want !== 'none') return
    rail.pressArmed = true
  }
  if (want === 'none') {
    rail.press = 'none'
    rail.pressTime = 0
    rail.pressCharge = 0
    return
  }
  if (rail.press !== want) {
    // Switching straight from one press to the other has to build up again.
    if (rail.press !== 'none') {
      rail.press = 'none'
      rail.pressTime = 0
      rail.pressCharge = 0
    }
    rail.pressCharge += dt
    if (rail.pressCharge < pressDelay) return
    rail.press = want
    rail.pressTime = 0
  }
  rail.pressTime += dt
  if (want === 'nose') rail.noseTime += dt
  else rail.tailTime += dt
}

/** The press held longest on this rail, if it lasted long enough to count. */
export function mainPress(rail: RailState): RailPress {
  const best = Math.max(rail.noseTime, rail.tailTime)
  if (best < FREESTYLE.pressMinTime) return 'none'
  return rail.noseTime >= rail.tailTime ? 'nose' : 'tail'
}

/** Slide along the rail: gravity along the tangent, friction, drag and the balance pendulum. */
export function stepRail(rail: RailState, steer: number, dt: number, noise: number, pitch = 0, feel: RailFeel = RAIL_FEEL.arcade): RailOutcome {
  stepPress(rail, pitch, dt)
  const age = (rail.age ?? Infinity) + dt
  if (rail.age !== undefined) rail.age = age
  if (rail.settle) {
    const keep = feel.settle > 0 ? Math.exp(-dt / feel.settle) : 0
    rail.settle.x *= keep
    rail.settle.y *= keep
    rail.settle.z *= keep
    if (Math.abs(rail.settle.x) + Math.abs(rail.settle.y) + Math.abs(rail.settle.z) < 0.002) rail.settle = undefined
  }
  const { tangent } = railAt(rail.rail, rail.s)
  const mu = rail.rail.kind === 'box' ? FREESTYLE.boxFriction : FREESTYLE.railFriction
  const normalShare = Math.sqrt(Math.max(0, 1 - tangent.y * tangent.y))
  rail.vs += -PHYSICS.gravity * tangent.y * dt
  rail.vs = moveTowardZero(rail.vs, mu * PHYSICS.gravity * normalShare * dt)
  const drag = (0.5 * PHYSICS.airDensity * PHYSICS.dragAreaUpright * rail.vs * rail.vs) / PHYSICS.mass
  rail.vs = moveTowardZero(rail.vs, drag * dt)
  const ds = rail.vs * dt
  rail.s += ds
  rail.metres += Math.abs(ds)
  if (rail.press !== 'none' && rail.pressTime >= FREESTYLE.pressMinTime) rail.pressMetres += Math.abs(ds)

  const { balanceLambda: l, balanceDamping: c, balanceGain: k } = FREESTYLE
  // Boxes are wider and more forgiving.
  const box = rail.rail.kind === 'box'
  const width = box ? 0.55 : 1
  const pressing = rail.press === 'none' ? 1 : box ? FREESTYLE.boxPressInstability : FREESTYLE.pressInstability
  // The balance point: near the middle the tip is weaker and better damped, so it is easy to find and sits.
  const inWell = feel.well > 0 ? Math.max(0, 1 - Math.abs(rail.balance) / feel.well) : 0
  const tip = pressing - feel.hold * inWell
  const damping = c + feel.wellDamping * inWell
  const say = feel.steerIn > 0 ? Math.min(1, 0.35 + (0.65 * age) / feel.steerIn) : 1
  const accel = l * l * width * tip * rail.balance - damping * rail.balanceRate + k * say * steer + noise
  rail.balanceRate += accel * dt
  rail.balance += rail.balanceRate * dt
  if (Math.abs(rail.balance) > 1) return 'fell'
  if (rail.s < 0 || rail.s > railLength(rail.rail) || Math.abs(rail.vs) < 0.3) return 'end'
  return 'riding'
}

export function railPoints(rail: RailState): number {
  return Math.round(150 + 60 * rail.metres + (rail.style === 'slide' ? 100 : 0) + FREESTYLE.pressPointsPerMetre * rail.pressMetres)
}

/** "Nose Press 50-50 Rail", "Slide Box" and so on. */
export function railTrickName(rail: RailState): string {
  const press = mainPress(rail)
  const prefix = press === 'nose' ? 'Nose Press ' : press === 'tail' ? 'Tail Press ' : ''
  return `${prefix}${rail.style === 'slide' ? 'Slide' : '50-50'} ${rail.rail.kind === 'box' ? 'Box' : 'Rail'}`
}

function approach(value: number, target: number, step: number): number {
  return value < target ? Math.min(target, value + step) : Math.max(target, value - step)
}

/** Nearest multiple of `unitAngle` ahead in the direction of `rate` (or nearest if stopped). */
function nearestMultiple(angle: number, unitAngle: number, rate: number): number {
  const k = angle / unitAngle
  if (Math.abs(rate) < 0.5) return Math.round(k) * unitAngle
  const ahead = rate > 0 ? Math.ceil(k - 0.25) : Math.floor(k + 0.25)
  return ahead * unitAngle
}

export interface LandingPrediction {
  x: number
  y: number
  z: number
  normal: { x: number; y: number; z: number }
  /** Seconds until touchdown. */
  time: number
  /** Rotation will line up with the landing (within clean-landing tolerances). */
  lined: boolean
}

/**
 * Where an airborne skier comes down if nothing changes: a ballistic arc
 * (gravity only, drag ignored) stepped until it meets the terrain. The
 * rotation check extrapolates the current spin and flip rates.
 */
export function landingSpot(
  pos: { x: number; y: number; z: number; vx: number; vy: number; vz: number },
  air: Pick<AirState, 'spin' | 'spinRate' | 'flip' | 'flipRate'>,
  sampleTerrain: (x: number, z: number) => { height: number; normal: { x: number; y: number; z: number } } | null,
  gravity = 9.81,
  maxTime = 4,
  step = 1 / 40,
): LandingPrediction | null {
  let { x, y, z, vy } = pos
  for (let t = step; t <= maxTime; t += step) {
    x += pos.vx * step
    z += pos.vz * step
    vy -= gravity * step
    y += vy * step
    const ground = sampleTerrain(x, z)
    if (!ground) return null
    if (y <= ground.height) {
      const spin = air.spin + air.spinRate * t
      const flip = air.flip + air.flipRate * t
      const half = Math.PI
      const spinErr = Math.abs(spin - Math.round(spin / half) * half)
      const flipErr = Math.abs(flip - Math.round(flip / (2 * half)) * 2 * half)
      return { x, y: ground.height, z, normal: ground.normal, time: t, lined: spinErr < (25 * Math.PI) / 180 && flipErr < (30 * Math.PI) / 180 }
    }
  }
  return null
}
