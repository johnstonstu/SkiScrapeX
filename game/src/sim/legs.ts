import { clamp } from './vec'

/**
 * Two-stick skis: an experimental controller mode for skiers (Stu, 2026-12-01). Each stick
 * is one ski. Sideways tips that ski onto an edge; up and down move the weight toward its
 * tip or its tail. Both sticks moved together ski exactly like the one stick: their mean is
 * the steer, and their mean up/down is the forward and back. What the two sticks do
 * differently is technique, after the turn mechanics in game/research/two-stick-skiing.md:
 *
 * - Fore/aft through the turn. Real skiers press the forefoot as the new edges bite and
 *   finish on the heels (Falda-Buscaiot et al. 2017). Weight on the tips at the top of the
 *   turn bites sooner and holds more; on the tips at the bottom the tails let go. Weight on
 *   the tails as the edge releases gives a little speed out of the turn.
 * - Twist (one stick up, one down, like tank tracks): the skis turn under you. Into the
 *   turn it is "outside ski forward, inside foot back": tighter and grippier. Against the
 *   turn it costs grip. With the skis flat it pivots them on the snow.
 * - Stem: the outside stick further over than the inside skids and scrubs speed; both
 *   sticks pointed in is a wedge (snowplough). The inside stick further over than the
 *   outside drops you onto the inside ski and the outside ski slips.
 * - Presses and butters: both sticks up (or down) going straight is a nose (or tail) press.
 *   Hold the press, then push sideways at low speed and the skis swivel round the pressed
 *   end, through switch if you keep going. A flick out of it carries the spin into the air.
 * - In the air the sticks together spin and flip as before; apart they pose the legs:
 *   crossed tips an Iron Cross, tips out a Spread Eagle, one forward one back a Daffy.
 *
 * Every number below is a first guess to tune in play.
 */
export interface LegInput {
  /** [left ski, right ski], -1..1: tipped onto its right edge (+) or its left edge (-). Sideways on that stick. */
  tip: readonly [number, number]
  /** [left ski, right ski], -1..1: weight toward its tip (+) or its tail (-). Up or down on that stick. */
  fore: readonly [number, number]
  /** Steer + body style: the body's lean along the turn, -1 (right out of it) to 1 (right into it). Adds to what the skis already say. */
  lean?: number
  /** Set for a moment when a flick pops: off the tails (ollie) or the tips (nollie). */
  pop?: 'ollie' | 'nollie'
  /** With a pop, -1..1: the sticks swung sideways through the flick, throwing a spin that way. */
  throw?: number
  /**
   * Steer + body: the weight is held partway onto the nose or tail (a manual). -1..1 is where in
   * that band the stick sits: 0 the middle, -1 barely on, 1 nearly a crouch. A manual holds at
   * any speed and has a balance to keep (`LEGS.manual*`); undefined is a plain press.
   */
  manual?: number
}

