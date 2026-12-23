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
  /** Assisted landing deceleration, rad/s². */
  spinSettle: 24,
  flipSettle: 16,
  /** A thrown spin (the stick not yet used in the air) is aimed this gently, rad/s²: a full wind-up rides on to a 360. */
  spinCarry: 3.5,
  /** A stop passed by less than this (radians) when braking hardest is still the one it comes to rest on. */
  stopSlack: 0.3,
  /** Rotation is round this long before the predicted touchdown: the rider spots the landing, seconds. */
  spotTime: 0.1,
  /**
   * Wind-up: spins reach full strength sooner than flips, with the same minimum
   * deliberate hold for both. It throws a spin of `throwMin` to `throwMax` rad/s at
   * the lip. Within `windupLipTime` seconds of a lip the crouched stick sets the spin and the skis
   * keep only `windupSteer` of it, so a wind-up no longer turns you off the jump.
   */
  windupFull: 0.25,
  spinWindupFull: 0.2,
  windupMinShare: 0.15,
  throwMin: 4,
  throwMax: 6.4,
  windupLipTime: 0.5,
  windupSteer: 0.05,
  /** ...once the direction has been held this long (seconds): a quicker touch still steers. */
  windupGrip: 0.08,
  /**
   * The default controls after the lip. A direction pushed within `lipGrace` seconds of takeoff still throws a
   * light spin (or a flip off a pop); later it does nothing. The throw picks a 180 or a 360. Held on past
   * `holdOn` seconds, the spin builds to `heldSpinTop` (a flip to `heldFlipTop`) and adds turns while they fit.
   * Let go, a long air slows to a floating spin instead of finishing early and hanging.
   */
  lipGrace: 0.2,
  /** Wound up for less than this (seconds) and let go, a spin is always the 180. */
  lightWind: 0.13,
  /** A full wind-up squeezes a 360 out of a small jump: it winds up and opens out this hard (rad/s²), right up to the landing. */
  squeezeTop: 8.5,
  squeezeAccel: 30,
  squeezeBrake: 60,
  holdOn: 0.2,
  heldFlipTop: 6.6,
  /** The landing estimate settles over this long, seconds: until then the number of turns can still change. */
  throwSettle: 0.12,
  /** Slowest a spin and a flip float round, rad/s, and how fast they ease to that, rad/s². */
  floatRate: 1.2,
  floatFlip: 2.4,
  floatEase: 11,
  /** The rider opens out over the last of a rotation, seconds, instead of stopping dead and hanging. */
  openTime: 0.5,
  /**
   * A flip wound up on the regular controls: forward or back pushed in the crouch (after the crouch
   * began) for `windupFull` seconds throws a flip of `flipThrowMin` to `flipThrowMax` rad/s with the
   * pop, when a whole one fits the air. Stick alone, a backflip needed 1.6 s of air (2026-12-08).
   */
  flipThrowMin: 3.6,
  flipThrowMax: 5.2,
  /**
   * "Hold through" air controls (`SkiInput.airScheme: 'hold'`, a test scheme, 2026-12-09). Stu: "you're
   * already ... holding back [when you go off the jump] and you want to think that would kind of pull you
   * into a backflip". The trick stick as it is at a lip, crouched, is the trick: sideways past `holdDead`
   * throws a spin of `holdThrowMin` to `holdThrowMax` by how far it is pushed, back or forward a flip.
   * The axis is final at takeoff. Layout E can carry the original throw with a continuous hold.
   */
  holdDead: 0.3,
  holdThrowMin: 2.8,
  holdThrowMax: 7.8,
  /** A rotation comes onto its stop this hard, rad/s². */
  holdSpinSettle: 40,
  heldSpinTop: 7.6,
  holdFlipSettle: 36,
  /** ...and is up to its rate this fast when started in the air, rad/s². */
  holdRamp: 60,
  holdFlipBase: 5.4,
  holdFlipMax: 9,
  /** Back or forward past this (and no less than sideways) asks for a flip. */
  holdFlipPush: 0.4,
  holdSquareUp: 5,
  /** Spin and flip pushed together before the flip is turning this fast (rad/s) is a cork, whichever the thumb reached first. */
  corkFlipRate: 2.5,
  /** Share of the skis' turn on the snow at takeoff (rad/s) a spin carries into the air: carving into a lip twists the air a little. */
  carveCarry: 0.8,
  /** Let go of jump up to this long after leaving a lip crouched and it still pops (less the later), seconds. */
  popLate: 0.12,
  /** A landing slid into line turns this fast, rad/s (`Feel.lineUpDeg`). */
  lineUpRate: 4.5,
  /** A grab held this long counts, seconds; each different grab after the first in one air (a change) adds `grabChangePoints`. */
  grabMinTime: 0.25,
  grabChangePoints: 150,
  /** Rotation authority in the air without pre-wind (0..1). */
  airAuthority: 0.6,
  /** In the last this-many seconds before landing, rotation comes round to a landable angle (steer + body; `Feel.carry` times every rotation instead). */
  assistWindow: 0.6,
  /** ...changing its rate no faster than this, rad/s² (flips three quarters of it). */
  assistAccel: 60,
  /** Equivalent fall height limits, metres: perfect, clean, sketchy. */
  efhPerfect: 1.0,
  /** The regular controls allow this much more on a three second air (none at two): even the best landing on the biggest jumps comes down harder than `efhPerfect`. */
  efhPerfectLong: 0.5,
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
  railAbove: 0.12,
  railMaxRise: 1.05,
  /** An edge catch needs enough room for the direction the rider is already moving. */
  railContactTime: 0.04,
  railAlignDeg: 42,
  railFriction: 0.06,
  boxFriction: 0.04,
  /** Balance is an unstable pendulum: b'' = λ² b − c b' + K·steer + noise (c and K are the rail feel's `damping` and `gain`). */
  balanceLambda: 1.9,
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
  /** The dedicated spin stick or the stick on a rail approach winds up a spin past this. */
  railWindupSteer: 0.5,
  /** A shared balance stick must make a strong push and move this far beyond its crouch baseline. */
  railThrowSteer: 0.95,
  railThrowDelta: 0.35,
  /** Returning a shared stick to the middle clears the balance it held when the crouch began. */
  railThrowRest: 0.2,
  /**
   * The stick held that way this long while crouched (seconds) goes one stop further: 270 on,
   * a swap, a 270 out. Only the crouch counts: a player steering in the air toward forward
   * after a pop keeps the short turn instead of being carried on round to switch.
   */
  railWindupFull: 0.18,
  /** On the default controls, a direction pushed this soon after a pop still picks the short spin, seconds. */
  railLate: 0.15,
  /** A wind-up let go of for this long no longer counts, seconds. */
  railWindupForget: 0.25,
  /** Crouched on a rail, a stick pushed past `railWindupSteer` balances only this much beyond it. */
  railCrouchBalance: 0.3,
  /** Rail spins turn no faster than this (rad/s) and finish this long before the catch or touchdown (s). */
  railSpinRateMax: 14,
  railSpinEarly: 0.06,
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
 * - `save`: seconds an entry leaves you to catch it. Met leaning and tipping the same way, the tip
 *   is no faster than would carry the lean off the side in this long with the stick untouched.
 * - `damping`, `gain`: the balance's own damping (1/s) and what a full stick adds (1/s²). Their
 *   ratio is how fast a held stick ends up throwing the balance over.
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
  save: number
  damping: number
  gain: number
}

