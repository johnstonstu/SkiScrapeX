import { PHYSICS } from './constants'
import { nearestRail, railAt, railLength, type Rail } from './rails'
import type { SampleTerrain } from './slopes'
import { clamp, dot, moveTowardZero, projectOnPlane, wrapAngle, type Vec3 } from './vec'

/**
 * Freestyle: pop, air rotation, grabs, landing grades and rails.
 * Model and starting values from game/research/ski-physics-and-freestyle.md
 * (POWDER LINE, SnowGlider and Bord techniques reimplemented; equivalent fall
 * height from McNeil and Hubbard). No code is copied from those projects.
 */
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
  /**
   * Air control (0.9.67). Rotation is momentum: the wind-up at the lip sets it, the body's
   * shape changes how fast it turns, and the stick only trims it. Stu, 2026-11-28: "a little
   * bit more flow ... some different spin speeds ... air controls and tricks and smoothness".
   * All numbers are first guesses, to be tuned in play.
   *
   * `spinBase*` is the spin at a neutral shape (factor 1), rad/s. Opened out the rider turns
   * `shapeOpen` times that, pulled in (crouch held, or a grab) `shapeTuck` times: with the
   * values here a spin runs from about 120 degrees a second (light set, open) to about 520
   * (full set, tucked).
   */
  spinBaseMin: 3.0,
  spinBaseMax: 5.67,
  shapeOpen: 0.7,
  shapeTuck: 1.6,
  /** Flips change less with shape: a laid-out flip is slow, a tucked one quick. */
  flipShapeOpen: 0.75,
  flipShapeTuck: 1.5,
  /** Shape just after the pop (0 open, 1 tucked): the legs are still extending. */
  shapeAtPop: 0.2,
  /** Shape change per second by the rider, and by the landing assist. */
  shapeRate: 3.6,
  shapeRateAssist: 5,
  /** Seconds a direction is held in the crouch for a full wind-up; below `windupMin` (0..1) the air is straight. */
  windupTime: 0.28,
  windupMin: 0.12,
  /** Share of the wind-up kept per 1/120 s once the stick is let go: a set released a moment before the lip still counts. */
  windupFade: 0.96,
  /** Share of the steering the skis lose at full crouch while a direction is held: the stick is setting the spin, not carving. */
  windupSteerHold: 0.6,
  /** Skis turned up to this far off the travel at the lip count as rotation already done, radians. */
  takeoffSkewMax: 0.7,
  /** The stick alone, with no wind-up, builds a spin up to this base rate, at `spinTrim` rad/s²; against a spin it brakes at `spinBrake`. */
  spinStickMax: 4.6,
  spinTrim: 9,
  spinBrake: 8,
  /** A spin slower than this with the stick let go is checked and stops (a shifty, not a drift). */
  spinSettle: 1.2,
  spinSettleRate: 5,
  flipStickMax: 4.4,
  flipTrim: 11,
  flipBrake: 8,
  flipSettle: 1.0,
  flipSettleRate: 4,
  /** The fastest the body can ever turn, whatever built it, rad/s. */
  spinRateMax: 10.2,
  /**
   * Blended axes: pitch during a spin tilts the spin axis (a cork) by the share
   * smoothstep(corkBlendLow, corkBlendHigh, spin rate) and flips with the rest, so a slow
   * spin with pitch is a flip with a twist and a fast one is a cork.
   */
  corkBlendLow: 1.5,
  corkBlendHigh: 4,
  /** Cork tilt rates in and out, per second. */
  corkIn: 2.6,
  corkOut: 2.2,
  /** The fastest a flip can ever turn, rad/s: only the landing assist finishing a flip gets near it. */
  flipRateMax: 7.8,
  /**
   * Landing assist: over the last `assistWindow` seconds the rider is opened out or pulled in
   * so the rotation comes round on time. What shape cannot reach is eased out of the momentum
   * with a time constant of `assistEase` times the time left: a slow pull early, exact at touchdown.
   */
  assistWindow: 1.0,
  assistEase: 0.4,
  /** Slowing a rotation that would overshoot is quicker: at most this time constant, seconds. */
  assistCheck: 0.12,
  /** The rotation is timed to be round `assistEarly` s before the predicted touchdown, and settles onto the angle with a time constant of `assistSettle` s. */
  assistEarly: 0.1,
  assistSettle: 0.06,
  /** The assist aims at the multiple nearest to where the rotation is heading, leaning this far (in turns of the unit) toward finishing. */
  assistAhead: 0.1,
  /** Grab: seconds to ease in; a tweak (stick let go, then pushed, while grabbing) counts after `tweakMinTime` and adds up to `tweakBonus` to the grab's points. */
  grabEaseTime: 0.22,
  tweakRate: 5,
  tweakMinTime: 0.35,
  tweakBonus: 0.3,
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
} as const