export const LEGS = {
  /** Half the difference between the sticks' sideways that still counts as parallel: thumbs never match exactly. */
  parallelWindow: 0.12,
  /** Mean sideways over which the skis count as turning (0 below the first, fully turning above the second). */
  turnFrom: 0.15,
  turnFull: 0.45,

  /** Fore/aft. Grip gained at full forward in the top half of the turn, as the tips bite. */
  biteGrip: 0.2,
  /** Turn rate gained at full forward (half of it anywhere in the turn, all of it at the top). */
  tipBite: 0.25,
  /** Grip lost at full forward in the bottom half: the tails let go. */
  tailWash: 0.25,
  /** Turn rate lost at full back at the top of the turn: the tips do not engage. */
  tailRun: 0.35,
  /** Push along the skis while the edge comes off with the weight back, m/s² at full back. */
  reboundAccel: 2.4,
  /** The edge must have been at least this far over for the release to push, degrees. */
  reboundFromDeg: 18,
  /** No rebound below this speed, m/s. */
  reboundMinSpeed: 6,

  /** Twist into the turn: turn rate and grip gained at full twist. */
  twistTighten: 0.3,
  twistGrip: 0.15,
  /** Twist against the turn: turn rate and grip lost at full twist. */
  twistOpen: 0.3,
  twistCounterLoss: 0.25,
  /** With the skis flat, a full twist pivots them on the snow at this rate, rad/s. */
  pivotRate: 2.4,

  /**
   * Steer + body style, on top of the twist and stem the lean is read as: a full lean into the
   * turn adds this much turn rate and grip; a full lean out loses this much grip and scrubs this
   * hard (m/s², times the cosine of the pitch).
   */
  leanTighten: 0.4,
  leanGrip: 0.2,
  leanSlip: 0.25,
  leanScrub: 3.5,

  /** Stem (outside stick further over): grip lost and skid shown at a full stem in a turn. */
  stemGripLoss: 0.25,
  stemSkid: 0.45,
  /** A full wedge (both sticks pointed in) scrubs this much, m/s², times the cosine of the pitch. */
  wedgeDecel: 3.4,
  /** Inside stick further over than the outside: grip lost, and how much sooner the edge washes out. */
  insideGripLoss: 0.3,
  insideWashout: 0.35,
  /** Going straight with the tips pointed apart: the edges fight. */
  splayGripLoss: 0.3,

  /** Mean up or down past this is a press (nose or tail); it also loads a flick pop. */
  pressLevel: 0.55,
  /** A press holds between these speeds, m/s. Faster, up or down is just the weight forward or back. */
  pressMinSpeed: 1.2,
  pressMaxSpeed: 11,
  /** A press must be held this long, near straight, before sideways swivels the skis into a butter, s. */
  butterArm: 0.15,
  /** Butters only below this speed: faster, the edges bite and sideways carves, m/s. */
  butterMaxSpeed: 10,
  /** Swivel rate at full sideways in a butter, rad/s. */
  butterRate: 4.2,
  /** Grip kept in a butter: the skis are flat and only one end is on the snow. */
  butterGrip: 0.25,
  /**
   * The pressed end grinds through the snow as the skis swivel: a butter scrubs up to this
   * much with the skis right across the travel, m/s², times the cosine of the pitch. Enough
   * that a butter about holds its speed on a blue, slows on a green and still gains on a black.
   */
  butterDrag: 3,
  /**
   * A butter let go with the skis more than `settleFromDeg` off the line of travel swivels on,
   * still flat, at `settleRate` (rad/s) to the next heading in line (forward or switch), so it
   * never stops dead on its edges. Less than `settleBackDeg` past a line, it swings back to it.
   */
  settleFromDeg: 8,
  settleBackDeg: 30,
  settleRate: 4.2,
  /** Share of a butter's swivel that a pop carries into the air. */
  butterCarry: 0.9,
  /**
   * A flick passes through the middle on its way to the other side, which ends the press a
   * moment before the pop. For this long after a butter stops, its swivel (fading) is still
   * there for a pop to carry, and the butter waits to score in case it goes into the air, s.
   */
  carryTime: 0.3,
  /** A pop out of a butter swivelling at least this fast (rad/s) hops round a half turn on its own, like a thrown flick. */
  carryHop: 1.5,
  /** Scoring on the snow. */
  pressMinTime: 0.8,
  /**
   * A manual (steer + body: the weight held partway onto the nose or tail). Its balance runs -1
   * (the board dropping flat) to 1 (too far over the end). Left alone it falls away from the
   * middle at `manualTip` per second per unit off, the snow rocks it by up to `manualWobble` per
   * second (growing by `manualTire` of that per second held), and the stick moves it at
   * `manualStick` per second at either end of its band. At -1 the board drops flat (the press
   * ends and scores); at 1 it slips out into a slash: the press ends unscored, the board swings
   * `slashSwing` radians across the travel and back over `slashTime` seconds throwing snow, and
   * `slashScrub` of the speed goes with it. It never crashes (Stu, 2026-12-01).
   */
  manualTip: 0.7,
  manualWobble: 0.3,
  manualTire: 0.15,
  manualStick: 1.6,
  /** A manual that leaves the snow carries on if it is held again within this long, s. */
  manualAir: 1.5,
  /** A manual's pressed end throws this much snow (as a share of a full skid's). */
  manualSpray: 0.2,
  /** A manual above `butterMaxSpeed` butters once the turn passes this; less steers it. */
  manualButterFrom: 0.7,
  slashTime: 0.7,
  slashSwing: 1.2,
  slashScrub: 0.4,
  pressPoints: 45,
  pressMaxTime: 4,
  butterMinDeg: 150,
  butterPoints: 110,
  /** A butter counts up to this far round (a longer one still swivels, but scores and names as this), degrees. */
  butterMaxDeg: 540,

  /** A nollie pops with at least this much of a full crouch's charge (it has no crouch to charge). */
  nollieCharge: 0.6,

  /** In the air: how far apart the sticks must be to pose the legs, and how long a pose must be held to count. */
  poseLevel: 0.6,
  poseMinTime: 0.25,
  /** Points per second of pose, like a grab (capped at 2 s). */
  posePoints: 300,
  /** Spins keep going with the sticks centred (momentum); the sticks speed them up or slow them. */
  spinMomentum: true,
} as const

export type LegPose = 'cross' | 'spread' | 'daffy'

export const POSE_NAMES: Record<LegPose, string> = { cross: 'Iron Cross', spread: 'Spread Eagle', daffy: 'Daffy' }
export const POSE_STYLE: Record<LegPose, number> = { cross: 1.25, spread: 1, daffy: 1.1 }