export const RAIL_FEEL: Record<'arcade' | 'sim', RailFeel> = {
  arcade: { lean: 0.3, drift: 0.18, maxLean: 0.4, maxRate: 0.75, settle: 0.09, well: 0.22, hold: 0.75, wellDamping: 2.2, steerIn: 0.2, exitDrift: 1.1, save: 1, damping: 3, gain: 8 },
  sim: { lean: 0.5, drift: 0.38, maxLean: 0.6, maxRate: 1.5, settle: 0.07, well: 0.12, hold: 0.5, wellDamping: 1.2, steerIn: 0, exitDrift: 1.5, save: 0.6, damping: 1, gain: 8 },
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
  /** An air's landing: degrees the skis were off the line of travel and tipped from upright (the ride report). */
  spinErrDeg?: number
  flipErrDeg?: number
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
  /** Assisted stop in radians. An uninterrupted E throw can advance it before braking. */
  spinGoal?: number
  flipGoal?: number
  /** Neutral angular velocity, smoothed posture change and accumulated adjustment in radians. */
  coastRate?: number
  inertiaTrim?: number
  spinTrim?: number
  /** Default controls: which axes may still start a trick just after the lip, whether the throw is still held, and when it was made. */
  stick?: { x: boolean; y: boolean; held: boolean; at: number; wind?: 'light' | 'full'; squeeze?: boolean }
  /** Direction of tilt set by a diagonal throw. */
  lipCork?: number
  /** Shared left stick. One throw, optionally held, then pose only. */
  leftPop?: import('./leftPop').PopWindow
  tweak?: number
  /** Body shape, 0 opened out (spotting the landing) to 1 pulled in (driving a rotation, or a grab), for the rider's look. */
  shape?: number
  /** Every grab this air, in order, with the seconds each was held (`grab` is the one held longest). */
  grabs?: { kind: GrabKind; time: number }[]
  /**
   * The pop's lift (the up part of its push), m/s: off the lip, or just after it (a late pop). None
   * rolling off a lip. The park's speed trim allows for it, so a pop at the lip lands in the sweet spot too.
   */
  popUp?: number
  /** A flip wound up in the crouch (rad/s, signed), thrown on the first step of the air if a whole one fits. */
  flipThrow?: number
  /** ...kept while a late pop may still come (left the lip crouched). */
  flipWound?: number
  /** Hold through: the rate each rotation was thrown at and keeps, rad/s signed (0 or none: not turning). */
  spinCruise?: number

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
  /** The stick has been centred since the pop, so a push just after it is a fresh one. */
  lateArmed?: boolean
  /** Coming down on a rail: the air time (from the pop) by which it must be caught. */
  last: number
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
  /** Velocity relative to the sliding point during entry, m/s. */
  settleRate?: Vec3
  /** How far the skis still need to turn into their rail stance, radians. */
  headingRemainder?: number
  /** Catch pose and horizontal drift before the skis settle into the stance. */
  entry?: { angle: number; x: number; z: number; vx: number; vz: number }
  /** Shared-stick balance just before the crouch began. */
  balanceInput?: number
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
  return tracksRail(hit, position, velocity) ? hit : null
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

/**
 * The spin (rad/s, signed) a wind-up held `held` seconds in the crouch throws at the lip on the
 * regular controls (`Feel.carry`): a light one about a 180's worth, a full one a 360's, on a
 * kicker of any size. Less than a light one throws nothing.
 */
export function throwSpin(held: number): number {
  const minimum = FREESTYLE.windupFull * FREESTYLE.windupMinShare
  if (Math.abs(held) < minimum) return 0
  const t = Math.min(1, (Math.abs(held) - minimum) / (FREESTYLE.spinWindupFull - minimum))
  return Math.sign(held) * (FREESTYLE.throwMin + (FREESTYLE.throwMax - FREESTYLE.throwMin) * t)
}

/** The flip (rad/s, signed) that forward or back held `held` seconds in the crouch throws with the pop on the regular controls. */
export function throwFlip(held: number): number {
  const share = Math.min(1, Math.abs(held) / FREESTYLE.windupFull)
  if (share < FREESTYLE.windupMinShare) return 0
  const t = (share - FREESTYLE.windupMinShare) / (1 - FREESTYLE.windupMinShare)
  return Math.sign(held) * (FREESTYLE.flipThrowMin + (FREESTYLE.flipThrowMax - FREESTYLE.flipThrowMin) * t)
}

/** Hold through: the spin (rad/s, signed) the trick stick `x` (-1..1) throws at a lip, by how far it is pushed. */
export function holdSpinThrow(x: number): number {
  const push = Math.abs(x)
  if (push < FREESTYLE.holdDead) return 0
  const t = Math.min(1, (push - FREESTYLE.holdDead) / (1 - FREESTYLE.holdDead))
  return Math.sign(x) * (FREESTYLE.holdThrowMin + (FREESTYLE.holdThrowMax - FREESTYLE.holdThrowMin) * t)
}

/** Hold through: seconds to turn `dist` from rest at a steady `rate` and stop on it. */
function holdTime(dist: number, rate: number, brake: number): number {
  return dist / rate + rate / (2 * brake) + rate / (2 * FREESTYLE.holdRamp)
}

/**
 * Hold through: the flip's rate (rad/s), `holdFlipBase` or as much faster (to `holdFlipMax`) as it takes
 * to get once round and stop in `left` seconds; 0 when none does (a small jump).
 */
export function holdFlipThrow(left: number): number {
  for (let rate = FREESTYLE.holdFlipBase; rate <= FREESTYLE.holdFlipMax + 1e-6; rate += 0.2) {
    if (holdTime(Math.PI * 2, rate, FREESTYLE.holdFlipSettle) <= left) return rate
  }
  return 0
}

/**
 * Steer + body's landing assist: the landable stop (a multiple of `unit`) that asks the least
 * change of `rate` to be round in `left` seconds. It never asks for more than `max`, and turns back only when
 * the stop ahead is further out of reach than the one behind.
 * (It used to take the stop behind whenever the rotation was under a quarter of the way to the
 * next, unwinding up to 45 degrees of spin backwards before the landing.)
 */
function easiestStop(angle: number, rate: number, unit: number, left: number, max: number): number {
  if (Math.abs(rate) < 0.5) return Math.round(angle / unit) * unit
  const dir = Math.sign(rate)
  const coast = angle + rate * left
  let best = Number.NaN
  let cost = Infinity
  for (let k = Math.floor(Math.min(angle, coast) / unit) - 1; k <= Math.ceil(Math.max(angle, coast) / unit) + 1; k++) {
    // Signed along the rotation: a stop behind costs the whole of the rate and more, so it is only
    // taken when the one ahead is out of reach (a hop over a bump with a little spin stays forward).
    const want = (dir * (k * unit - angle)) / left
    if (want > max) continue
    const change = Math.abs(want - Math.abs(rate))
    if (change < cost) {
      cost = change
      best = k * unit
    }
  }
  return Number.isNaN(best) ? nearestMultiple(angle, unit, rate) : best
}

/** Seconds to turn `dist` radians from `speed` (rad/s, toward it) and stop there, braking at `decel`; a slow rotation is taken to pick up. */
function settleTime(dist: number, speed: number, decel: number, max: number): number {
  if (dist <= 0) return 0
  const stop = (speed * speed) / (2 * decel)
  if (stop >= dist) return (2 * dist) / Math.max(speed, 1e-3)
  const cruise = Math.max(speed, Math.min(max, Math.sqrt(decel * dist)))
  return (dist - (cruise * cruise) / (2 * decel)) / cruise + cruise / decel
}

/**
 * The stop (a multiple of `unit`) a rotation at `angle` turning at `rate` comes to rest on: the
 * first one past where it would stop slowing at `aim` (a stop passed by no more than `stopSlack`
 * is kept), stepping back while it cannot be reached in `left` seconds braking at `settle`, as
 * long as it is not behind where braking that hard would stop it. Slow, the nearest one.
 */
function restingStop(angle: number, rate: number, aim: number, settle: number, unit: number, left: number, max: number): number {
  if (Math.abs(rate) < 0.25) return Math.round(angle / unit) * unit
  const dir = Math.sign(rate)
  const natural = angle + (dir * rate * rate) / (2 * aim)
  let goal = (dir > 0 ? Math.ceil(natural / unit - 1e-9) : Math.floor(natural / unit + 1e-9)) * unit
  const before = goal - dir * unit
  if (dir * (natural - before) < FREESTYLE.stopSlack && dir * (before - angle) > -FREESTYLE.stopSlack) goal = before
  const hardest = angle + (dir * rate * rate) / (2 * settle)
  while (settleTime(dir * (goal - angle), Math.abs(rate), settle, max) > left + 0.05) {
    const back = goal - dir * unit
    if (dir * (back - hardest) < -FREESTYLE.stopSlack) break
    goal = back
  }
  return goal
}

/** Set the initial assisted half-turn count on the first trajectory estimate. A light
 * throw on the large kicker is a 180, a medium one on the XL is a 360. */
function spinStop(air: AirState, left: number): number {
  const rate = Math.abs(air.spinRate)
  if (!air.spinCruise) {
    return restingStop(air.spin, air.spinRate, FREESTYLE.spinCarry, FREESTYLE.spinSettle, Math.PI, left, FREESTYLE.spinRateMax)
  }
  // Leave a margin for drag on long flights. The ballistic estimate omits it.
  const room = Math.max(0, left - Math.max(0, left - 1.5) * 0.24 - rate / (2 * FREESTYLE.holdSpinSettle))
  const halves = Math.max(1, Math.floor(rate * room / Math.PI))
  return Math.sign(air.spinRate) * Math.min(halves, air.leftPop?.initialHalves ?? Infinity) * Math.PI
}

/** Keep the launch rate until it is time to open out. Avoid reversing or
 * snapping to the target if the ground arrives earlier than predicted. */
function coast(rate: number, distance: number, brake: number, dt: number) {
  if (distance * rate <= 0) return 0
  const limit = Math.sqrt(2 * brake * Math.abs(distance) + (brake * dt / 2) ** 2) - brake * dt / 2
  return Math.sign(rate) * Math.min(Math.abs(rate), limit, Math.abs(distance) / dt)
}

/** Whether a held rotation has time for another `unit` past `remaining` radians. */
function roomForMore(remaining: number, unit: number, speed: number, top: number, accel: number, brake: number, left: number): boolean {
  const ramp = (top - speed) / accel
  return remaining + unit <= top * (left - top / (2 * brake)) - 0.5 * accel * ramp * ramp
}

/** The landing estimate leaves out drag, so a long air ends a little sooner than it says. */
function realLeft(left: number): number {
  return left - Math.max(0, left - 1.5) * 0.16
}

/**
 * The default controls: once the turns are settled, spread them over the air that is left and open out into the
 * landing, so nothing stops dead and hangs (Stu, 2026-12-22: big spins, no stopping in the air).
 */
function floatRound(speed: number, distance: number, left: number, floor: number, dt: number): number {
  if (distance <= 0 || speed <= 0) return speed
  left = realLeft(left)
  const open = Math.min(FREESTYLE.openTime, left * 0.5)
  const cruise = Math.max(floor, distance / Math.max(left - open / 2, 0.05))
  if (left > open) return speed > cruise ? Math.max(cruise, speed - FREESTYLE.floatEase * dt) : speed
  // Slow evenly to rest on the stop, as long as that is round in time.
  return (2 * distance) / speed <= left + dt ? Math.max(0.3, speed - ((speed * speed) / (2 * distance)) * dt) : speed
}

// Keep the launch axis. Add one landable step before braking, accounting for
// the time to accelerate and open out. Never restart a rotation that stopped.
function carryHeld(air: AirState, flip: boolean, rate: number, left: number, dt: number) {
  const pop = air.leftPop
  const holding = pop ? pop.holding && !pop.finish && air.time - (pop.setAt ?? 0) >= 0.23
    : Boolean(air.stick?.held) && air.time - (air.stick?.at ?? 0) >= FREESTYLE.holdOn
  if (!holding || !rate || !Number.isFinite(left)) return rate
  const dir = Math.sign(rate)
  const speed = Math.abs(rate)
  const goal = flip ? air.flipGoal : air.spinGoal
  const angle = flip ? air.flip : air.spin - (air.spinTrim ?? 0)
  const unit = flip ? 2 * Math.PI : Math.PI
  const brake = flip ? FREESTYLE.holdFlipSettle : FREESTYLE.holdSpinSettle
  const top = flip ? (pop ? 10.6 : FREESTYLE.heldFlipTop) : FREESTYLE.heldSpinTop
  const accel = flip ? 24 : 7
  if (goal === undefined) return dir * Math.min(top, speed + accel * dt)
  const remaining = (goal - angle) * dir
  const next = goal + dir * unit
  // The default controls stop at a double.
  const capped = flip && !pop && Math.abs(next) > 4 * Math.PI + 0.1
  if (remaining <= 0) return rate
  if (capped || !roomForMore(remaining, unit, speed, top, accel, brake, left)) {
    return pop || air.stick?.squeeze ? rate : dir * floatRound(speed, remaining, left, flip ? FREESTYLE.floatFlip : FREESTYLE.floatRate, dt)
  }
  if (remaining <= speed * 0.23 + speed * speed / (2 * brake)) {
    if (flip) air.flipGoal = next
    else air.spinGoal = next
  }
  return dir * Math.min(top, speed + accel * dt)
}

// Open out over the available airtime. Integrating smoothstep velocity keeps
// both ends of the slowdown gentle and preserves the exact committed angle.
// Layout E sets a single axis, so spin and flip share one finish per jump.
function openOut(air: AirState, rate: number, distance: number, brake: number, left: number, dt: number) {
  const pop = air.leftPop
  if (!pop || rate * distance <= 0 || !Number.isFinite(distance)) return coast(rate, distance, brake, dt)
  if (!pop.finish) {
    const duration = 2 * distance / rate
    // Spend part of the spotting margin on the last few degrees of yaw.
    // Keep the original margin for flips so the rider is upright before contact.
    const spin = Boolean(pop.initialHalves)
    const room = spin ? Math.min(0.88, left + FREESTYLE.spotTime - 0.035) : Math.min(0.76, left)
    const fits = duration <= room && duration >= 1.5 * Math.abs(rate) / brake
    // Leave the stick live only while another half-turn could still fit.
    const top = FREESTYLE.heldSpinTop
    const canExtend = spin ? Math.abs(distance) + Math.PI <= top * (left - top / (2 * brake)) : left > 0.64
    if (!fits || (pop.holding && canExtend)) return coast(rate, distance, brake, dt)
    pop.finish = { duration, elapsed: 0, angle: distance }
  }
  const finish = pop.finish
  finish.elapsed += dt
  const t = Math.max(0, 1 - finish.elapsed / finish.duration)
  const remaining = finish.angle * t ** 3 * (2 - t)
  return (distance - remaining) / dt
}

/** The default controls' stick in the air: a late push just after the lip, then only whether the throw is still held. */
function stepStick(air: AirState, steer: number, pitch: number, left: number) {
  const stick = (air.stick ??= { x: false, y: false, held: true, at: 0 })
  if (Math.abs(steer) < 0.2) stick.x = true
  if (Math.abs(pitch) < 0.2) stick.y = true
  const spinning = Math.abs(air.coastRate ?? air.spinRate) > 0
  const flipping = Boolean(air.flipThrow) || Math.abs(air.flipRate) > 0
  if (!spinning && !flipping) {
    if (air.time > FREESTYLE.lipGrace) return
    const sideways = Math.abs(steer) >= Math.abs(pitch)
    // As light as still gets half way round: a small jump needs a quicker one.
    let rate: number = FREESTYLE.throwMin
    while (rate < FREESTYLE.spinRateMax && settleTime(Math.PI, rate, FREESTYLE.spinSettle, rate) > left) rate += 0.5
    if (sideways && stick.x && Math.abs(steer) >= 0.4 && rate < FREESTYLE.spinRateMax) {
      stick.wind = 'light'
      air.spinRate = Math.sign(steer) * rate
      air.coastRate = undefined
      air.spinGoal = undefined
      stick.at = air.time
      stick.held = true
    } else if (!sideways && stick.y && Math.abs(pitch) >= 0.4 && (air.popUp ?? 0) > 0) {
      // Forward and back are the tuck and the brake as well, so only a pop makes them a flip.
      air.flipThrow = Math.sign(pitch) * FREESTYLE.flipThrowMin
      stick.at = air.time
      stick.held = true
    }
    return
  }
  const way = spinning ? Math.sign(air.coastRate ?? air.spinRate) * steer : Math.sign(air.flipThrow || air.flipRate) * pitch
  if (way < 0.35) stick.held = false
}

/** How hard a spin opens out onto its stop, rad/s². */
function spinBrake(air: AirState) {
  return air.stick?.squeeze ? FREESTYLE.squeezeBrake : air.spinCruise ? FREESTYLE.holdSpinSettle : FREESTYLE.spinSettle
}

/** The default controls: fit the spin to the air as the landing estimate settles, so it is neither cut short nor left hanging. */
function fitSpin(air: AirState, rate: number, left: number, dt: number): number {
  const stick = air.stick!
  const since = air.time - stick.at
  const dir = Math.sign(rate)
  const speed = Math.abs(rate)
  if (since <= FREESTYLE.throwSettle) {
    // The first estimate can be a fifth of a second out on a small jump. Count the turns from the throw.
    const angle = air.spin - (air.spinTrim ?? 0)
    air.spinGoal = spinStop({ ...air, spin: 0, spinRate: rate }, left + Math.abs(angle) / speed)
    if (stick.wind === 'light') air.spinGoal = dir * Math.PI
    // Half a turn short of a 360 that would just make it round by the landing.
    const short = 2 * Math.PI - dir * angle
    stick.squeeze = stick.wind === 'full' && Math.abs(air.spinGoal) < 6 &&
      short / FREESTYLE.squeezeTop + (FREESTYLE.squeezeTop - speed) ** 2 / (2 * FREESTYLE.squeezeAccel * FREESTYLE.squeezeTop) < left + FREESTYLE.spotTime
    if (stick.squeeze) air.spinGoal = dir * 2 * Math.PI
  }
  let brake = spinBrake(air)
  let distance = dir * (air.spinGoal! - (air.spin - (air.spinTrim ?? 0)))
  if (distance <= 0) return rate
  let top: number = stick.squeeze ? FREESTYLE.squeezeTop : FREESTYLE.spinRateMax
  const time = (d: number, v: number) => d / v + v / (2 * brake)
  // A half turn that no longer fits is dropped while there is still room to stop short of it.
  let late = stick.squeeze ? distance / top > left + FREESTYLE.spotTime + 0.02 : time(distance, top) > left + FREESTYLE.spotTime / 2
  // A 360 that only just misses is squeezed round, not given up at the 180 with half the air left.
  if (late && !stick.squeeze && stick.wind !== 'light' && Math.abs(air.spinGoal!) < 7 && distance / FREESTYLE.squeezeTop < left + FREESTYLE.spotTime - 0.02) {
    stick.squeeze = true
    brake = FREESTYLE.squeezeBrake
    top = FREESTYLE.squeezeTop
    late = false
  }
  if (late && distance - Math.PI > speed * speed / (2 * brake)) {
    air.spinGoal! -= dir * Math.PI
    distance -= Math.PI
  }
  if (time(distance, speed) > left) return dir * Math.min(top, speed + (stick.squeeze ? FREESTYLE.squeezeAccel : FREESTYLE.spinAccel) * dt)
  if (stick.held || stick.squeeze || since <= FREESTYLE.throwSettle) return rate
  return dir * floatRound(speed, distance, left, FREESTYLE.floatRate, dt)
}

function committedSpin(air: AirState, pose: number, dt: number, assist: boolean, left: number) {
  let base = air.coastRate ?? air.spinRate
  if (base === 0) return
  if (air.spinGoal === undefined && assist && Number.isFinite(left)) air.spinGoal = spinStop(air, left)
  if (air.stick && assist && Number.isFinite(left)) base = fitSpin(air, base, left, dt)
  base = carryHeld(air, false, base, left, dt)
  const trim = air.spinTrim ?? 0
  const distance = air.spinGoal === undefined ? Math.sign(base) * Infinity : air.spinGoal - (air.spin - trim)
  const rate = openOut(air, base, distance, spinBrake(air), left, dt)
  // Body shape changes inertia, never the direction or the planned number of turns.
  // Integrate separately so finishing assistance cannot erase a small correction.
  const factor = approach(air.inertiaTrim ?? 0, clamp(pose, -1, 1) * 0.045, 0.3 * dt)
  const turn = rate * factor * dt * Math.max(0, 1 - Math.abs(trim) / 0.21)
  air.spinTrim = trim + turn
  air.inertiaTrim = factor
  air.coastRate = rate
  air.spinRate = rate + turn / dt
}

function committedFlip(air: AirState, left: number, dt: number) {
  if (air.flipThrow) {
    const wound = Math.abs(air.flipThrow)
    const fits = wound <= 1 || settleTime(2 * Math.PI, wound, FREESTYLE.flipSettle, FREESTYLE.flipRateMax) <= left
    const rate = fits ? holdFlipThrow(left) : 0
    // A fully wound classic flip can commit to two turns on a long flight.
    const twice = air.time <= FREESTYLE.popLate + dt && wound >= FREESTYLE.flipThrowMax && Number.isFinite(left) && holdTime(4 * Math.PI, rate, FREESTYLE.holdFlipSettle) <= left
    air.flipRate = Math.sign(air.flipThrow) * rate
    air.flipGoal = Math.sign(air.flipThrow) * (twice ? 4 : 2) * Math.PI
    air.flipThrow = undefined
  }
  if (air.flipGoal !== undefined) {
    let rate = carryHeld(air, true, air.flipRate, left, dt)
    if (air.stick && Number.isFinite(left)) {
      const dir = Math.sign(rate)
      const speed = Math.abs(rate)
      const distance = dir * (air.flipGoal - air.flip)
      // Behind time: pull in and turn faster, rather than land short of upright.
      if (distance > 0 && distance / speed + speed / (2 * FREESTYLE.holdFlipSettle) > realLeft(left)) rate = dir * Math.min(FREESTYLE.heldFlipTop, speed + FREESTYLE.flipAccel * dt)
      else if (!air.stick.held) rate = dir * floatRound(speed, distance, left, FREESTYLE.floatFlip, dt)
    }
    air.flipRate = openOut(air, rate, air.flipGoal - air.flip, FREESTYLE.holdFlipSettle, left, dt)
  }
}

/**
 * Rotate in the air. The regular controls (`Feel.carry`) turn with momentum from takeoff; steer +
 * body sets the rate with the stick, and in the last moments before landing a smooth assist
 * brings it round to a landable angle. Grabs are kept in order (`AirState.grabs`).
 */
export function stepRotation(
  air: AirState,
  input: { steer: number; pitch: number; grab: boolean; grabKind?: GrabKind; momentum?: boolean; feel?: Feel; hold?: boolean; posture?: number; classic?: boolean },
  dt: number,
  assist: boolean,
): number {
  air.time += dt
  const feel = input.feel ?? FEEL.sim
  const carry = feel.carry && !input.momentum
  // Pitch during an established spin tilts the spin axis (a cork) instead of
  // starting a flip. Letting go brings the axis back level for the landing.
  const spinning = Math.abs(air.spinRate) > FREESTYLE.corkSpinRate
  // Two-stick skis: a cork is the stick held on the diagonal. Straight back or forward is a flip even
  // out of a thrown spin, which then eases off.
  const flipOnly = Boolean(input.momentum) && Math.abs(input.steer) < 0.05
  // Both pushed together from the start is a cork too, before the spin is up to speed: it used to be
  // a race between the two rates, a cork off a small jump and a flip with a spin off a big one.
  const together = Math.abs(input.steer) > 0.4 && Math.abs(air.flipRate) < FREESTYLE.corkFlipRate
  const tilt = carry ? air.lipCork ?? 0 : (spinning || together) && !flipOnly && Math.abs(input.pitch) > 0.4 && Math.abs(air.flip) < 0.3 ? Math.sign(input.pitch) : 0
  const corkTarget = carry ? tilt * clamp((air.timeToLand - 0.08) / 0.5, 0, 1) : tilt
  const corking = corkTarget !== 0
  air.cork = approach(air.cork, corkTarget, (corking ? FREESTYLE.corkIn : FREESTYLE.corkOut) * dt)
  if (Math.abs(air.cork) > 0.5) air.corkTime += dt
  // A hop that turns out to be a real jump is spun by hand, as any other air.
  if (air.quick && !air.quickRail && air.time <= dt && air.timeToLand > FREESTYLE.hop180MaxAir) air.quick = 0
  const quick = air.quick ?? 0
  const hop180 = quick !== 0
  const accel = feel.rotationAccel
  let pushed = false

  if (carry) {
    const left = Math.max(air.timeToLand - FREESTYLE.spotTime, 0.02)
    if (!hop180 && !air.rail) {
      if (input.classic) stepStick(air, input.steer, input.pitch, left)
      committedSpin(air, input.grab ? 0 : input.posture ?? 0, dt, assist, left)
      committedFlip(air, left, dt)
      pushed = Math.abs(air.spinRate) > 1 || Math.abs(air.flipRate) > 1
    }
  } else {
    const authority = Math.abs(air.spinRate) > 0.5 ? 1 : feel.airAuthority
    // Two-stick skis: a spin keeps its momentum with the stick let go; the stick only speeds it up or slows it.
    // Pulled straight back or pushed straight forward is asking for a flip, so the spin eases off as it
    // does on one stick: a little spin carried off the lip must not turn every flip into a cork.
    const coasting = input.momentum && Math.abs(input.steer) < 0.05 && Math.abs(input.pitch) < 0.05
    const spinTarget = coasting ? air.spinRate : input.steer * FREESTYLE.spinRateMax * authority
    let flipAccel: number = FREESTYLE.flipAccel * accel
    let flipTarget = corking || (Math.abs(air.cork) > 0.05 && !flipOnly) ? 0 : input.pitch * FREESTYLE.flipRateMax
    // Let go mid-flip, it carries on round to the next upright and settles there (or eases back, let go
    // in the first quarter), rather than hanging where it was left or coasting past and rocking back.
    if (Math.abs(input.pitch) < 0.05 && !corking && Math.abs(air.cork) <= 0.05 && Math.abs(air.flip) > FREESTYLE.flipFinishFrom) {
      const left = nearestMultiple(air.flip, Math.PI * 2, air.flipRate) - air.flip
      flipTarget = Math.abs(left) < 0.02 ? 0 : Math.sign(left) * Math.min(FREESTYLE.flipRateMax, Math.sqrt(2 * FREESTYLE.flipBrake * Math.abs(left)) * 0.85)
      flipAccel = FREESTYLE.flipBrake
    }
    pushed = Math.abs(input.steer) > 0.15 || Math.abs(input.pitch) > 0.3
    const window = assist && air.timeToLand < feel.assistWindow
    if (!window) {
      air.spinRate = approach(air.spinRate, spinTarget, FREESTYLE.spinAccel * accel * dt)
      air.flipRate = approach(air.flipRate, flipTarget, flipAccel * dt)
      air.spinGoal = undefined
      air.flipGoal = undefined
    } else {
      // The landing assist: the rotation comes round to the nearest landable angle, timed to the
      // touchdown, as fast as `assistAccel` allows a change of rate (it used to jump there at once).
      const left = Math.max(air.timeToLand, 0.05)
      // An air that starts inside the window (a hop, a bump) keeps the old rule: it lands as it left.
      const hop = hop180 || air.time < 0.05
      air.spinGoal ??= hop ? nearestMultiple(air.spin, Math.PI, air.spinRate) : easiestStop(air.spin, air.spinRate, Math.PI, left, FREESTYLE.spinRateMax * 1.2)
      air.flipGoal ??= hop ? nearestMultiple(air.flip, Math.PI * 2, air.flipRate) : easiestStop(air.flip, air.flipRate, Math.PI * 2, left, FREESTYLE.flipRateMax * 1.2)
      const spinWant = clamp((air.spinGoal - air.spin) / left, -FREESTYLE.spinRateMax * 1.2, FREESTYLE.spinRateMax * 1.2)
      const flipWant = clamp((air.flipGoal - air.flip) / left, -FREESTYLE.flipRateMax * 1.2, FREESTYLE.flipRateMax * 1.2)
      if (!hop180) air.spinRate = approach(air.spinRate, spinWant, FREESTYLE.assistAccel * dt)
      air.flipRate = approach(air.flipRate, flipWant, FREESTYLE.assistAccel * 0.75 * dt)
      air.cork = approach(air.cork, 0, (Math.abs(air.cork) / left) * dt * 1.2)
    }
  }

  if (hop180) {
    // Half a turn (or a rail spin's quarters), paced to be round just before the skis touch; the stick is not needed.
    const early = air.quickRail ? FREESTYLE.railSpinEarly : FREESTYLE.hop180Early
    const rateMax = air.quickRail ? FREESTYLE.railSpinRateMax : FREESTYLE.hop180RateMax
    const left = Math.max(air.timeToLand - early, 0.03)
    if (air.quickRail && air.rail?.catches) {
      // Spend the early finish allowance on easing the turn right up to contact.
      // The area under this speed curve matches the old constant-rate budget.
      const before = railTurnTime(air.timeToLand)
      const after = railTurnTime(air.timeToLand - dt)
      const fraction = before > 0 ? (before - after) / before : 1
      air.spinRate = clamp((quick - air.spin) * fraction / dt, -rateMax, rateMax)
    } else air.spinRate = clamp((quick - air.spin) / left, -rateMax, rateMax)
  }
  const dSpin = air.spinRate * dt
  air.spin += dSpin
  air.flip += air.flipRate * dt
  air.timeToLand -= dt
  stepGrabs(air, input.grab, input.grabKind, dt)
  // The body: pulled in to drive a rotation or hold a grab, opened out to spot the landing.
  const spotting = air.timeToLand < 0.45 || (!pushed && Math.abs(air.spinRate) < 1.2 && Math.abs(air.flipRate) < 1.2)
  const shapeTarget = input.grab ? 1 : carry && input.posture ? (input.posture > 0 ? 0.95 : 0.1) : pushed ? 0.75 : spotting ? 0.1 : 0.35
  air.shape = approach(air.shape ?? 0.3, shapeTarget, 4 * dt)
  return dSpin
}

/**
 * Keep the grabs of one air in order. A grab is chosen when it starts (`grabKind`); a different
 * one after it (another hand, another direction, or the second hand joining for a truck driver)
 * is a change. A tap shorter than 0.15 s is not a grab. `grab` is the one held now (or last).
 */
function stepGrabs(air: AirState, grabbing: boolean, kind: GrabKind | undefined, dt: number): void {
  // States built by hand (tests) carry only `grab` and `grabTime`: left as they are until a grab starts.
  if (!air.grabs && !grabbing) return
  const chain = (air.grabs ??= air.grab ? [{ kind: air.grab, time: air.grabTime }] : [])
  let last = chain[chain.length - 1]
  if (grabbing) {
    const now = kind ?? 'mute'
    if (!last || last.kind !== now) {
      // A tap of another grab on the way is dropped, and the grab it interrupted carries on.
      if (last && last.time < 0.15) {
        chain.pop()
        last = chain[chain.length - 1]
      }
      if (!last || last.kind !== now) {
        last = { kind: now, time: 0 }
        chain.push(last)
      }
    }
    last.time += dt
  } else if (last && last.time < 0.15) chain.pop()
  air.grabTime = chain.reduce((sum, g) => sum + g.time, 0)
  air.grab = chain.length ? chain[chain.length - 1].kind : null
}

/** The grabs of an air that count (held `grabMinTime` or more), in order. */
export function grabChain(air: Pick<AirState, 'grabs' | 'grab' | 'grabTime'>): GrabKind[] {
  if (!air.grabs) return air.grab && air.grabTime >= FREESTYLE.grabMinTime ? [air.grab] : []
  return air.grabs.filter((g) => g.time >= FREESTYLE.grabMinTime).map((g) => g.kind)
}

/** The grab held longest this air, if it counts. */
export function mainGrab(air: Pick<AirState, 'grabs' | 'grab' | 'grabTime'>): GrabKind | null {
  if (!air.grabs) return air.grab && air.grabTime > 0.3 ? air.grab : null
  let best: { kind: GrabKind; time: number } | null = null
  for (const g of air.grabs) if (g.time >= FREESTYLE.grabMinTime && (!best || g.time > best.time)) best = g
  return best && air.grabTime > 0.3 ? best.kind : null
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
  let gap = Infinity
  for (let t = step; t <= horizon; t += step) {
    x += velocity.x * step
    z += velocity.z * step
    vy -= PHYSICS.gravity * step
    y += vy * step
    const ground = sampleTerrain(x, z)
    if (!ground) return Infinity
    const now = y - ground.height
    // Between the last step above the snow and this one: where the gap closed, so the timing is not up to a step late.
    if (now <= 0) return Number.isFinite(gap) && gap > 0 ? t - step + (step * gap) / (gap - now) : t
    gap = now
  }
  return Infinity
}

/**
 * Seconds until a rider on the snow at `position`, moving at `velocity`, leaves it at a lip: where
 * the snow ahead falls away faster than the skis can follow, as `stepGround` judges a takeoff. It
 * walks the surface ahead for up to `horizon` seconds; Infinity when there is none (or under
 * 4 m/s). Mogul crests do not count: the legs soak those up.
 */
export function lipAhead(sampleTerrain: SampleTerrain, position: Vec3, velocity: Vec3, horizon: number, step = 0.3): number {
  const flat = Math.hypot(velocity.x, velocity.z)
  if (flat < 4 || horizon <= 0) return Infinity
  const ux = velocity.x / flat
  const uz = velocity.z / flat
  const speed = Math.hypot(velocity.x, velocity.y, velocity.z)
  const reach = flat * horizon
  let here = sampleTerrain(position.x, position.z)
  for (let d = 0; here && d <= reach; d += step) {
    const next = sampleTerrain(position.x + ux * (d + 0.25), position.z + uz * (d + 0.25))
    if (!next) return Infinity
    // The skis here run along the snow the way they are going.
    const n = here.normal
    const rise = -(n.x * ux + n.z * uz) / Math.max(n.y, 0.05)
    const along = Math.hypot(1, rise)
    const m = next.normal
    const away = (speed * (ux * m.x + rise * m.y + uz * m.z)) / along
    const bump = (next.mogulHeight ?? 0) > 0.06 && !next.ramp
    if (!bump && away > FREESTYLE.takeoffNormalSpeed) return d / flat
    here = sampleTerrain(position.x + ux * (d + step), position.z + uz * (d + step))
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

  const efhPerfectLimit = (FREESTYLE.efhPerfect + (feel.carry ? FREESTYLE.efhPerfectLong * clamp(air.time - 2, 0, 1) : 0)) * slack

  let grade: LandingGrade
  if ((spinErrDeg < 10 * slack || slow) && flipErrDeg < 12 * slack && efh < efhPerfectLimit && !grabHeld) grade = 'perfect'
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

/**
 * Trick name such as "Switch 540 Mute" or "Backflip Japan"; two-stick skis add a leg pose ("360
 * Daffy") and a takeoff ("Nollie 360"). Two or more grabs in one air (`grabs`, in order) are named
 * as a change: "360 Mute to Japan", "Nose to Tail Grab". On a snowboard (`board`) the back hand's
 * grabs take their snowboard names: "360 Indy", "Mute to Stalefish".
 */
export function trickName(spin: number, flip: number, grab: GrabKind | null, switchTakeoff: boolean, corkTime = 0, pose: LegPose | null = null, prefix = '', grabs: readonly GrabKind[] = [], board = false): string {
  const names = board ? BOARD_GRAB_NAMES : GRAB_NAMES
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
  if (grabs.length >= 2) parts.push(grabs.map((g, i) => (i < grabs.length - 1 ? names[g].replace(/ Grab$/, '') : names[g])).join(' to '))
  else if (grab) parts.push(names[grab])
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

/**
 * The same grabs on a snowboard, where the back hand's have their own names: on the toe edge
 * between the feet an Indy (a Critical on skis), on the heel edge a Stalefish (a Safety on skis).
 */
export const BOARD_GRAB_NAMES: Record<GrabKind, string> = { ...GRAB_NAMES, critical: 'Indy', safety: 'Stalefish' }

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
  const base = 120 * air.time + 280 * spinHalf + 900 * flips + grabPoints(air) + posePoints
  const cork = corkLevel(Math.round(Math.abs(air.spin) / Math.PI) * 180, air.corkTime)
  return Math.round(base * GRADE_FACTOR[grade] * (cork === 2 ? 1.7 : cork === 1 ? 1.35 : 1))
}

/**
 * Points for the grabs of an air: each counted grab by the seconds held and its style (2 s in all
 * at most, 2.4 s across a change), and `grabChangePoints` for every change.
 */
function grabPoints(air: AirState): number {
  const chain = (air.grabs ?? []).filter((g) => g.time >= FREESTYLE.grabMinTime)
  if (chain.length < 2) return 320 * Math.min(air.grabTime, 2) * (air.grab ? GRAB_STYLE[mainGrab(air) ?? air.grab] : 1)
  let left = 2.4
  let points = 0
  for (const g of chain) {
    const held = Math.min(g.time, left)
    left -= held
    points += 320 * held * GRAB_STYLE[g.kind]
  }
  return points + FREESTYLE.grabChangePoints * (chain.length - 1)
}

/** Roll onto a rail if the skis meet its top and travel along it. */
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
  const length = railLength(hit.rail)
  const remaining = vAlong > 0 ? length - hit.s : hit.s
  if (remaining < 0.25) return null
  // At a clamped end the foot position can still be short of the rail.
  if (hit.s === 0 || hit.s === length) {
    const end = hit.rail.points[hit.s === 0 ? 0 : hit.rail.points.length - 1]
    const dx = position.x - end.x
    const dz = position.z - end.z
    if ((dx * hit.tangent.x + dz * hit.tangent.z) * Math.sign(vAlong) < -0.002) return null
  }
  return tracksRail(hit, position, velocity) ? captureRail(hit, velocity, heading) : null
}

function tracksRail(hit: RailHit, position: Vec3, velocity: Vec3): boolean {
  if (Math.hypot(velocity.x, velocity.z) < 1) return false
  const tangentHeading = Math.atan2(-hit.tangent.x, hit.tangent.z)
  const travelOff = Math.abs(wrapAngle(Math.atan2(-velocity.x, velocity.z) - tangentHeading))
  const align = (FREESTYLE.railAlignDeg * Math.PI) / 180
  if (travelOff > align && Math.PI - travelOff > align) return false
  if (hit.offset === 0) return true
  const { point } = railAt(hit.rail, hit.s)
  const dx = position.x - point.x
  const dz = position.z - point.z
  // Leave an edge miss alone if its momentum takes it immediately outside the catch width.
  const leaving = Math.max(0, (dx * velocity.x + dz * velocity.z) / hit.offset)
  return hit.offset + leaving * FREESTYLE.railContactTime <= FREESTYLE.railReach + hit.rail.width / 2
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
    headingRemainder: wrapAngle(skiOff - headingOffset),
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
  // A lean to save, never a fall: already leaning the way it tips, it tips no faster than leaves time to catch it.
  if (rail.balance * rail.balanceRate > 0 && feel.save > 0) {
    const most = (1 - Math.abs(rail.balance)) / feel.save
    rail.balanceRate = clamp(rail.balanceRate, -most, most)
  }
  rail.age = 0
  rail.settle = { x: position.x - point.x, y: position.y - point.y, z: position.z - point.z }
  rail.settleRate = { x: velocity.x - tangent.x * rail.vs, y: velocity.y - tangent.y * rail.vs, z: velocity.z - tangent.z * rail.vs }
  rail.entry = { angle: rail.headingRemainder ?? 0, x: rail.settle.x, z: rail.settle.z, vx: rail.settleRate.x, vz: rail.settleRate.z }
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
  settleRailEntry(rail, dt, feel.settle)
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

  const { balanceLambda: l } = FREESTYLE
  const { damping: c, gain: k } = feel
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

/** Remaining travel at unit rate with a smoothstep slowdown in the last 120 ms. */
function railTurnTime(left: number) {
  const window = 2 * FREESTYLE.railSpinEarly
  if (left >= window) return left - FREESTYLE.railSpinEarly
  const t = Math.max(0, left / window)
  return window * t ** 3 * (1 - t / 2)
}

/** Ease the stance and lateral position separately from the downward impact. */
function settleRailEntry(rail: RailState, dt: number, time: number): void {
  if (time <= 0) {
    rail.entry = undefined
    rail.settle = undefined
    rail.settleRate = undefined
    rail.headingRemainder = undefined
    return
  }
  const { settle, settleRate } = rail
  if (!settle || !settleRate) return
  const entry = rail.entry
  if (entry) {
    const duration = 4.6 * time
    const t = Math.min(1, (rail.age ?? 0) / duration)
    const u = 1 - t
    const weight = u * u * (1 + 2 * t)
    const rate = -6 * t * u / duration
    // Carry the approach velocity briefly. Both the drift and its derivative end at zero.
    const drift = duration * t * u ** 5
    const driftRate = u ** 4 * (1 - 6 * t)
    settle.x = entry.x * weight + entry.vx * drift
    settle.z = entry.z * weight + entry.vz * drift
    settleRate.x = entry.x * rate + entry.vx * driftRate
    settleRate.z = entry.z * rate + entry.vz * driftRate
    rail.headingRemainder = t < 1 ? entry.angle * weight : undefined
    if (t === 1) rail.entry = undefined
  }
  const keep = Math.exp(-dt / time)
  const vertical = settleRate.y + settle.y / time
  settle.y = (settle.y + vertical * dt) * keep
  settleRate.y = (settleRate.y - vertical * dt / time) * keep
  if (!rail.entry && Math.abs(settle.y) < 0.002 && Math.abs(settleRate.y) < 0.02) {
    rail.settle = undefined
    rail.settleRate = undefined
  }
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