export type GrabKind = 'mute' | 'safety' | 'japan' | 'tail' | 'nose' | 'critical' | 'truck'
export type LandingGrade = 'perfect' | 'clean' | 'sketchy' | 'crash'

export interface TrickEvent {
  /** Increments on every event so the game can tell new ones apart. */
  seq: number
  kind: 'air' | 'rail'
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
  /** Spin and flip momentum: the rates at a neutral shape. `spinRate` and `flipRate` are these times the shape factor. */
  spinBase?: number
  flipBase?: number
  /** Body shape, 0 opened out to 1 pulled in (also driven by the landing assist; the rider is drawn from it). */
  shape?: number
  /** 0..1 as a grab eases in. */
  grabEase?: number
  /** Grab tweak, 0..1 eased, its side (-1..1, from the stick) and the seconds held past halfway. */
  tweak?: number
  tweakSide?: number
  tweakTime?: number
  /** The stick has been let go since the grab went on, so the next push is a tweak. */
  tweakArmed?: boolean
  /** Hop 180: the spin this air is turning to (plus or minus pi), or 0 for an ordinary air. */
  quick?: number
  /** Hop 180: a direction pressed just after this pop may still start one. */
  quickArmed?: boolean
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
}

export type RailPress = 'none' | 'nose' | 'tail'

/** Fresh press fields for a new rail. `armed` is false when pitch is already held. */
export function newPressState(armed: boolean): Pick<RailState, 'press' | 'pressTime' | 'pressCharge' | 'pressArmed' | 'noseTime' | 'tailTime' | 'pressMetres'> {
  return { press: 'none', pressTime: 0, pressCharge: 0, pressArmed: armed, noseTime: 0, tailTime: 0, pressMetres: 0 }
}

/** Moment of inertia blends from open to tucked, so the rate factor follows its inverse. */
function shapeFactor(shape: number, open: number, tuck: number): number {
  return 1 / (1 / open + (1 / tuck - 1 / open) * clamp(shape, 0, 1))
}
export const spinShapeFactor = (shape: number): number => shapeFactor(shape, FREESTYLE.shapeOpen, FREESTYLE.shapeTuck)
export const flipShapeFactor = (shape: number): number => shapeFactor(shape, FREESTYLE.flipShapeOpen, FREESTYLE.flipShapeTuck)
function shapeForFactor(factor: number, open: number, tuck: number): number {
  return clamp((1 / clamp(factor, open, tuck) - 1 / open) / (1 / tuck - 1 / open), 0, 1)
}

/** Build the wind-up while a direction is held in the crouch; it falls away quickly once the stick is let go. */
export function stepWindup(windup: number, steer: number, held: boolean, dt: number): number {
  return held ? approach(windup, steer, dt / FREESTYLE.windupTime) : windup * Math.pow(FREESTYLE.windupFade, dt * 120)
}

/** The spin momentum (rad/s at a neutral shape) a wind-up of -1..1 leaves the lip with: a light set is a slow spin, a full set a fast one. */
export function windupSpin(windup: number): number {
  const a = Math.abs(windup)
  if (a < FREESTYLE.windupMin) return 0
  const t = Math.min(1, (a - FREESTYLE.windupMin) / (1 - FREESTYLE.windupMin))
  return Math.sign(windup) * (FREESTYLE.spinBaseMin + (FREESTYLE.spinBaseMax - FREESTYLE.spinBaseMin) * t)
}