/** What the two sticks say this step, before speed, slope or turn phase. */
export interface LegTechnique {
  /** Mean sideways: the steer. */
  turn: number
  /** Mean up/down: weight forward (+) or back (-). */
  fore: number
  /** Half the up/down difference, left minus right: + turns the skis right (tank steering). */
  twist: number
  /** Half the sideways difference, left minus right: + the tips point in, - out. */
  inward: number
  /** 0..1, how committed to a turn (the sideways mean). */
  turning: number
  /** 0..1, outside stick further over than the inside (in a turn) or tips in (straight). */
  stem: number
  /** 0..1, a full wedge: both sticks pointed in. */
  wedge: number
  /** 0..1, inside stick further over than the outside (in a turn) or tips out (straight). */
  splay: number
  /** Pressing the tips (1), the tails (-1) or neither (0). */
  press: -1 | 0 | 1
  /** A manual: where the stick sits in its band, -1..1; null for a plain press or none. */
  manual: number | null
  /** The body's lean along the turn, -1..1 (0 with one stick per ski). */
  lean: number
}

export function readLegs(legs: LegInput): LegTechnique {
  const tl = clamp(legs.tip[0], -1, 1)
  const tr = clamp(legs.tip[1], -1, 1)
  const fl = clamp(legs.fore[0], -1, 1)
  const fr = clamp(legs.fore[1], -1, 1)
  const turn = (tl + tr) / 2
  const fore = (fl + fr) / 2
  const inward = (tl - tr) / 2
  const w = LEGS.parallelWindow
  return {
    turn,
    fore,
    twist: (fl - fr) / 2,
    inward,
    turning: clamp((Math.abs(turn) - LEGS.turnFrom) / (LEGS.turnFull - LEGS.turnFrom), 0, 1),
    // Half the stick range apart (one stick over, the other centred) is a full stem or splay.
    stem: clamp((inward - w) / (0.5 - w), 0, 1),
    wedge: clamp((inward - w) / (1 - w), 0, 1),
    splay: clamp((-inward - w) / (0.5 - w), 0, 1),
    press: fore >= LEGS.pressLevel ? 1 : fore <= -LEGS.pressLevel ? -1 : 0,
    manual: legs.manual === undefined ? null : clamp(legs.manual, -1, 1),
    lean: clamp(legs.lean ?? 0, -1, 1),
  }
}

/**
 * Where in the turn the skis are: -1 at the start (pointing across the other way), 0 at
 * the fall line, +1 at the finish. `off` is the skis' angle from the fall line (signed,
 * positive to the skier's right) and `turn` the sideways mean.
 */
export function turnProgress(off: number, turn: number, maxTraverse: number): number {
  if (Math.abs(turn) < 1e-6) return 0
  return clamp((Math.sign(turn) * off) / maxTraverse, -1, 1)
}

/** The ground effects of the sticks for one step. All multipliers are exactly 1 with the sticks together and centred. */
export interface LegEffects {
  grip: number
  washout: number
  yaw: number
  /** Free rotation of the skis on the snow (pivot or butter), rad/s, + to the right. */
  pivot: number
  /** Extra snowplough scrub, m/s² on the flat. */
  wedgeDecel: number
  /** 0..1 skid to show (spray, sound) even when the skis track. */
  skidShown: number
  /** Swivelling round the pressed end. */
  butter: boolean
}

export interface LegContext {
  /** -1..1 turn progress (`turnProgress`). */
  progress: number
  speed: number
  /** The press has been held this long near straight (arms a butter), s. */
  pressHeld: number
  /** Already buttering (stays on while the press is held). */
  buttering: boolean
}

export function legEffects(t: LegTechnique, ctx: LegContext): LegEffects {
  const top = clamp(-ctx.progress / 0.5, 0, 1)
  const bottom = clamp(ctx.progress / 0.5, 0, 1)
  const forward = Math.max(0, t.fore)
  const back = Math.max(0, -t.fore)
  const turning = t.turning
  // Twist measured along the turn: + is outside ski forward, inside foot back.
  const into = clamp(Math.sign(t.turn) * t.twist, -1, 1) * turning
  const intoPlus = Math.max(0, into)
  const intoMinus = Math.max(0, -into)

  let grip = 1
  grip *= 1 + (LEGS.biteGrip * top - LEGS.tailWash * bottom) * forward * turning
  grip *= 1 + LEGS.twistGrip * intoPlus - LEGS.twistCounterLoss * intoMinus
  grip *= 1 - LEGS.stemGripLoss * t.stem * turning
  grip *= 1 - LEGS.insideGripLoss * t.splay * turning
  grip *= 1 - LEGS.splayGripLoss * t.splay * (1 - turning)

  const leanIn = Math.max(0, t.lean) * turning
  const leanOut = Math.max(0, -t.lean) * turning
  grip *= 1 + LEGS.leanGrip * leanIn - LEGS.leanSlip * leanOut

  const washout = 1 - LEGS.insideWashout * t.splay * turning

  let yaw = 1
  yaw *= 1 + LEGS.tipBite * forward * (0.5 + 0.5 * top) * turning - LEGS.tailRun * back * top * turning
  yaw *= 1 + LEGS.twistTighten * intoPlus - LEGS.twistOpen * intoMinus
  yaw *= 1 + LEGS.leanTighten * leanIn
  yaw = Math.max(0.35, yaw)

  // A press held near straight arms a butter: then sideways swivels the skis round the pressed end.
  // Faster than `butterMaxSpeed` only a manual butters, and it takes the stick well over: less than that steers the manual.
  const slow = ctx.speed < LEGS.butterMaxSpeed
  const from = slow ? LEGS.turnFrom : LEGS.manualButterFrom
  const butter = t.press !== 0 && (slow || t.manual !== null) && (ctx.buttering || (ctx.pressHeld >= LEGS.butterArm && Math.abs(t.turn) > from))
  const pivot = butter ? t.turn * LEGS.butterRate : t.twist * LEGS.pivotRate * (1 - turning)

  return {
    grip,
    washout,
    yaw,
    pivot,
    wedgeDecel: LEGS.wedgeDecel * t.wedge + LEGS.leanScrub * leanOut,
    skidShown: LEGS.stemSkid * t.stem,
    butter,
  }
}

/** The leg pose held in the air, if any, and how far into it. */
export function legPose(t: LegTechnique): { pose: LegPose | null; amount: number } {
  const daffy = Math.abs(t.twist)
  const options: [LegPose, number][] = [['cross', t.stem], ['spread', t.splay], ['daffy', daffy]]
  let best: [LegPose, number] = options[0]
  for (const option of options) if (option[1] > best[1]) best = option
  return best[1] >= LEGS.poseLevel ? { pose: best[0], amount: best[1] } : { pose: null, amount: best[1] }
}

/** What the sim keeps about the sticks, for the rider, the screen readout and snow tricks. */
export interface LegState {
  /** The technique read this step (null off the snow and in the air it is still read). */
  tech: LegTechnique
  /** Turn progress this step, -1..1 (0 in the air). */
  progress: number
  /** Seconds the current press has been held, and how much of it near straight. */
  pressTime: number
  pressHeld: number
  press: -1 | 0 | 1
  /** Swivelling round the pressed end, and how far it has turned this press (signed, radians). */
  buttering: boolean
  butter: number
  /** The press is a manual with a balance to hold, and that balance (-1 dropping flat, 1 slipping out). */
  manual: boolean
  balance: number
  /** A manual was lost: no new press until the stick has let go of this one. */
  dropped: boolean
  /** A slash after slipping out of a manual: seconds left, the way the board swings (1 or -1) and its scrub, m/s². */
  slash: number
  slashWay: number
  slashDecel: number
  /** Free rotation rate of the skis this step, rad/s (carried into a spin by a pop). */
  pivotRate: number
  /** Grip scale, turn rate scale and skid shown this step, for the readout. */
  grip: number
  yaw: number
  skidShown: number
  /** Pose held in the air. */
  pose: LegPose | null
  /** Radians left (signed) of the swivel into line after a butter is let go; 0 when not settling. */
  settle: number
  /** A flick's pop flag has been acted on (it is held for a few steps). */
  popped: boolean
  /** Swivel rate a pop would carry into a spin, rad/s: the butter's, fading for `carryTime` after it stops. */
  carry: number
  /** A butter that ended on the snow: it scores once `carryTime` has passed, unless a pop takes it into the air first. */
  pending: PendingButter | null
  /** A manual that left the snow (off a roll): its end, time and balance, kept `left` seconds for the landing to pick up. */
  held: { press: -1 | 1; time: number; balance: number; left: number } | null
}

export interface PendingButter {
  /** What it scores on the snow ('' for a swing too short to score). */
  name: string
  points: number
  spinDeg: number
  /** Names the air trick it pops into ("Nose Butter"). */
  prefix: string
  /** How far it swung, signed radians (counted in the name of the air it pops into). */
  swing: number
  /** Seconds left before it scores on the snow. */
  left: number
}

export function newLegState(tech: LegTechnique): LegState {
  return { tech, progress: 0, pressTime: 0, pressHeld: 0, press: 0, buttering: false, butter: 0, manual: false, balance: 0, dropped: false, slash: 0, slashWay: 1, slashDecel: 0, pivotRate: 0, grip: 1, yaw: 1, skidShown: 0, pose: null, settle: 0, popped: false, carry: 0, pending: null, held: null }
}