export function newAir(windup: number): AirState {
  const spinBase = windupSpin(windup)
  return {
    time: 0,
    spin: 0,
    spinRate: spinBase * spinShapeFactor(FREESTYLE.shapeAtPop),
    spinBase,
    flipBase: 0,
    shape: FREESTYLE.shapeAtPop,
    grabEase: 0,
    tweak: 0,
    tweakSide: 0,
    tweakTime: 0,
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

/** Trim a momentum with the stick: build toward `max` in its direction, brake against it, settle a slow drift. */
function trim(base: number, stick: number, max: number, accel: number, brake: number, settle: number, settleRate: number, dt: number): number {
  const amount = Math.abs(stick)
  if (amount > 0.05) {
    const dir = Math.sign(stick)
    if (base * dir < 0) return approach(base, 0, brake * amount * dt)
    if (base * dir < max * amount) return approach(base, dir * max * amount, accel * dt)
    return base
  }
  return Math.abs(base) < settle ? approach(base, 0, settleRate * dt) : base
}

/**
 * The multiple of `unit` the assist lines the rotation up with. It is the one the rotation is
 * heading for at the shape the rider is asking for (`factor`), leaning a little toward finishing
 * the one under way, as long as a change of shape alone (`low`..`high`) can still get there;
 * failing that a neighbour shape can reach, then whichever the momentum trim can still make
 * under the rate cap with the least change (`eager`: the stick is held, so lean toward more).
 */
function landingGoal(angle: number, base: number, factor: number, left: number, unit: number, low: number, high: number, cap: number, eager: boolean): number {
  const rate = base * factor
  const natural = (angle + rate * left) / unit + (Math.abs(rate) > 0.5 ? Math.sign(rate) * FREESTYLE.assistAhead : 0)
  const near = Math.round(natural)
  if (Math.abs(base) < 0.5) return near * unit
  const need = (k: number): number => ((k * unit - angle) / left) * Math.sign(base)
  const byShape = (k: number): boolean => need(k) >= Math.abs(base) * low * 0.9 && need(k) <= Math.abs(base) * high * 1.05
  const byTrim = (k: number): boolean => need(k) >= -0.5 && need(k) <= cap
  const other = natural > near ? near + 1 : near - 1
  for (const k of [near, other]) if (byShape(k)) return k * unit
  // Out of shape's reach: the landing that asks the least change of the rate it has now.
  const trims = [near, other, 2 * near - other].filter(byTrim)
  if (!trims.length) return near * unit
  // With the stick held the rider is asking for it: measure from pulled right in.
  const from = Math.abs(base) * (eager ? high : factor)
  return trims.reduce((best, k) => (Math.abs(need(k) - from) < Math.abs(need(best) - from) ? k : best)) * unit
}

/**
 * Rotate in the air. Spin and flip are momentum (`spinBase`, `flipBase`) set by the wind-up
 * and trimmed by the stick; the body's shape (`tuck`: crouch or a grab held) sets how fast
 * that momentum turns the rider. Near touchdown the assist lines the rotation up by changing
 * shape first and trimming momentum only for what shape cannot reach.
 */
export function stepRotation(
  air: AirState,
  input: { steer: number; pitch: number; grab: boolean; grabKind?: GrabKind; tuck?: boolean },
  dt: number,
  assist: boolean,
): number {
  const F = FREESTYLE
  air.time += dt
  let shape = air.shape ?? F.shapeAtPop
  // States built by hand (tests, older saves) carry rates only.
  let spinBase = air.spinBase ?? air.spinRate / spinShapeFactor(shape)
  let flipBase = air.flipBase ?? air.flipRate / flipShapeFactor(shape)
  air.grabEase = approach(air.grabEase ?? 0, input.grab ? 1 : 0, dt / F.grabEaseTime)

  // Tweak: with a grab on, let the stick go and push it again and it bones the grab out
  // instead of trimming the rotation, which carries on as it was.
  const held = input.grab && air.grab !== null && air.grabTime >= 0.15
  const push = Math.min(1, Math.hypot(input.steer, input.pitch))
  if (!input.grab) air.tweakArmed = false
  else if (held && push < 0.3) air.tweakArmed = true
  const tweaking = held && Boolean(air.tweakArmed)
  air.tweak = approach(air.tweak ?? 0, tweaking && push > 0.3 ? push : 0, F.tweakRate * dt)
  air.tweakSide = approach(air.tweakSide ?? 0, tweaking ? clamp(input.steer, -1, 1) : 0, F.tweakRate * dt)
  if (air.tweak > 0.5) air.tweakTime = (air.tweakTime ?? 0) + dt
  const steer = tweaking ? 0 : input.steer

  const corkShare = smoothstep(F.corkBlendLow, F.corkBlendHigh, Math.abs(air.spinRate))
  const pitch = tweaking ? 0 : Math.abs(input.pitch) > 0.2 ? input.pitch : 0
  const flipStick = pitch * (1 - corkShare)
  // A cork set before the grab is held through a tweak.
  const corkTarget = tweaking ? air.cork : pitch * corkShare
  air.cork = approach(air.cork, corkTarget, (Math.abs(corkTarget) > Math.abs(air.cork) ? F.corkIn : F.corkOut) * dt)
  if (Math.abs(air.cork) > 0.5) air.corkTime += dt

  // A hop that turns out to be a real jump is spun by hand, as any other air.
  if (air.quick && air.time <= dt && air.timeToLand > F.hop180MaxAir) air.quick = 0
  const quick = air.quick ?? 0
  const hop180 = quick !== 0

  let shapeTarget = Math.max(input.tuck ? 1 : 0, air.grabEase)
  let shapeRate: number = F.shapeRate
  const assisting = assist && air.timeToLand < F.assistWindow
  // Be round a moment before the predicted touchdown and hold it there: the rider spots the
  // landing, and a prediction a few hundredths out does not leave the skis short.
  const left = Math.max(air.timeToLand - F.assistEarly, F.assistSettle)
  let spinNeed = 0
  let flipNeed = 0
  let spinOpen = true
  let flipOpen = true
  if (assisting) {
    // Which landing to line up: where the rotation is heading at the shape the rider is asking
    // for, counting the momentum a held stick is still building.
    const spinAim = steer * spinBase >= 0 && Math.abs(steer) > 0.05 ? Math.sign(steer) * Math.max(Math.abs(spinBase), F.spinStickMax * Math.abs(steer)) : spinBase
    const flipAim = flipStick * flipBase >= 0 && Math.abs(flipStick) > 0.05 ? Math.sign(flipStick) * Math.max(Math.abs(flipBase), F.flipStickMax * Math.abs(flipStick)) : flipBase
    spinNeed = (landingGoal(air.spin, spinAim, spinShapeFactor(shapeTarget), left, Math.PI, F.shapeOpen, F.shapeTuck, F.spinRateMax, spinAim !== spinBase || Math.abs(steer) > 0.5) - air.spin) / left
    flipNeed = (landingGoal(air.flip, flipAim, flipShapeFactor(shapeTarget), left, Math.PI * 2, F.flipShapeOpen, F.flipShapeTuck, F.flipRateMax, flipAim !== flipBase || Math.abs(flipStick) > 0.5) - air.flip) / left
    // A rotation there is no time left to finish is not started: the stick cannot add what the assist would have to take back.
    // Nor more than the landing in hand needs.
    spinOpen = spinNeed * steer > 0.2 && Math.abs(air.spinRate) < Math.abs(spinNeed)
    flipOpen = flipNeed * flipStick > 0.2 && Math.abs(air.flipRate) < Math.abs(flipNeed)
  }

  // The stick trims. Pitch is shared between tilting the spin axis and flipping.
  if (spinOpen || steer * spinBase < 0 || Math.abs(steer) <= 0.05) spinBase = trim(spinBase, steer, F.spinStickMax, F.spinTrim, F.spinBrake, F.spinSettle, F.spinSettleRate, dt)
  if (flipOpen || flipStick * flipBase < 0 || Math.abs(flipStick) <= 0.05) flipBase = trim(flipBase, flipStick, F.flipStickMax, F.flipTrim, F.flipBrake, F.flipSettle, F.flipSettleRate, dt)

  if (assisting) {
    // The share of what shape cannot reach that is trimmed this step: a slow pull early, exact at touchdown.
    const pull = Math.min(1, dt / Math.max(F.assistEase * left, dt))
    // Too fast for the landing in hand: check it promptly, or it sails past.
    const check = Math.min(1, dt / Math.max(Math.min(F.assistEase * left, F.assistCheck), dt))
    // Shape serves the flip when there is one (coming up short on a flip is the worse fall), else the spin.
    const flipping = Math.abs(flipBase) > 0.5 && flipNeed * flipBase > 0
    const spinning = Math.abs(spinBase) > 0.5 && spinNeed * spinBase > 0
    if (flipping) shapeTarget = shapeForFactor(flipNeed / flipBase, F.flipShapeOpen, F.flipShapeTuck)
    else if (spinning && !hop180) shapeTarget = shapeForFactor(spinNeed / spinBase, F.shapeOpen, F.shapeTuck)
    if (flipping || (spinning && !hop180)) shapeRate = F.shapeRateAssist
    const next = approach(shape, shapeTarget, shapeRate * dt)
    const spinWant = clamp(spinNeed, -F.spinRateMax, F.spinRateMax) / spinShapeFactor(next)
    const flipWant = clamp(flipNeed, -F.flipRateMax, F.flipRateMax) / flipShapeFactor(next)
    if (!hop180) spinBase += (spinWant - spinBase) * (Math.abs(spinWant) < Math.abs(spinBase) ? check : pull)
    flipBase += (flipWant - flipBase) * (Math.abs(flipWant) < Math.abs(flipBase) ? check : pull)
    air.cork = approach(air.cork, 0, (Math.abs(air.cork) / left) * dt * 1.2)
  }
  shape = approach(shape, shapeTarget, shapeRate * dt)
  air.shape = shape
  air.spinRate = clamp(spinBase * spinShapeFactor(shape), -F.spinRateMax, F.spinRateMax)
  air.flipRate = clamp(flipBase * flipShapeFactor(shape), -F.flipRateMax, F.flipRateMax)
  if (hop180) {
    // Half a turn, paced to be round just before the skis touch; the stick is not needed.
    const left = Math.max(air.timeToLand - F.hop180Early, 0.03)
    air.spinRate = clamp((quick - air.spin) / left, -F.hop180RateMax, F.hop180RateMax)
    spinBase = air.spinRate / spinShapeFactor(shape)
  }
  air.spinBase = spinBase
  air.flipBase = flipBase
  const dSpin = air.spinRate * dt
  air.spin += dSpin
  air.flip += air.flipRate * dt
  air.timeToLand -= dt

  if (input.grab) {
    if (!air.grab) air.grab = input.grabKind ?? 'mute'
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
): LandingResult {
  const vn = dot(velocity, normal)
  const efh = (vn * vn) / (2 * PHYSICS.gravity)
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
  const upright = flipErrDeg < 18 && spinErrDeg < 28
  const efhCleanLimit = FREESTYLE.efhClean * (upright ? 1.2 : 1)
  const efhSketchyLimit = FREESTYLE.efhSketchy * (upright ? FREESTYLE.efhUprightBonus : 1)

  let grade: LandingGrade
  if ((spinErrDeg < 10 || slow) && flipErrDeg < 12 && efh < FREESTYLE.efhPerfect && !grabHeld) grade = 'perfect'
  else if ((spinErrDeg < 20 || slow) && flipErrDeg < 25 && efh < efhCleanLimit) grade = 'clean'
  else if ((spinErrDeg < 55 || slow) && flipErrDeg < 60 && efh < efhSketchyLimit && !(grabHeld && flipErrDeg > 35)) grade = 'sketchy'
  // Stomp: skis look landable but the drop is huge — scrub hard, do not wipe out.
  else if (upright && !grabHeld && efh < FREESTYLE.efhSketchy * FREESTYLE.efhUprightBonus * 1.15) grade = 'sketchy'
  else grade = 'crash'

  const keep =
    grade === 'perfect'
      ? 1.03
      : grade === 'clean'
        ? 1
        : grade === 'sketchy'
          ? 1 - (0.12 + 0.22 * Math.min(1, efh / 5))
          : 0
  return { grade, efh, spinErrDeg, flipErrDeg, switchLanding, keep }
}

/** Trick name such as "Switch 540 Mute" or "Backflip Japan". */
export function trickName(spin: number, flip: number, grab: GrabKind | null, switchTakeoff: boolean, corkTime = 0, tweakTime = 0): string {
  const spinDeg = Math.round(Math.abs(spin) / Math.PI) * 180
  const flips = Math.round(Math.abs(flip) / (Math.PI * 2))
  const parts: string[] = []
  if (switchTakeoff) parts.push('Switch')
  const cork = corkLevel(spinDeg, corkTime)
  if (cork) parts.push(cork === 2 ? 'Double Cork' : 'Cork')
  if (flips > 0) {
    const count = flips === 1 ? '' : flips === 2 ? 'Double ' : flips === 3 ? 'Triple ' : `${flips}x `
    parts.push(`${count}${flip > 0 ? 'Front' : 'Back'}flip`)
  }
  if (spinDeg > 0) parts.push(String(spinDeg))
  if (grab) parts.push(tweakTime >= FREESTYLE.tweakMinTime ? `Tweaked ${GRAB_NAMES[grab]}` : GRAB_NAMES[grab])
  if (!parts.length || (parts.length === 1 && switchTakeoff)) parts.push('Air')
  return parts.join(' ')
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
  const tweakTime = air.tweakTime ?? 0
  const tweak = tweakTime >= FREESTYLE.tweakMinTime ? 1 + FREESTYLE.tweakBonus * Math.min(1, tweakTime) : 1
  const base = 120 * air.time + 280 * spinHalf + 900 * flips + 320 * Math.min(air.grabTime, 2) * (air.grab ? GRAB_STYLE[air.grab] : 1) * tweak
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
  // Skis along the rail (50-50) or across it (slide), either way round.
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
export function stepRail(rail: RailState, steer: number, dt: number, noise: number, pitch = 0): RailOutcome {
  stepPress(rail, pitch, dt)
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
  const accel = (l * l * width * pressing) * rail.balance - c * rail.balanceRate + k * steer + noise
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

function smoothstep(low: number, high: number, x: number): number {
  const t = clamp((x - low) / (high - low), 0, 1)
  return t * t * (3 - 2 * t)
}

function approach(value: number, target: number, step: number): number {
  return value < target ? Math.min(target, value + step) : Math.max(target, value - step)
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
