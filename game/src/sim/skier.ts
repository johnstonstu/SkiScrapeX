import { carve, LOAD_MAX, type CarveStatus } from './carve'
import { BOARD, PHYSICS, steerYawRate } from './constants'
import type { SampleTerrain, Slope, SurfaceSample } from './slopes'
import { SURFACES, blendSurface, groomedEverywhere, type SampleSurface, type SurfaceParams } from './surface'
import type { Rail } from './rails'
import { railAt } from './rails'
import {
  LEGS,
  legEffects,
  legPose,
  newLegState,
  readLegs,
  turnProgress,
  type LegInput,
  type LegState,
  type LegTechnique,
} from './legs'
import {
  FREESTYLE,
  captureRail,
  enterRail,
  foldRailRide,
  gradeLanding,
  newAir,
  newRailLine,
  predictLanding,
  lipAhead,
  throwSpin,
  throwFlip,
  grabChain,
  mainGrab,
  predictRailAir,
  quarterOf,
  railCatchAt,
  railLineName,
  railLinePoints,
  railStartAhead,
  railsAhead,
  railsWithin,
  railSpinTarget,
  RAIL_FEEL,
  type RailFeel,
  stepRail,
  stepRotation,
  trickName,
  trickPoints,
  tryCaptureRail,
  heldPose,
  type AirState,
  type GrabKind,
  type RailAir,
  type RailLine,
  type RailState,
  type TrickEvent,
} from './freestyle'
import { FEEL, type Feel, type FeelName } from './feel'
import { routedInput, throwFromStick, preparePop, startPopWindow, stepPopWindow, POP_WINDOW, GRAB_DELAY, type PopSetup, type PopStick } from './leftPop'
import {
  clamp,
  dot,
  moveTowardAngle,
  moveTowardZero,
  projectOnPlane,
  scale,
  unit,
  wrapAngle,
  type Vec3,
} from './vec'

/**
 * Kinematic ski model. A held stick slews the skis toward a traverse and
 * stops there. The slew is slower at higher speed and cannot outrun the yaw
 * the edge can hold. Edge grip cancels lateral acceleration up to a limit
 * and, with whatever grip is left, rotates velocity toward the ski heading.
 * Lateral speed grip cannot catch is skid and is dissipated. That split is
 * the carve-versus-skid rule described in game/research/open-source-survey.md,
 * reimplemented here. alpine-challenge and SnowboardAnywhere are unlicensed,
 * so none of their code is included.
 *
 * Carved radius and turn load come from the MIT ski-coach `carve` port.
 * Above LOAD_MAX the edge washes out and more of the turn becomes skid.
 */

export type SkiMode =
  | 'still'
  | 'straight'
  | 'carving'
  | 'skidding'
  | 'braking'
  | 'tucked'
  | 'air'
  | 'rail'
  | 'crashed'
  | 'off-map'

export interface SkiInput {
  /** Which feel the pop, the air and the landing take (sim/feel.ts). Default 'sim'; the regular controls send 'arcade'. */
  feel?: FeelName
  /** -1..1. Positive yaws the skis to the skier's right (toward -X when facing south). */
  steer: number
  /** Turn relative to the current heading, as with keyboard steering. */
  directionalSteering?: boolean
  /** 0..1 snowplow / hockey-stop. */
  brake: number
  tuck: boolean
  /** Held to crouch and charge; releasing pops. In powder the pop is a bounce. */
  jump?: boolean
  /** Held in the air to grab. */
  grab?: boolean
  /** Which grab to start, chosen by the controls. */
  grabKind?: GrabKind
  /** -1..1 in the air: positive front flip, negative back flip. On a rail: positive nose press, negative tail press. */
  pitch?: number
  /**
   * Two-stick skis (experimental, `legs.ts`): each stick one ski. `steer` is still the
   * sticks' mean sideways and `pitch` their mean up/down; this adds what they do apart.
   */
  legs?: LegInput
  /** Letting go of the crouch this step is standing up, not a pop (a flick that never came). */
  noPop?: boolean
  /**
   * The part of `steer` that winds up a rail spin, where that is not all of it. Steer + body: the left
   * stick, so the right stick's lean balances on a rail without a crouch reading it as a switch-up.
   */
  spin?: number
  /** Shared-stick deflection before steering sensitivity, used to distinguish a rail throw from balance. */
  railSteer?: number
  /**
   * How the regular controls read the air (test schemes, 2026-12-09). 'hold' ("hold through"): crouched at
   * a lip the trick stick is the trick as it stands (`FREESTYLE.holdDead`), and held on it keeps turning.
   * Default 'classic': the 0.9.86 wind-up.
   */
  airScheme?: 'classic' | 'hold'
  /** Layout E uses the steering stick, before ground steering gain. */
  popStick?: PopStick
  /**
   * 'hold' only: a stick of its own for tricks ("trick stick": the right one), x spins right, y flips
   * forward. With it `steer` and `pitch` never spin or flip, including during a rail pop.
   */
  trick?: { x: number; y: number }
  /**
   * 'hold' only: whether a park jump is just ahead (the game knows; the terrain alone cannot tell a kicker
   * from a roller). Only then is back held standing tall the backflip and not the brake. Left out: any lip counts.
   */
  jumpAhead?: boolean
}

export type TurnModel = 'classic' | 'wide'

/** Optional world and equipment inputs beyond the height sampler. */
export interface SkiEnv {
  turnModel?: TurnModel
  /**
   * Control feel: 'arcade' (regular controls, forgiving) or 'sim' (steer + body, touchier).
   * Left out, steer + body input (`SkiInput.legs`) is 'sim' and anything else 'arcade'.
   */
  feel?: 'arcade' | 'sim'
  sampleSurface?: SampleSurface
  rails?: readonly Rail[]
  /** Snap rotations to landable angles near touchdown. Default on. */
  assist?: boolean
  /**
   * Ski model: sidecut radius (m) and base area relative to the default skis. `board` for a
   * snowboard: the same physics, and grabs take their snowboard names (an Indy, a Stalefish).
   */
  ski?: { sidecutRadius: number; floatScale: number; board?: boolean }
  /** Variant to compare (`?carve=hold`): a held carve pays only `PHYSICS.carveHoldScrub` of the lead's speed scrub, or the share given here (`?carve=0.4`). */
  carveHold?: boolean | number
  /** Variant to compare (`?board=own`): a snowboard rides on its own numbers (`BOARD` in sim/constants.ts). */
  boardFeel?: boolean
  /** A judged comp (moguls, aerials): every air off a feature is scored, even a short straight one. */
  judgedAirs?: boolean
  /**
   * The glide track under a point, if any (world/glide.ts): a flat mapped stretch that carries
   * the skier at `cruise` while they travel along it, faster inside a booster zone.
   */
  glide?: (x: number, z: number) => { dirX: number; dirZ: number; cruise: number; boost: boolean; toX?: number; toZ?: number } | null
}

export interface SkiState {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  /** Radians. 0 faces +Z. Positive is the skier's right. */
  heading: number
  /** Metres per second, full 3D speed. */
  speed: number
  /** Fall-line angle of the surface under the skier, radians. */
  pitch: number
  /** Signed edge angle, radians. Positive edges to the skier's right. */
  edgeAngle: number
  /** 0..1 share of speed that is across the skis after grip, before skid drag. */
  skid: number
  carveRadius: number
  carveLoad: number
  carveStatus: CarveStatus | 'straight'
  grounded: boolean
  offMap: boolean
  tuck: boolean
  /** Seconds the forward control has been held. */
  tuckTime: number
  /** Pushing with both poles this step (a forward tap at moderate speed). */
  poling: boolean
  /** 0..1: how hard a glide track is carrying the skier this step (0 off a track or at cruising speed). */
  gliding: number
  /** Inside a booster zone and being pushed by it this step. */
  boosting: boolean
  mode: SkiMode
  /** Smoothed snow parameters under the skis. */
  surface: SurfaceParams
  /** Powder penetration, metres. */
  sink: number
  /** Seconds left of a powder bounce (unweighted). */
  unweight: number
  /** Required over available lateral grip (above 1 the edge is losing hold). */
  gripRatio: number
  /** 0..1 edge chatter intensity, for camera shake and haptics. */
  chatter: number
  /** Seconds left of an edge washout. */
  washout: number
  jumpHeld: boolean
  popCharge: number
  /** -1..1 spin stored by holding a direction while crouched before takeoff. */
  windup: number
  /** Regular controls: seconds a direction has been held in the crouch (signed by it), fading once let go; sets the spin thrown at the lip (`throwSpin`). */
  windupHeld?: number
  /** Regular controls: seconds forward or back has been held in the crouch (signed), pushed after the crouch began; sets the flip thrown with the pop (`throwFlip`). */
  flipWind?: number
  /** Jump let go just before a lip: the pop waits for the lip until this time (`Feel.popBuffer`). */
  popQueued?: number
  /** How fast the skis are turning on the snow, rad/s (smoothed): carried a little into the air at takeoff (`FREESTYLE.carveCarry`). */
  yawRate?: number
  /** When the crouch started, and since when pitch has been held on the snow (the tuck or the brake on the regular controls): held from before the crouch, it does not flip. */
  crouchSince?: number
  pitchSince?: number
  /** When the steering was last centred before a direction was pushed (default controls: one pushed right on the lip is still a spin). */
  steerSince?: number
  /** Hold through (`SkiInput.airScheme`): on this step, and the trick stick as it stands in a lip's last half second (crouched, or a stick of its own). */
  airHold?: boolean
  popSetup?: PopSetup
  /** Ease a held trick stick back onto the edges as the skis take weight. */
  popLanding?: { at: number; side: number }
  lipTrick?: { x: number; y: number; t: number }
  /** Rode switch (backwards) into the last takeoff. */
  switchTakeoff: boolean
  ridingSwitch: boolean
  air: AirState | null
  rail: RailState | null
  /** The rail trick in progress, from its first catch until the skis land on the snow (spin on, switch-ups, spin out). */
  railLine: RailLine | null
  /** Rail spin wind-up: the direction pushed while crouched (-1, 0, 1), seconds it has been held, seconds since it was let go. */
  spinDir: number
  spinHeld: number
  spinIdle: number
  /** Seconds left lying in the snow after a crash. */
  crashed: number
  /** Planar speed (m/s) at the moment of the crash, for pose and slide length. */
  crashSpeed: number
  /** Seconds since the crash started, for tumble animation. */
  crashAge: number
  /** Travel heading at impact (atan2(-vx, vz)), for directional tumble. */
  crashHeading: number
  /** Hard-crash skis / board still on the snow as world pickups. */
  missingSkis: boolean
  /** Hard-crash poles still on the snow as world pickups. */
  missingPoles: boolean
  /** Seconds before the rail just left can catch the skier again. */
  railCooldown: number
  /** Seconds after getting up from a crash in which a tree knocks the rider aside instead of down again. */
  crashGrace: number
  /** Pitch held off a rail, or off a takeoff without a pop, does not flip until it is let go. */
  flipLock: boolean
  /**
   * Radians of a hop 180 still to turn after an early touchdown. The physics already rides the
   * finished heading (`heading + pivot`); `heading` itself, which is what is drawn, turns the
   * rest of the way on the snow.
   */
  pivot: number
  /** How fast `pivot` turns on the snow, rad/s (a hop 180's rate when unset; a landing slid into line is slower). */
  pivotRate?: number
  /** Visual yaw remaining at contact and when the skis began sliding into line. */
  landingPivot?: { angle: number; at: number }
  /** Last trick or rail scored; `seq` increases with each one. */
  trick: TrickEvent | null
  /** Two-stick skis: what the sticks are doing (null with one stick). */
  legs: LegState | null
  time: number
}

export interface SkiFrame {
  forward: Vec3
  side: Vec3
  up: Vec3
}

export function createSkiState(pose?: { x?: number; y?: number; z?: number; heading?: number }): SkiState {
  return {
    x: pose?.x ?? 0,
    y: pose?.y ?? 0,
    z: pose?.z ?? 0,
    vx: 0,
    vy: 0,
    vz: 0,
    heading: pose?.heading ?? 0,
    speed: 0,
    pitch: 0,
    edgeAngle: 0,
    skid: 0,
    carveRadius: Number.POSITIVE_INFINITY,
    carveLoad: 1,
    carveStatus: 'straight',
    grounded: true,
    offMap: false,
    tuck: false,
    tuckTime: 0,
    poling: false,
    gliding: 0,
    boosting: false,
    mode: 'still',
    surface: SURFACES.groomed,
    sink: 0,
    unweight: 0,
    gripRatio: 0,
    chatter: 0,
    washout: 0,
    jumpHeld: false,
    popCharge: 0,
    windup: 0,
    switchTakeoff: false,
    ridingSwitch: false,
    air: null,
    rail: null,
    railLine: null,
    spinDir: 0,
    spinHeld: 0,
    spinIdle: 0,
    crashed: 0,
    crashSpeed: 0,
    crashAge: 0,
    crashHeading: 0,
    missingSkis: false,
    missingPoles: false,
    railCooldown: 0,
    crashGrace: 0,
    flipLock: false,
    pivot: 0,
    trick: null,
    legs: null,
    time: 0,
  }
}

export function createSkier(slope: Slope): SkiState {
  const state = createSkiState(slope.spawn)
  const ground = readSample(slope.sampleTerrain, state.x, state.z)
  if (slope.sampleSurface) state.surface = slope.sampleSurface(state.x, state.z)
  if (!ground) throw new Error(`Spawn (${state.x}, ${state.z}) is outside the slope`)
  state.y = ground.height
  state.pitch = pitchOf(ground.normal)
  const roll = slope.spawn.speed ?? 0
  if (roll > 0) {
    const { forward } = skiFrame(state.heading, ground.normal)
    state.vx = forward.x * roll
    state.vy = forward.y * roll
    state.vz = forward.z * roll
    state.speed = roll
  }
  return state
}

export function resetSkier(state: SkiState, slope: Slope): void {
  const trick = state.trick
  const next = createSkier(slope)
  Object.assign(state, next)
  // Keep the event counter so the game does not replay an old trick.
  state.trick = trick
}

/** Ski axes on the surface. `side` is the skier's right. */
export function skiFrame(heading: number, normal: Vec3): SkiFrame {
  const up = normal.y < 0 ? scale(normal, -1) : normal
  // Heading is a map bearing. Solve the vertical component on the slope so
  // crossing a steep fall line does not twist the skis away from that bearing.
  const x = -Math.sin(heading), z = Math.cos(heading)
  const forward = unit({ x, y: -(up.x * x + up.z * z) / Math.max(0.001, up.y), z })
  // skier's right = forward × up, for an upward normal.
  const sideRaw = {
    x: forward.y * up.z - forward.z * up.y,
    y: forward.z * up.x - forward.x * up.z,
    z: forward.x * up.y - forward.y * up.x,
  }
  const sideLength = Math.hypot(sideRaw.x, sideRaw.y, sideRaw.z)
  const side = sideLength < 1e-6 ? { x: -1, y: 0, z: 0 } : scale(sideRaw, 1 / sideLength)
  return { forward, side, up }
}

export function stepSkier(
  state: SkiState,
  input: SkiInput,
  sampleTerrain: SampleTerrain,
  dt: number,
  env: SkiEnv = {},
): void {
  if (!Number.isFinite(dt) || dt <= 0) return
  state.time += dt
  state.railCooldown = Math.max(0, state.railCooldown - dt)
  state.crashGrace = Math.max(0, state.crashGrace - dt)
  // E shares one stick. Route it before edge, brake, tuck and wind-up read it.
  let sharedLip: number | undefined
  if (input.popStick && state.grounded && !state.rail && state.crashed <= 0 && !input.legs) {
    sharedLip = input.jump || state.jumpHeld || state.popQueued !== undefined
      ? lipAhead(sampleTerrain, state, { x: state.vx, y: state.vy, z: state.vz }, FREESTYLE.windupLipTime)
      : Infinity
    input = preparePop(state, input, sharedLip)
  } else {
    state.popSetup = undefined
    state.popLanding = undefined
    input = routedInput(state, input)
  }
  const steer = clamp(input.steer, -1, 1)
  const brake = clamp(input.brake, 0, 1)
  const legs = input.legs ? readLegs(input.legs) : null
  if (!legs) state.legs = null
  else if (!state.legs) state.legs = newLegState(legs)
  else state.legs.tech = legs
  // Forward means different things at different speeds: skate when slow, a pole push
  // when cruising (a tap is one stroke), and a tuck when held or already fast.
  state.tuckTime = input.tuck ? state.tuckTime + dt : 0
  state.poling =
    input.tuck && state.grounded && state.speed >= PHYSICS.skateMaxSpeed && state.speed < PHYSICS.polePushMaxSpeed && state.tuckTime < PHYSICS.tuckHold
  state.tuck = input.tuck && !state.poling
  // Two-stick skis: forward held at cruising speed is a nose press, not a tuck, and a nose press or
  // a butter under way neither skates nor tucks.
  if (
    state.legs &&
    state.grounded &&
    (state.legs.buttering || state.legs.press > 0 || (state.legs.tech.fore >= LEGS.pressLevel && state.speed >= PHYSICS.skateMaxSpeed && state.speed < LEGS.pressMaxSpeed && state.tuckTime >= PHYSICS.tuckHold))
  ) {
    state.tuck = false
  }
  if (state.offMap) {
    holdOffMap(state)
    return
  }
  if (state.crashed > 0) {
    state.pivot = 0
    state.landingPivot = undefined
    if (state.legs) {
      endPress(state)
      state.legs.pending = null
    }
    stepCrashed(state, sampleTerrain, dt)
    finish(state, steer, brake)
    return
  }
  const jump = Boolean(input.jump)
  // A crouch let go without a flick is standing up (two-stick skis), not a pop.
  // A nollie has no crouch to let go of: it pops on the flick itself, once.
  const nollie = Boolean(state.legs) && input.legs?.pop === 'nollie' && !state.legs!.popped
  if (state.legs) state.legs.popped = Boolean(input.legs?.pop)
  if (nollie && state.grounded) state.popCharge = Math.max(state.popCharge, LEGS.nollieCharge)
  const released = (state.jumpHeld && !jump && !input.noPop) || nollie
  state.jumpHeld = jump
  const trickSpin = railTrickStick(input)
  let wind = trickSpin ?? steer
  let balanceWind = 0
  if (state.rail && trickSpin === undefined) {
    if (input.spin !== undefined) {
      wind = balanceWind = clamp(input.spin, -1, 1)
    } else {
      const rail = state.rail
      const deflection = clamp(input.railSteer ?? steer, -1, 1)
      // Keep balancing through the crouch. Only a new throw past the balance input winds up a spin.
      if ((!jump && !released) || rail.balanceInput === undefined) rail.balanceInput = deflection
      if (Math.abs(deflection) <= FREESTYLE.railThrowRest) rail.balanceInput = 0
      wind = railThrow(deflection, rail.balanceInput)
      if (wind !== 0) balanceWind = steer
    }
  }
  if (state.grounded) trackRailWindup(state, wind, jump, released, dt)
  // Two-stick skis: a flick that swings sideways throws the spin that way (the wind-up).
  if (state.legs && released && input.legs?.throw) state.windup = clamp(input.legs.throw, -1, 1)
  if (state.rail) {
    if (state.legs) {
      endPress(state)
      scorePending(state)
    }
    stepOnRail(state, input, steer, balanceWind, jump, released, sampleTerrain, dt, env)
    finish(state, steer, brake)
    return
  }
  if (!state.grounded) {
    if (state.legs) {
      keepManual(state)
      endPress(state)
      scorePending(state)
    }
    stepAir(state, input, steer, released, sampleTerrain, dt, env)
    finish(state, steer, brake)
    return
  }
  // A hop 180 finishing on the snow: steer and grip from where it will end up.
  const pivot = state.pivot
  if (pivot !== 0) state.heading = wrapAngle(state.heading + pivot)
  const feel = FEEL[input.feel ?? 'sim']
  const pitchIn = clamp(input.pitch ?? 0, -1, 1)
  // When the crouch started, and since when pitch has been held: held from before the crouch it is
  // the tuck or the brake (the regular controls' up and down), not a flip being wound up.
  if (jump) state.crouchSince ??= state.time
  if (Math.abs(pitchIn) > FREESTYLE.pressThreshold) state.pitchSince ??= state.time
  else state.pitchSince = undefined
  if (Math.abs(steer) > 0.2) state.steerSince ??= state.time
  else state.steerSince = undefined
  // Crouch while held; remember the spin direction as pre-wind.
  if (jump) {
    state.popCharge = Math.min(1, state.popCharge + dt / FREESTYLE.chargeTime)
    // Two-stick skis turn with the sticks sideways while loading a pop, so that is not a wind-up:
    // spin on the snow comes from a butter's swivel instead (carried by the pop).
    state.windup = state.legs ? 0 : Math.abs(steer) > PHYSICS.steerDeadzone ? steer : state.windup * 0.9
    if (!state.legs && !input.popStick) {
      // How long the direction has been held: a tap winds up a little, a held one fully. Let go, it fades.
      const dir = Math.abs(steer) > PHYSICS.steerDeadzone ? Math.sign(steer) : 0
      const held = state.windupHeld ?? 0
      state.windupHeld = dir === 0 ? held * Math.pow(0.96, dt * 120) : Math.sign(held) === dir ? held + dir * dt : dir * dt
      // Forward or back pushed once crouched winds up a flip the same way (held from before, it is the tuck or the brake).
      const wound = Math.abs(pitchIn) > FREESTYLE.pressThreshold && (state.pitchSince ?? Infinity) > (state.crouchSince ?? -Infinity) + 0.05
      const way = wound ? Math.sign(pitchIn) : 0
      const flipHeld = state.flipWind ?? 0
      state.flipWind = way === 0 ? flipHeld * Math.pow(0.96, dt * 120) : Math.sign(flipHeld) === way ? flipHeld + way * dt : way * dt
    }
  }
  // Hands off the steering on a glide track, the skis follow the track round its bends (and ease
  // back toward its middle), so being carried along a cat track does not run you off its edge.
  // Any steering or braking from the player takes over at once.
  if (Math.abs(steer) <= PHYSICS.steerDeadzone && brake <= PHYSICS.brakeEngage && state.speed > PHYSICS.glideStartSpeed) {
    const track = env.glide?.(state.x, state.z)
    if (track) {
      const aimX = track.dirX * PHYSICS.glideLookAhead + (track.toX ?? 0)
      const aimZ = track.dirZ * PHYSICS.glideLookAhead + (track.toZ ?? 0)
      const aim = Math.atan2(-aimX, aimZ)
      // A plain yaw, not a steer: the stick aims at a traverse off the fall line, the track does not.
      const error = Math.abs(wrapAngle(aim - state.heading))
      if (error < Math.acos(PHYSICS.glideAlign)) state.heading = moveTowardAngle(state.heading, aim, Math.min(PHYSICS.glideSteerMax, error * PHYSICS.glideSteer) * dt)
    }
  }
  // Crouched on a rail's take-on, the stick winds up a spin onto it rather than steering off the line.
  const takeOn = (jump || released) && Boolean(env.rails?.length) && railStartAhead(env.rails ?? [], state, { x: state.vx, y: state.vy, z: state.vz })
  // A lip just ahead: crouched, the stick sets the spin rather than turning you off the jump; a pop
  // let go just before it waits for it; and no hop 180 on the ramp.
  const queued = state.popQueued !== undefined
  // Hold through, and whether tricks have a stick of their own (which needs no crouch to mean one).
  const hold = feel.carry && !state.legs && input.airScheme === 'hold'
  const own = hold && input.trick !== undefined
  const trickX = own ? clamp(input.trick!.x, -1, 1) : steer
  const trickY = own ? clamp(input.trick!.y, -1, 1) : pitchIn
  const trickLive = own && (Math.abs(trickX) > FREESTYLE.holdDead || Math.abs(trickY) > FREESTYLE.holdFlipPush)
  // One stick: back held into a lip is the backflip even standing tall (Stu: "it feels hard to flip"), so it is not the brake there.
  // Only into a park jump (anywhere else on the mountain back stays the brake), and never from the tuck: with
  // the flip inverted, forward is back and the tuck would read as a backflip.
  const backLive = hold && !input.popStick && !own && !jump && !released && !queued && pitchIn < -FREESTYLE.pressThreshold && input.jumpAhead !== false && !input.tuck
  const lipIn = (jump || released || queued || trickLive || backLive) && !takeOn
    ? sharedLip ?? lipAhead(sampleTerrain, state, { x: state.vx, y: state.vy, z: state.vz }, Math.max(FREESTYLE.windupLipTime, feel.popBuffer))
    : Infinity
  const windLip = !input.popStick && feel.carry && (jump || released || queued || trickLive || backLive) && !state.legs && lipIn < FREESTYLE.windupLipTime
  let groundSteer = takeOn && trickSpin === undefined ? 0 : steer
  let groundBrake = brake
  state.airHold = hold
  // The lip's last steps can read as no lip ahead: the stick still counts for a moment after the last one that did.
  const lipWas = state.lipTrick
  state.lipTrick = !input.popStick && hold && !windLip && lipWas && (jump || released || queued || trickLive || backLive) && state.time - lipWas.t < 0.1 ? { x: backLive ? 0 : trickX, y: trickY, t: lipWas.t } : undefined
  // The regular controls: a direction held winding up (more than a quick correction) is the spin, not a turn.
  if (windLip && hold) {
    // Hold through: the stick as it stands is the trick. One stick for both: it stops steering, and back is not the brake.
    if (!own) {
      groundSteer *= 1 - (1 - FREESTYLE.windupSteer) * Math.min(1, Math.abs(state.windupHeld ?? 0) / FREESTYLE.windupGrip)
      if (pitchIn < -FREESTYLE.holdFlipPush) groundBrake = 0
    }
    state.lipTrick = { x: backLive ? 0 : trickX, y: trickY, t: state.time }
  }
  if (!input.popStick && !windLip && hold && !own && jump && pitchIn < -FREESTYLE.pressThreshold) {
    // Crouched, back is never the brake: it is waiting to be the backflip (the brake button still brakes before the crouch).
    groundBrake = 0
  }
  if (hold && !own && groundBrake === 0 && brake > 0 && state.grounded && (jump || released || queued || backLive)) {
    // ...and skis the brake had begun to turn across the hill come back to the line they are travelling.
    const travel = Math.atan2(-state.vx, state.vz)
    const off = wrapAngle(travel - state.heading)
    if (Math.abs(off) < Math.PI / 2) state.heading = moveTowardAngle(state.heading, travel, FREESTYLE.holdSquareUp * dt)
  }
  if (windLip && !hold) {
    groundSteer *= 1 - (1 - FREESTYLE.windupSteer) * Math.min(1, Math.abs(state.windupHeld ?? 0) / FREESTYLE.windupGrip)
    // ...and back pushed in the crouch is the backflip being wound up, not the brake.
    if (Math.abs(state.flipWind ?? 0) > 0.02) groundBrake = 0
  }
  let pop = released
  if (released && !takeOn && lipIn < feel.popBuffer) {
    state.popQueued = state.time + feel.popBuffer
    pop = false
  }
  const waiting = state.popQueued !== undefined
  const headingWas = state.heading
  stepGround(state, groundSteer, groundBrake, sampleTerrain, dt, env, pop, input.directionalSteering, input.legs?.pop, feel, lipIn)
  if (state.grounded) {
    const yaw = state.yawRate ?? 0
    state.yawRate = yaw + (wrapAngle(state.heading - headingWas) / dt - yaw) * Math.min(1, dt / 0.08)
  } else state.yawRate = 0
  const popped = pop || (waiting && state.popQueued === undefined)
  if (state.legs) {
    if (state.grounded && !state.offMap && state.crashed <= 0) trackPress(state, dt)
    else {
      if (!state.grounded && !state.offMap && state.crashed <= 0) keepManual(state)
      endPress(state)
    }
    if (state.legs.held) {
      state.legs.held.left -= dt
      if (state.crashed > 0) state.legs.held = null
      else if (state.legs.held.left <= 0) scoreHeld(state)
    }
  }
  if (pivot !== 0) {
    const slide = state.landingPivot
    if (!state.grounded || state.offMap) state.pivot = 0
    else if (slide) {
      // Zero angular speed at both ends. The corrected heading still drives the physics.
      const duration = 0.18 + 0.12 * Math.abs(slide.angle) / (Math.PI / 6)
      const t = clamp(1 - (state.time - slide.at) / duration, 0, 1)
      state.pivot = slide.angle * t * t * (3 - 2 * t)
    } else state.pivot = moveTowardZero(pivot, (state.pivotRate ?? FREESTYLE.hop180RateMax) * dt)
    state.heading = wrapAngle(state.heading - state.pivot)
    if (state.pivot === 0) {
      state.pivotRate = undefined
      state.landingPivot = undefined
    }
  }
  if (!state.grounded) {
    // Leaving the snow without a pop (a mogul, a lip, a drop): pitch already held, usually the
    // brake, does not flip until it is let go and pressed again. On the regular controls the same
    // goes for a pop with pitch held since before the crouch (the tuck or the brake into a jump);
    // pitch pushed once crouched is a flip wound up, and goes at once.
    const held = Math.abs(pitchIn) > FREESTYLE.pressThreshold
    // Hold through: back or forward at a lip, crouched, is the flip, however long it has been held.
    if (hold) state.flipLock = own ? false : held && !state.lipTrick
    // Crouched into the lip with a flip wound up, the pop may still come a beat late.
    else if (!popped) state.flipLock = held && !state.air?.flipWound
    else if (!state.legs) state.flipLock = held && (state.pitchSince ?? Infinity) <= (state.crouchSince ?? -Infinity) + 0.05
    state.popQueued = undefined
  }
  if (!released && !jump && state.popQueued === undefined) {
    state.popCharge = 0
    state.windup = 0
    state.windupHeld = 0
    state.flipWind = 0
    state.crouchSince = undefined
  }
  finish(state, steer, brake)
}

function stepGround(
  state: SkiState,
  steer: number,
  brake: number,
  sampleTerrain: SampleTerrain,
  dt: number,
  env: SkiEnv,
  pop: boolean,
  directionalSteering = false,
  flick?: LegInput['pop'],
  feel: Feel = FEEL.sim,
  lipIn = Infinity,
): void {
  const ground = readSample(sampleTerrain, state.x, state.z)
  if (!ground) {
    holdOffMap(state)
    return
  }
  const n = facingUp(ground.normal)
  const target = (env.sampleSurface ?? groomedEverywhere)(state.x, state.z)
  state.surface = blendSurface(state.surface, target, Math.min(1, dt / PHYSICS.surfaceBlendTime))
  // A snowboard on its own numbers (variant): in deep snow it banks a harder, surfier turn.
  const ownBoard = Boolean(env.boardFeel && env.ski?.board)
  const surface = ownBoard && state.surface.depth > 0.02 ? { ...state.surface, latMax: state.surface.latMax * BOARD.powderLatMax } : state.surface
  state.washout = Math.max(0, state.washout - dt)
  state.unweight = Math.max(0, state.unweight - dt)
  state.pitch = pitchOf(n)
  if (state.ridingSwitch && state.speed < PHYSICS.stillSpeed) state.ridingSwitch = false
  let stanceOffset = state.ridingSwitch ? Math.PI : 0
  let travelBearing = state.heading + stanceOffset
  const frame = skiFrame(travelBearing, n)
  const planar = projectOnPlane({ x: state.vx, y: state.vy, z: state.vz }, n)
  let along = dot(planar, frame.forward)
  let across = dot(planar, frame.side)
  const speed = Math.hypot(along, across)
  const braking = brake > PHYSICS.brakeEngage
  const travel = Math.atan2(-planar.x, planar.z)
  const brakeSide = chooseBrakeSide(steer, travelBearing, travel)
  // Two-stick skis: how the sticks change grip, turn rate and rotation this step (all 1 or 0 with the sticks together).
  const legState = state.legs
  const tech = legState?.tech ?? null
  const fallHere = fallLineHeading(n)
  let effects = tech && legState
    ? legEffects(tech, {
        progress: fallHere === null ? 0 : turnProgress(wrapAngle(travelBearing - fallHere), steer, (PHYSICS.maxTraverseDeg * Math.PI) / 180),
        speed,
        pressHeld: legState.pressHeld,
        buttering: legState.buttering,
      })
    : null
  // A butter let go with the skis across the path does not stop dead on its edges: the skis
  // swivel on, flat, to the next heading in line with the travel (or back, if barely past it).
  if (effects && legState) {
    // The sticks take a settling butter back only by swivelling it themselves.
    if (effects.butter && (effects.pivot !== 0 || legState.settle === 0)) legState.settle = 0
    else {
      if (legState.buttering && legState.settle === 0 && speed > 0.8) {
        const off = wrapAngle(travelBearing - travel)
        if (Math.abs(off) > (LEGS.settleFromDeg * Math.PI) / 180) {
          let way = Math.sign(legState.pivotRate || legState.carry || -off)
          if (way * off > 0 && Math.abs(off) < (LEGS.settleBackDeg * Math.PI) / 180) way = -way
          legState.settle = way * (way * off < 0 ? Math.abs(off) : Math.PI - Math.abs(off))
        }
      }
      if (legState.settle !== 0) {
        const turn = Math.sign(legState.settle) * Math.min(Math.abs(legState.settle), LEGS.settleRate * dt)
        legState.settle = Math.abs(legState.settle - turn) < 1e-4 ? 0 : legState.settle - turn
        effects = { ...effects, butter: true, pivot: turn / dt }
      }
    }
    // A manual drags its pressed end: a light plume off it.
    if (legState.manual && legState.press !== 0) effects = { ...effects, skidShown: Math.max(effects.skidShown, LEGS.manualSpray) }
    // Slipped out of a manual: the board slashes across the travel and back, throwing snow and scrubbing speed.
    if (legState.slash > 0) {
      const half = LEGS.slashTime / 2
      const rate = (legState.slashWay * LEGS.slashSwing) / half
      effects = { ...effects, butter: true, pivot: legState.slash > half ? rate : -rate, wedgeDecel: effects.wedgeDecel + legState.slashDecel, skidShown: 1 }
      legState.slash = Math.max(0, legState.slash - dt)
    }
  }
  const buttering = Boolean(effects?.butter)
  const steerMag = buttering ? 0 : Math.abs(steer)
  const edgeMag = braking ? Math.max(steerMag, PHYSICS.brakeEdge * brake) : steerMag
  const edgeSign = steerMag > PHYSICS.steerDeadzone ? Math.sign(steer) : braking ? brakeSide : 0
  const edgeCap = Math.min(PHYSICS.maxEdgeDeg, surface.maxEdgeDeg, directionalSteering && !braking ? keyboardEdgeCap(speed) : Infinity)
  let edgeTarget = (edgeSign * edgeMag * edgeCap * Math.PI) / 180
  // A butter or a pivot rides flat skis: no uphill edge to catch while they swivel.
  const swivelling = buttering || (effects !== null && effects.pivot !== 0)
  if (edgeSign === 0 && speed > 0.5 && !swivelling) {
    // Stick centred across the hill: stand on the uphill edges, as a skier
    // does without thinking, so a traverse holds instead of side-slipping.
    const fall = fallLineHeading(n)
    if (fall !== null) {
      const off = wrapAngle(travelBearing - fall)
      const crossing = clamp((Math.abs(off) - Math.PI / 6) / (Math.PI / 4), 0, 1)
      edgeTarget = Math.sign(off) * crossing * (PHYSICS.traverseEdgeDeg * Math.PI) / 180
    }
  }
  // The edge rolls on and off at a finite rate instead of snapping.
  const edgeStep = ((ownBoard ? BOARD.edgeRateDeg : PHYSICS.edgeRateDeg) * Math.PI * dt) / 180
  const edgeBefore = state.edgeAngle
  state.edgeAngle = clampStep(state.edgeAngle, edgeTarget, edgeStep)
  const edgeRad = Math.abs(state.edgeAngle)
  const edgeDeg = (edgeRad * 180) / Math.PI

  const normalAccel = PHYSICS.gravity * Math.max(n.y, 0)
  const sidecut = env.ski?.sidecutRadius ?? PHYSICS.sidecutRadius
  // Deep snow resists swinging the skis: slower yaw the deeper you sit.
  // A bounce unweight opens the turn (Steep-style float yaw).
  const powderYaw =
    (1 / (1 + state.sink / (ownBoard ? BOARD.powderTurnDepth : PHYSICS.powderTurnDepth))) *
    (state.unweight > 0 ? PHYSICS.powderUnweightYaw : 1)

  if (braking && speed > 1) {
    const target = travel + brakeSide * Math.PI * 0.5
    travelBearing = moveTowardAngle(travelBearing, target, (ownBoard ? BOARD.hockeyYawRate : PHYSICS.hockeyYawRate) * brake * dt)
  } else {
    // The skis turn on their sidecut when edged, or are pivoted by the legs.
    // Neither is limited by grip: if the snow cannot turn the travel
    // direction as fast, the skis skid and the skid scrubs speed. That is how
    // a skier controls speed on a steep pitch.
    let yawRate = skiYawRate(speed, steerMag, edgeRad, sidecut, env.turnModel) * Math.min(1, powderYaw) * (effects?.yaw ?? 1)
    // Arcade: the skis ask for no more turn than `yawHold` times what the edge they are rolling
    // onto can hold here, so on ice (or a keyboard's capped edge at speed) the turn runs wide
    // instead of the skis swinging across the travel. The slow leg pivot is never limited.
    if (Number.isFinite(feel.yawHold) && steerMag > PHYSICS.steerDeadzone) {
      const holdable = edgeGrip(normalAccel, Math.abs(edgeTarget), false, surface.latMax) * (effects?.grip ?? 1)
      yawRate = Math.min(yawRate, Math.max(steerYawRate(speed, steerMag), (feel.yawHold * holdable) / Math.max(speed, 1)))
    }
    // Slow on gentle ground (cat tracks, flats) the stick just turns, so you can
    // face any way; on a real pitch it aims at a traverse even when stopped.
    // Every input (keys, pad, touch) aims at a traverse measured from the fall line,
    // so holding one way settles across the hill and the other way links the turn.
    const gentle = speed < PHYSICS.turnAroundSpeed && Math.hypot(n.x, n.z) < PHYSICS.turnAroundSlopeSin
    const before = travelBearing
    if (!buttering) travelBearing = slewHeading(travelBearing, steer, yawRate, dt, gentle ? null : fallLineHeading(n))
    // Two-stick skis: a twist pivots flat skis, and a butter swivels them round the pressed
    // end, free of the traverse and of the carve's lead limit (the skis slide across the path).
    if (effects && effects.pivot !== 0) travelBearing = wrapAngle(travelBearing + effects.pivot * Math.min(1, powderYaw) * dt)
    // Arcade carve: the skis may not swing further across the path than
    // `maxLeadDeg`, so the turn rounds out on the edge instead of sliding out.
    // A washed-out edge lets them swing further (`washoutLeadDeg`), or all the way with no limit.
    const leadDeg = state.washout > 0 ? feel.washoutLeadDeg : PHYSICS.maxLeadDeg
    if (speed > PHYSICS.skateMaxSpeed && Number.isFinite(leadDeg) && !swivelling) {
      const cap = (leadDeg * Math.PI) / 180
      const leadBefore = wrapAngle(before - travel)
      const lead = wrapAngle(travelBearing - travel)
      if (Math.abs(lead) > cap && Math.abs(lead) > Math.abs(leadBefore)) {
        travelBearing = wrapAngle(travel + Math.sign(lead) * Math.max(cap, Math.abs(leadBefore)))
      }
    }
  }

  // Swivelled more than a quarter turn off the path: the tails now lead, so ride switch (and back).
  if (swivelling && speed > 0.8 && Math.abs(wrapAngle(travelBearing - travel)) > Math.PI / 2) {
    state.ridingSwitch = !state.ridingSwitch
    stanceOffset = state.ridingSwitch ? Math.PI : 0
    travelBearing = wrapAngle(travelBearing + Math.PI)
  }
  if (legState) {
    legState.buttering = buttering
    legState.pivotRate = effects?.pivot ?? 0
    legState.progress = effects ? turnProgressOf(travelBearing, fallHere, steer) : 0
    legState.grip = effects?.grip ?? 1
    legState.yaw = effects?.yaw ?? 1
    legState.skidShown = effects?.skidShown ?? 0
    legState.pose = null
  }
  state.heading = wrapAngle(travelBearing - stanceOffset)
  const edged = skiFrame(travelBearing, n)
  along = dot(planar, edged.forward)
  across = dot(planar, edged.side)

  const turned = carve({ kmh: speed * 3.6, edge: edgeDeg, sidecut })
  state.carveRadius = edgeDeg >= 1 ? turned.radius : Number.POSITIVE_INFINITY
  state.carveLoad = edgeDeg >= 1 ? turned.load : 1
  state.carveStatus = edgeDeg >= 1 ? turned.status : 'straight'
  // Edge hold: required centripetal over the lateral acceleration the edge
  // can hold. Near the limit the edge chatters; well past it it washes out.
  // Two-stick skis: technique adds or costs edge hold (1 with the sticks together).
  const available = edgeGrip(normalAccel, edgeRad, false, surface.latMax) * (effects?.grip ?? 1)
  // Judged on a sidecut no tighter than the standard ski's: the turn the skis really make is
  // limited by load, not by the sidecut, so a snowboard's 8 m radius asks no more of the edge
  // than skis do and must not wash out sooner for it.
  const holdRadius = Math.max(sidecut, PHYSICS.sidecutRadius) * Math.cos(edgeRad)
  const required = edgeDeg >= 1 && Number.isFinite(state.carveRadius) ? (speed * speed) / holdRadius : 0
  state.gripRatio = available > 0 ? required / available : 0
  // Deep powder plows rather than washing an edge; groomed/ice still wash out.
  // Washout only softens grip and chatters; it does not tip into a crash on its own.
  if (
    state.sink < PHYSICS.powderNoWashoutSink &&
    state.gripRatio > surface.washoutRatio * (effects?.washout ?? 1) &&
    edgeDeg > 35 &&
    speed > 8 &&
    state.washout <= 0
  ) {
    state.washout = PHYSICS.washoutTime
  }
  const band = clamp((state.gripRatio - 1) / 1.2, 0, 1)
  state.chatter = speed > 8 && edgeDeg > 30 ? surface.chatter * Math.sin(band * Math.PI) : 0
  let gripScale = effects ? effects.grip * (buttering ? LEGS.butterGrip : 1) : 1
  // Toe edge bites, heel edge skids a little (regular stance: a right turn is on the toes).
  if (ownBoard && edgeDeg >= 1) gripScale *= state.edgeAngle > 0 ? BOARD.toeGrip : BOARD.heelGrip
  if (state.washout > 0) gripScale *= PHYSICS.washoutGrip
  if (state.chatter > 0) gripScale *= 1 - 0.15 * state.chatter * (0.5 + 0.5 * Math.sin(state.time * Math.PI * 2 * 12))

  const gravity = projectOnPlane({ x: 0, y: -PHYSICS.gravity, z: 0 }, n)
  const gravityAlong = dot(gravity, edged.forward)
  const gravityAcross = dot(gravity, edged.side)
  const grip = edgeGrip(normalAccel, edgeRad, braking, surface.latMax) * gripScale
  const cancelled = clamp(gravityAcross, -grip, grip)
  // Gravity can help a skier enter the fall line and opposes the finish of
  // the same turn. Account for its direction when budgeting edge pressure.
  const spareGrip = Math.max(0, grip - Math.sign(across) * cancelled)

  along += gravityAlong * dt
  across += (gravityAcross - cancelled) * dt

  // At low speed the forward control skates or pushes with poles.
  if (state.tuck && !braking && speed < PHYSICS.skateMaxSpeed) {
    const bogged = 1 - 0.4 * clamp((state.sink - 0.15) / 0.15, 0, 1)
    const polePush = 1 + 0.5 * Math.max(0, 1 - speed / 1.5)
    along += PHYSICS.skateAccel * bogged * polePush * (1 - speed / PHYSICS.skateMaxSpeed) * dt
  }
  if (state.poling && !braking) {
    const bogged = 1 - 0.5 * clamp((state.sink - 0.1) / 0.2, 0, 1)
    along += PHYSICS.polePushAccel * bogged * (1 - speed / PHYSICS.polePushMaxSpeed) * dt
  }

  // A glide track (a flat cat track or ridge traverse) carries a moving skier up to its
  // cruising speed, so the flats need no skating; a booster zone pushes harder and faster.
  // It starts once you are moving or press forward, and brakes or a turn across the track drop it.
  state.gliding = 0
  state.boosting = false
  const track = braking || state.washout > 0 ? null : env.glide?.(state.x, state.z)
  if (track && (speed > PHYSICS.glideStartSpeed || state.tuck || state.poling)) {
    const flatLength = Math.hypot(edged.forward.x, edged.forward.z) || 1
    const align = (edged.forward.x * track.dirX + edged.forward.z * track.dirZ) / flatLength
    if (align > PHYSICS.glideAlign) {
      const target = track.boost ? PHYSICS.boostSpeed : track.cruise
      const want = clamp((target - speed) / PHYSICS.glideEase, 0, 1)
      along += (track.boost ? PHYSICS.boostAccel : PHYSICS.glideAccel) * want * align * dt
      state.gliding = want
      state.boosting = track.boost && want > 0
    }
  }

  // Attack angle between the skis and the travel direction. The edge's
  // cutting force turns the path by cos(attack) and brakes it by sin(attack)
  // (Komissarov 2021), so skis thrown across the travel scrub speed while a
  // clean carve keeps it.
  const planarSpeed = Math.hypot(along, across)
  const attack = planarSpeed > 0.02 ? Math.min(Math.abs(Math.atan2(across, along)), Math.PI / 2) : 0
  if (planarSpeed > 0.02 && spareGrip > 0) {
    const misalign = Math.atan2(across, along)
    // Full assist up to `carveAssistKmh[0]`, none by `[1]`, so fast turns still need room.
    const [assistFull, assistNone] = PHYSICS.carveAssistKmh
    const assistShare = clamp((assistNone - planarSpeed * 3.6) / (assistNone - assistFull), 0, 1)
    const assist = braking ? 1 : 1 + (PHYSICS.carveAssist - 1) * assistShare
    const maxDelta = ((assist * spareGrip * Math.max(Math.cos(attack), 0.2)) / planarSpeed) * dt
    const delta = clamp(misalign, -maxDelta, maxDelta)
    const cosine = Math.cos(delta)
    const sine = Math.sin(delta)
    const turnedAlong = along * cosine + across * sine
    const turnedAcross = -along * sine + across * cosine
    along = turnedAlong
    across = turnedAcross
  }
  state.skid = planarSpeed > 0.4 ? Math.max(Math.sin(attack), effects?.skidShown ?? 0) : 0
  const cutting = edgeGrip(normalAccel, edgeRad, false, surface.latMax) * gripScale
  // Carve-hold variant: a held carve keeps most of its speed; a brake, a washed-out edge or a butter still scrubs in full.
  const held = env.carveHold && !braking && !buttering && state.washout <= 0 ? (typeof env.carveHold === 'number' ? env.carveHold : PHYSICS.carveHoldScrub) : 1
  const scrub = PHYSICS.skidFriction * cutting * Math.sin(attack) * (braking ? PHYSICS.brakeSkidScale : 1) * held * dt
  const sliding = Math.hypot(along, across)
  if (sliding <= scrub) {
    along = 0
    across = 0
  } else if (scrub > 0) {
    along *= (sliding - scrub) / sliding
    across *= (sliding - scrub) / sliding
  }
  // Base friction scales with total load, so a hard carve costs some speed.
  const lateralLoad = Math.min(required, grip)
  along = moveTowardZero(along, surface.mu * Math.hypot(normalAccel, lateralLoad) * dt)

  // Powder: sink toward an equilibrium that shrinks with speed (planing),
  // then pay compaction drag (worse when skidding) and plow drag.
  if (surface.depth > 0.02) {
    const v = Math.hypot(along, across)
    // Deeper-than-normal packs are softer: more static sink, plane a little later.
    const softness = 1 + Math.max(0, surface.depth - 0.35) * 1.5
    const loaded = normalAccel + lateralLoad * 0.1
    const staticSink = softness * PHYSICS.mass * loaded / (PHYSICS.powderK * PHYSICS.skiArea * (env.ski?.floatScale ?? 1))
    const planeSpeed = surface.vPlane * (0.9 + 0.25 * Math.min(1, surface.depth / 0.5))
    let equilibrium = Math.min(surface.depth, staticSink / (1 + (v / planeSpeed) ** 2))
    if (state.unweight > 0) equilibrium *= 0.22
    state.sink += (equilibrium - state.sink) * Math.min(1, dt / PHYSICS.sinkTime)
    // Compaction only resists while moving forward through new snow, so a
    // standing skier can still get going on a gentle pitch.
    const compaction = PHYSICS.skiWidthTotal * (PHYSICS.powderK / softness) * state.sink ** 2 * 0.45 * Math.min(1, v / 2.2)
    const displaced = 1 + Math.max(0, surface.depth - 0.2) * 4.2
    // Lined-up tips plow less; skidding throws a face-shot wall of snow.
    const plow = PHYSICS.plowCoefficient * PHYSICS.snowDensity * PHYSICS.skiWidthTotal * state.sink * v * v * displaced
    const decel = (compaction + plow) * (1 + state.skid * 1.85) / PHYSICS.mass
    const cut = decel * dt
    if (v <= cut) {
      along = 0
      across = 0
    } else {
      along *= (v - cut) / v
      across *= (v - cut) / v
      // Soft yaw damp: across decays gently so the float still turns.
      across *= Math.exp(-state.sink * v * dt * 0.55)
    }
  } else {
    state.sink = Math.max(0, state.sink - dt * 2)
  }

  // Two-stick skis: a wedge scrubs like a snowplough (it cannot hold a steep pitch), a butter
  // grinds its pressed end through the snow while the skis are across the travel, and the
  // weight back as the edge comes off gives a little speed out of the turn.
  if (effects && effects.wedgeDecel > 0) {
    const mag = Math.hypot(along, across)
    const cut = effects.wedgeDecel * Math.max(n.y, 0) * dt
    const keep = mag > cut ? (mag - cut) / mag : 0
    along *= keep
    across *= keep
  }
  if (buttering) {
    const mag = Math.hypot(along, across)
    const cut = LEGS.butterDrag * Math.sin(attack) * Math.max(n.y, 0) * dt
    const keep = mag > cut ? (mag - cut) / mag : 0
    along *= keep
    across *= keep
  }
  if (tech && tech.fore < 0 && speed > LEGS.reboundMinSpeed && Math.abs(state.edgeAngle) < Math.abs(edgeBefore) - 1e-4 && Math.abs(edgeBefore) >= (LEGS.reboundFromDeg * Math.PI) / 180) {
    along += LEGS.reboundAccel * -tech.fore * dt
  }

  if (brake > 0) {
    const mag = Math.hypot(along, across)
    // Pressing the skis into the snow: less of it on a steep pitch, where gravity also pulls along.
    const cut = PHYSICS.brakeDecel * brake * Math.max(n.y, 0) * dt
    if (mag <= cut) {
      along = 0
      across = 0
    } else {
      const keep = (mag - cut) / mag
      along *= keep
      across *= keep
    }
  }

  const dragArea = state.tuck && !braking && speed >= PHYSICS.skateMaxSpeed ? PHYSICS.dragAreaTuck : PHYSICS.dragAreaUpright
  applyDrag(along, across, dragArea, dt, (nextAlong, nextAcross) => {
    along = nextAlong
    across = nextAcross
  })

  if (Math.abs(along) < 1e-6) along = 0
  if (Math.abs(across) < 1e-6) across = 0

  const vx = edged.forward.x * along + edged.side.x * across
  const vz = edged.forward.z * along + edged.side.z * across
  const nextX = state.x + vx * dt
  const nextZ = state.z + vz * dt
  const next = readSample(sampleTerrain, nextX, nextZ)
  if (!next) {
    holdOffMap(state)
    return
  }

  const vy = edged.forward.y * along + edged.side.y * across
  const predictedY = state.y + vy * dt
  const planar2 = Math.hypot(along, across)
  // Look a quarter metre ahead: smoothed normals spread a lip over several
  // steps, so comparing with the very next sample would miss it.
  const look = 0.25 / Math.max(planar2, 0.1)
  const ahead = readSample(sampleTerrain, nextX + vx * look, nextZ + vz * look) ?? next
  const nextUp = facingUp(ahead.normal)
  const awayFromNext = vx * nextUp.x + vy * nextUp.y + vz * nextUp.z
  // Flex through short mogul crests. Holding crouch absorbs more, while release still pops.
  const overMogul = Math.max(ground.mogulHeight ?? 0, ahead.mogulHeight ?? 0) > 0.06
  const absorb = overMogul ? (state.jumpHeld ? 1.5 : 0.45) : 0
  const crest = planar2 > 4 && awayFromNext > FREESTYLE.takeoffNormalSpeed + absorb
  const drop = predictedY > next.height + PHYSICS.snapDistance && planar2 > 2
  // A pop let go just before the lip goes now, at the lip (or when its wait runs out).
  const fromQueue = !pop && state.popQueued !== undefined && (crest || drop || state.time >= state.popQueued)
  if (fromQueue) {
    pop = true
    state.popQueued = undefined
  }
  if (pop || crest || drop) {
    let px = vx
    let py = vy
    let pz = vz
    let hop180 = 0
    let hop180Armed = false
    let popVec: Vec3 | undefined
    if (pop) {
      // In deep snow a light pop is a bounce to unweight and open a turn.
      const charge = state.popCharge
      // Hop 180: out of switch any pop with a direction; from forward a held crouch, and not
      // in a mogul field, where the crouch is for soaking up bumps while steering.
      // Two-stick skis: the sticks are sideways for every turn, so a hop round needs switch, a
      // thrown flick or a butter's swivel; the throw or the swivel picks the way round.
      const carried = legState && Math.abs(legState.carry) >= LEGS.carryHop ? Math.sign(legState.carry) : 0
      const thrown = Math.abs(state.windup) > FREESTYLE.hop180Windup ? Math.sign(state.windup) : 0
      // Not off a lip: a pop there is a jump, spun by hand.
      const atLip = fromQueue || lipIn < Math.max(FREESTYLE.windupLipTime, feel.popBuffer)
      const armed = atLip
        ? false
        : legState
          ? (state.ridingSwitch && !buttering) || thrown !== 0 || carried !== 0
          : state.ridingSwitch || (charge >= FREESTYLE.hop180SwitchCharge && !overMogul)
      const turn = legState && (thrown || carried)
        ? thrown || carried
        : Math.abs(steer) > PHYSICS.steerDeadzone ? Math.sign(steer) : thrown
      hop180 = armed ? turn * Math.PI : 0
      if (legState && hop180) hop180 = hopToLine(turn, wrapAngle(travelBearing - Math.atan2(-vx, vz)))
      hop180Armed = armed
      // In deep snow a switch rider's hop round beats the bounce.
      if (state.sink > 0.1 && charge < 0.7 && !(state.ridingSwitch && hop180 !== 0)) {
        state.unweight = PHYSICS.powderUnweightTime
        state.popCharge = 0
      } else {
        const rampScale = clamp(1 - Math.max(0, vy) / FREESTYLE.popRampSpeed, FREESTYLE.popRampMin, 1)
        const base = (FREESTYLE.popMin + (FREESTYLE.popMax - FREESTYLE.popMin) * charge) * feel.pop
        const v = (hop180 !== 0 ? Math.max(base, FREESTYLE.hop180Pop) : base) * rampScale
        px += n.x * v
        py += n.y * v
        pz += n.z * v
        popVec = { x: n.x * v, y: n.y * v, z: n.z * v }
      }
    }
    if (overMogul && !(ground.ramp || ahead.ramp)) {
      // The legs soak up a bump face: keep at most a crest's (or a pop's) speed off the slope under the bumps.
      const base = facingUp(ahead.baseNormal ?? ground.baseNormal ?? n)
      const away = px * base.x + py * base.y + pz * base.z
      const keepAway = pop ? FREESTYLE.mogulPopAway : FREESTYLE.mogulCrestAway
      if (away > keepAway) {
        px -= base.x * (away - keepAway)
        py -= base.y * (away - keepAway)
        pz -= base.z * (away - keepAway)
      }
    }
    if (pop && state.unweight > 0 && !crest) {
      // Bounce only: stay on the snow this step.
    } else {
      const charge = state.popCharge
      state.grounded = false
      state.x = nextX
      state.y = Math.max(predictedY, next.height + 0.02)
      state.z = nextZ
      state.vx = px
      state.vy = py
      state.vz = pz
      beginAir(state, feel, pop)
      if (state.air) {
        if (pop && popVec) state.air.popUp = Math.max(0, popVec.y)
        state.air.quick = hop180
        state.air.quickArmed = hop180Armed && !feel.carry
        // A pop that comes down on a rail (off its take-on): a spin on, in quarter turns.
        if (pop && env.rails?.length) beginRailAir(state, 'on', null, sampleTerrain, env.rails, popVec)
        // Thrown up crouched (a take-on's lip) before letting go: the pop can still come.
        else if (!pop && state.jumpHeld) state.air.coyote = charge
        if (state.popSetup?.near && !state.air.rail && !hop180 && (pop || state.jumpHeld)) {
          startPopWindow(state.air, state.popSetup, pop, state.time)
        }
        // Two-stick skis: a butter's swivel carries into the spin, and a butter popped out of
        // names the trick and brings its points (it does not also score on the snow).
        if (legState && pop) {
          const swivel = (legState.buttering ? legState.pivotRate : legState.carry) * LEGS.butterCarry
          state.air.spinRate = clamp(state.air.spinRate + swivel, -FREESTYLE.spinRateMax, FREESTYLE.spinRateMax)
          const swung = Math.abs(legState.butter)
          const butter = legState.buttering && swung >= Math.PI / 2
            ? { prefix: `${legState.press > 0 ? 'Nose' : 'Tail'} Butter`, points: butterScore(swung).points }
            : legState.pending
          state.air.prefix = butter?.prefix ?? (flick === 'nollie' ? 'Nollie' : '')
          state.air.bonus = butter?.points ?? 0
          // A butter's swing on the snow counts in the name, with the spin in the air.
          state.air.snowSpin = countedSwing(!butter ? 0 : legState.buttering && swung >= Math.PI / 2 ? legState.butter : (legState.pending?.swing ?? 0))
          legState.pending = null
          legState.buttering = false
          legState.butter = 0
          legState.settle = 0
        }
      }
      return
    }
  }

  const landed = skiFrame(travelBearing, facingUp(next.normal))
  state.x = nextX
  state.y = next.height
  state.z = nextZ
  state.vx = landed.forward.x * along + landed.side.x * across
  state.vy = landed.forward.y * along + landed.side.y * across
  state.vz = landed.forward.z * along + landed.side.z * across
  state.pitch = pitchOf(next.normal)
  state.grounded = true
  state.offMap = false
}

function beginAir(state: SkiState, feel: Feel = FEEL.sim, popped = false): void {
  const travel = Math.atan2(-state.vx, state.vz)
  state.switchTakeoff = Math.abs(wrapAngle(state.heading - travel)) > Math.PI / 2
  state.air = newAir(state.windup)
  // The regular controls: the wind-up throws a spin by how long it was held, which rides on by itself,
  // and a carve into the lip twists it a little more (or less) its way.
  if (feel.carry && !state.legs && state.airHold) {
    state.air.spinRate = 0
    if (state.lipTrick) throwFromStick(state.air, state.lipTrick, (state.yawRate ?? 0) * FREESTYLE.carveCarry)
  } else if (feel.carry && !state.legs) {
    const thrown = throwSpin(state.windupHeld ?? 0)
    state.air.spinRate = thrown === 0 ? 0 : thrown + clamp((state.yawRate ?? 0) * FREESTYLE.carveCarry, -0.5, 0.5)
    if (thrown && throwFlip(state.flipWind ?? 0)) {
      state.air.lipCork = Math.sign(state.flipWind!)
      state.air.spinCruise = state.air.spinRate
    }
    // A flip wound up goes with the pop (a spin wound up as well makes it a cork, by the sticks at takeoff).
    const flip = thrown === 0 ? throwFlip(state.flipWind ?? 0) : 0
    if (flip !== 0) {
      if (popped) state.air.flipThrow = flip
      else state.air.flipWound = flip
    }
  }
  // A direction pushed in the crouch too late to wind up still counts just after the lip.
  if (feel.carry && !state.legs && !state.airHold) {
    const fresh = (since?: number) => since === undefined || state.time - since < 0.1
    const wound = Math.abs(state.windupHeld ?? 0)
    state.air.stick = {
      x: Boolean(state.windupHeld) || fresh(state.steerSince),
      y: Boolean(state.flipWind) || fresh(state.pitchSince),
      held: true,
      at: 0,
      wind: wound < FREESTYLE.lightWind ? 'light' : wound >= FREESTYLE.spinWindupFull * 0.9 ? 'full' : undefined,
    }
  }
  state.popCharge = 0
  state.windup = 0
  state.windupHeld = 0
  state.flipWind = 0
  state.sink = 0
}

function stepAir(
  state: SkiState,
  input: SkiInput,
  steer: number,
  released: boolean,
  sampleTerrain: SampleTerrain,
  dt: number,
  env: SkiEnv,
): void {
  const air = state.air ?? (state.air = newAir(0))
  const feelNow = FEEL[input.feel ?? 'sim']
  const hold = feelNow.carry && !state.legs && input.airScheme === 'hold'
  const classic = feelNow.carry && !state.legs && !hold
  // Hold through with a trick stick: that stick alone spins and flips.
  const pitchIn = clamp((hold && input.trick ? input.trick.y : input.pitch) ?? 0, -1, 1)
  const spinIn = hold && input.trick ? clamp(input.trick.x, -1, 1) : steer
  if (state.flipLock && Math.abs(pitchIn) < 0.2) state.flipLock = false
  if (air.coyote !== undefined && (released || air.time > (air.leftPop ? POP_WINDOW : FREESTYLE.popLate))) {
    if (released) {
      const rampScale = clamp(1 - Math.max(0, state.vy) / FREESTYLE.popRampSpeed, FREESTYLE.popRampMin, 1)
      const pop = (FREESTYLE.popMin + (FREESTYLE.popMax - FREESTYLE.popMin) * air.coyote) * rampScale * FEEL[input.feel ?? 'sim'].pop
      // Let go a beat after the take-on's lip threw you up: still the pop onto the rail, if it comes down on one.
      if (env.rails?.length) {
        state.vy += pop
        beginRailAir(state, 'on', null, sampleTerrain, env.rails, { x: 0, y: pop, z: 0 })
        if (!air.rail) state.vy -= pop
      }
      // Off any other lip a late pop still pops, a little less the later it comes.
      if (!air.rail) {
        const lift = pop * (1 - 0.4 * clamp(air.time / FREESTYLE.popLate, 0, 1))
        state.vy += lift
        air.popUp = (air.popUp ?? 0) + lift
        air.predictedFrom = -1
        if (air.flipWound) air.flipThrow = air.flipWound
      }
    }
    air.coyote = undefined
    air.flipWound = undefined
  }
  stepPopWindow(air, input)
  const railAir = air.rail
  // Re-predict the landing a few times a second for the snap assist.
  if (air.time - air.predictedFrom > 0.05 || air.time === 0) {
    if (railAir) repredictRailAir(state, air, railAir, sampleTerrain, env.rails ?? [])
    // Far enough ahead for the longest park gaps, which fly for over three seconds.
    else air.timeToLand = predictLanding(state, { x: state.vx, y: state.vy, z: state.vz }, sampleTerrain, feelNow.carry ? 5 : 3)
    air.predictedFrom = air.time
  }
  // No spin wound up for a rail pop: a fresh push just after it still picks the short one.
  if (classic && railAir && railAir.kind !== 'off' && railAir.dir === 0 && air.time <= FREESTYLE.railLate) {
    const pushed = Math.abs(steer) >= FREESTYLE.railWindupSteer ? Math.sign(steer) : 0
    if (pushed === 0) railAir.lateArmed = true
    else if (railAir.lateArmed) {
      railAir.dir = pushed
      air.quick = railSpinTarget(railAir.rel, pushed, false, railAir.catches, railAir.spinOn, railAir.catches ? Math.max(0, railAir.last - air.time) : air.timeToLand, air.spin)
    }
  }
  // Hop 180, a beat late: the direction pressed just after the pop still counts.
  if (air.quickArmed && !air.quick && air.time <= FREESTYLE.hop180Late && Math.abs(steer) > 0.3 && air.timeToLand <= FREESTYLE.hop180MaxAir) {
    air.quick = Math.sign(steer) * Math.PI
  }
  // Two-stick skis: the sticks pulled apart pose the legs (Iron Cross, Spread Eagle, Daffy).
  if (state.legs) {
    const { pose } = legPose(state.legs.tech)
    state.legs.pose = pose
    air.posing = pose !== null
    if (pose) {
      air.poses ??= {}
      air.poses[pose] = (air.poses[pose] ?? 0) + dt
    }
  }
  // Begin a held grab after the takeoff gesture.
  const setting = air.leftPop && air.time < GRAB_DELAY
  const dSpin = stepRotation(
    air,
    { steer: railAir ? 0 : spinIn, pitch: state.flipLock ? 0 : pitchIn, grab: !setting && Boolean(input.grab), grabKind: input.grabKind, momentum: Boolean(state.legs) && LEGS.spinMomentum, feel: feelNow, hold, classic, posture: input.tuck ? 1 : -clamp(input.brake, 0, 1) },
    dt,
    env.assist ?? true,
  )
  state.heading = wrapAngle(state.heading + dSpin)
  // Default controls: only a straight tuck slips through the air. Tucking for a flip or a grab used to carry a
  // rider several metres past the sweet spot on the biggest jumps, so the best tricks landed sketchy.
  const tricking = classic && (Boolean(air.grab) || Math.abs(air.flip) > 0.3 || Math.abs(air.spin) > 0.3)
  const dragArea = !tricking && (state.tuck || air.grab) ? PHYSICS.dragAreaTuck : PHYSICS.dragAreaUpright
  const speed = Math.hypot(state.vx, state.vy, state.vz)
  if (speed > 0) {
    const accel = (0.5 * PHYSICS.airDensity * dragArea * speed * speed) / PHYSICS.mass
    const keep = Math.max(0, 1 - (accel * dt) / speed)
    state.vx *= keep
    state.vy *= keep
    state.vz *= keep
  }
  state.vy -= PHYSICS.gravity * dt
  const nextX = state.x + state.vx * dt
  const nextY = state.y + state.vy * dt
  const nextZ = state.z + state.vz * dt

  if (env.rails?.length && (railAir || state.railCooldown <= 0)) {
    const next = { x: nextX, y: nextY, z: nextZ }
    const velocity = { x: state.vx, y: state.vy, z: state.vz }
    let caught: RailState | null = null
    if (!railAir) caught = tryCaptureRail(env.rails, next, velocity, state.heading)
    else if (railAir.catches) {
      // A pop onto or along a rail comes down on it once the spin is round, or when it must (the
      // skis about to drop below the top or run off the end); the last of the turn is the catch's.
      const left = (air.quick ?? 0) - air.spin
      const hit = railCatchAt(env.rails, next, velocity, railAir.kind === 'off' ? railAir.from : null)
      if (hit && (Math.abs(left) < 0.05 || air.time >= railAir.last - dt * 1.5)) {
        caught = captureRail(hit, velocity, state.heading + left)
        caught.headingRemainder = wrapAngle((caught.headingRemainder ?? 0) - left)
      }
    }
    if (caught) {
      enterRail(caught, next, velocity, railFeel(state, env))
      caught.pressArmed = Math.abs(input.pitch ?? 0) <= FREESTYLE.pressThreshold
      caught.fromAir = Boolean(railAir) || air.time > 0.15
      caught.balanceInput = clamp(input.railSteer ?? steer, -1, 1)
      if (railAir) noteRailCatch(state, caught, railAir, Math.round((air.quick || air.spin) / (Math.PI / 2)))
      else {
        finishAir(state, 'clean', false, 0, false, Boolean(env.ski?.board))
        state.railLine = newRailLine(caught)
      }
      state.air = null
      state.rail = caught
      placeOnRail(state)
      return
    }
  }

  const ground = readSample(sampleTerrain, nextX, nextZ)
  if (!ground) {
    holdOffMap(state)
    return
  }
  state.pitch = pitchOf(ground.normal)
  if (nextY > ground.height) {
    state.x = nextX
    state.y = nextY
    state.z = nextZ
    state.grounded = false
    return
  }
  const n = facingUp(ground.normal)
  const velocity = { x: state.vx, y: state.vy, z: state.vz }
  // Hop 180: if the snow met the skis early, land as if round and pivot the rest on the snow.
  const quick = air.quick ?? 0
  const hop180 = quick !== 0 && Math.abs(air.flip) < 0.7
  const short = hop180 ? quick - air.spin : 0
  const landHeading = wrapAngle(state.heading + short)
  if (hop180) air.spin = quick
  // Landing with the legs still posed is like landing still holding a grab.
  const legsOut = Boolean(input.grab) || Boolean(air.posing)
  const landing = gradeLanding(velocity, n, landHeading, air, legsOut, FEEL[input.feel ?? 'sim'])
  const tangent = projectOnPlane(velocity, n)
  // Short hops (bumps, small pops, rail approaches) are not graded harshly.
  const hop = (air.time < 0.55 && Math.abs(air.flip) < 0.7 && Math.abs(air.spin) < 1.15) || hop180
  // Deep powder cushions imperfect landings — face-shot sink, not a bail.
  const powderCushion =
    state.surface.depth > 0.15 &&
    landing.flipErrDeg < 50 &&
    landing.spinErrDeg < 50 &&
    !legsOut
  let grade = hop && landing.grade !== 'crash' ? 'clean' : landing.grade
  if (grade === 'crash' && powderCushion) grade = 'sketchy'
  // Soften the normal hit a little even on graded landings so big drops absorb through the legs.
  const powderKeep = powderCushion ? 0.88 + 0.08 * Math.min(1, state.surface.depth / 0.4) : 1
  // The legs soak up the first part of the impact on a short hop; only a hard slap costs speed.
  const keep = hop
    ? clamp(1 - Math.max(0, -dot(velocity, n) - PHYSICS.hopAbsorb) / PHYSICS.landingSoften, 0.6, 1)
    : landing.keep <= 0 && grade === 'crash'
      ? 0
      : Math.max(0, (landing.keep > 0 ? landing.keep : 0.72) * powderKeep * (1 - Math.min(0.15, landing.efh * 0.018)))
  state.x = nextX
  state.y = ground.height
  state.z = nextZ
  state.vx = tangent.x * keep
  state.vy = tangent.y * keep
  state.vz = tangent.z * keep
  state.grounded = true
  state.offMap = false
  state.flipLock = false
  state.sink = Math.min(state.surface.depth, state.sink + Math.min(0.35, landing.efh * 0.28 + (powderCushion ? 0.08 : 0)))
  if (powderCushion && grade !== 'crash') state.unweight = Math.max(state.unweight, 0.18)
  state.ridingSwitch = landing.switchLanding && grade !== 'crash'
  if (air.leftPop && !air.rail && !hop && grade !== 'crash' && Math.abs(input.popStick?.x ?? 0) >= 0.33) {
    state.popLanding = { at: state.time, side: Math.sign(input.popStick!.x) }
  }
  state.pivot = grade === 'crash' ? 0 : short
  state.pivotRate = undefined
  state.landingPivot = undefined
  // The regular controls: a landing a little off the line slides into line on the snow (the physics
  // rides the lined-up heading at once) instead of skidding speed away and drifting off the landing.
  // Not off a short hop (a mogul, a small pop), where the skis are off the line because you are turning.
  const lineUp = (FEEL[input.feel ?? 'sim'].lineUpDeg * Math.PI) / 180
  if (!hop && grade !== 'crash' && lineUp > 0) {
    const off = wrapAngle(landHeading + (landing.switchLanding ? Math.PI : 0) - Math.atan2(-tangent.x, tangent.z))
    if (Math.abs(off) > 0.005 && Math.abs(off) < lineUp) {
      state.pivot = -off
      state.pivotRate = FREESTYLE.lineUpRate
      if (air.leftPop?.initialHalves && !air.rail) state.landingPivot = { angle: -off, at: state.time }
    }
  }
  // Down off a rail: the whole rail trick scores now, its spin out included (or bails).
  const line = state.railLine
  state.railLine = null
  if (grade === 'crash') {
    crash(state)
  }
  if (line) {
    state.air = null
    publishRailLine(state, line, Math.round(air.spin / (Math.PI / 2)), grade, state.ridingSwitch)
    return
  }
  // A comp counts every air off its features; free skiing ignores small hops.
  const judged = Boolean(env.judgedAirs) && air.time > JUDGED_AIR_MIN
  // Two-stick skis: a short hop still scores a held leg pose, or a butter popped into it.
  const legsTrick = Boolean(state.legs) && ((air.bonus ?? 0) > 0 || Boolean(air.snowSpin) || heldPose(air) !== null)
  if (!hop || hop180 || judged || legsTrick) finishAir(state, grade, landing.switchLanding, landing.efh, judged, Boolean(env.ski?.board), landing)
  else state.air = null
}

/** Score the air that just ended and publish it as a trick event (`board`: named for a snowboard). */
function finishAir(state: SkiState, grade: TrickEvent['grade'], switchLanding: boolean, efh = 0, judged = false, board = false, errors?: { spinErrDeg: number; flipErrDeg: number }): void {
  const air = state.air
  state.air = null
  if (!air) return
  const pose = heldPose(air)
  const bonus = air.bonus ?? 0
  // Two-stick skis: a butter popped into the air is named for the whole way round, snow and air.
  const spin = air.spin + (air.snowSpin ?? 0)
  const tricky = judged || air.time > 0.5 || Math.abs(spin) > 2.5 || Math.abs(air.flip) > 3 || air.grabTime > 0.3 || pose !== null || bonus > 0
  if (!tricky) return
  const spinDeg = Math.round(Math.abs(spin) / Math.PI) * 180
  const flips = Math.round(Math.abs(air.flip) / (Math.PI * 2))
  const hop = Boolean(air.quick) && spinDeg === 180 && flips === 0 && !judged
  // The stance the trick started in: a butter that swung past a quarter turn changed it on the snow.
  const stanceChanges = Math.floor((Math.abs(air.snowSpin ?? 0) + Math.PI / 2) / Math.PI)
  const startedSwitch = stanceChanges % 2 === 1 ? !state.switchTakeoff : state.switchTakeoff
  const grab = mainGrab(air)
  state.trick = {
    seq: (state.trick?.seq ?? 0) + 1,
    kind: 'air',
    name: trickName(spin, air.flip, grab, startedSwitch, air.corkTime, pose?.pose ?? null, air.prefix ?? '', grabChain(air), board),
    points: (hop ? (grade === 'crash' ? 0 : FREESTYLE.hop180Points) : trickPoints(air, grade)) + (grade === 'crash' ? 0 : bonus),
    grade,
    efh,
    airTime: air.time,
    spinDeg,
    flips,
    grab,
    grabTime: air.grabTime,
    switchLanding,
    railMetres: 0,
    ...(hop ? { hop: true } : {}),
    ...(errors ? { spinErrDeg: errors.spinErrDeg, flipErrDeg: errors.flipErrDeg } : {}),
  }
}

/**
 * Two-stick skis: the hop round from skis `off` (radians) across the line of travel, turning
 * `way` (+1 or -1), to the next heading in line with it (forward or switch). Out of a butter
 * already a good way round, that finishes the half turn; otherwise it is about a half turn.
 */
export function hopToLine(way: number, off: number): number {
  if (way * off < 0 && Math.abs(off) >= Math.PI / 4) return way * Math.abs(off)
  return way * Math.PI - off
}

/** Two-stick skis: turn progress of the skis' line, -1 (start) to 1 (finish), or 0 on the flat. */
function turnProgressOf(travelBearing: number, fall: number | null, steer: number): number {
  return fall === null ? 0 : turnProgress(wrapAngle(travelBearing - fall), steer, (PHYSICS.maxTraverseDeg * Math.PI) / 180)
}

/** Two-stick skis: time a nose or tail press on the snow, and how far a butter has swivelled. */
function trackPress(state: SkiState, dt: number): void {
  const legs = state.legs
  if (!legs) return
  // The swivel a pop can carry: the butter's own, fading when it slows or stops.
  const faded = moveTowardZero(legs.carry, (LEGS.butterRate / LEGS.carryTime) * dt)
  const rate = legs.buttering ? legs.pivotRate : 0
  legs.carry = rate !== 0 && (Math.sign(rate) !== Math.sign(faded) || Math.abs(rate) >= Math.abs(faded)) ? rate : faded
  if (legs.pending) {
    legs.pending.left -= dt
    if (legs.pending.left <= 0) scorePending(state)
  }
  const tech: LegTechnique = legs.tech
  if (tech.press === 0) legs.dropped = false
  const press = legs.dropped ? 0 : tech.press
  const floor = LEGS.pressMinSpeed
  const manual = tech.manual !== null
  const pressing = press !== 0 && state.speed >= floor && (legs.buttering || manual || state.speed < LEGS.pressMaxSpeed)
  // A butter let go keeps counting while the skis swivel on into line (`settle`).
  if (legs.settle !== 0 && legs.press !== 0) {
    legs.pressTime += dt
    legs.butter += legs.pivotRate * dt
    return
  }
  if (!pressing || press !== legs.press) endPress(state, true)
  if (!pressing) return
  // A manual picked up again on landing carries on from where it left the snow.
  if (legs.held && legs.press === 0) {
    if (manual && legs.held.press === press) {
      legs.pressTime = legs.held.time
      legs.pressHeld = legs.held.time
      legs.balance = legs.held.balance * 0.5
      legs.held = null
    } else scoreHeld(state)
  }
  legs.press = press
  legs.manual = manual
  if (manual) {
    // The balance: it falls away from the middle, the snow rocks it, the stick holds it.
    const rock = LEGS.manualWobble * (1 + LEGS.manualTire * legs.pressTime) * Math.sin(legs.pressTime * 2.3 + Math.sin(legs.pressTime * 0.9) * 1.7)
    legs.balance += (LEGS.manualTip * legs.balance + rock + LEGS.manualStick * tech.manual!) * dt
    if (Math.abs(legs.balance) >= 1) {
      const slipped = legs.balance > 0
      endPress(state, !slipped)
      if (slipped) {
        legs.slash = LEGS.slashTime
        legs.slashWay = Math.sign(tech.turn) || 1
        legs.slashDecel = (state.speed * LEGS.slashScrub) / LEGS.slashTime
      }
      legs.dropped = true
      return
    }
  } else {
    legs.balance = 0
  }
  // The weight forward or back through a carve is technique, not a press to score.
  if (legs.buttering || Math.abs(tech.turn) < LEGS.turnFull) legs.pressTime += dt
  // A butter arms only from a press held near straight; a diagonal push is a turn with the weight forward or back.
  if (Math.abs(tech.turn) < LEGS.turnFrom) legs.pressHeld += dt
  if (legs.buttering) legs.butter += legs.pivotRate * dt
}

/** What a butter that swung this far (radians) scores, in half turns, counting up to `butterMaxDeg`. */
function butterScore(swung: number): { halves: number; points: number } {
  if (swung < (LEGS.butterMinDeg * Math.PI) / 180) return { halves: 0, points: 0 }
  const halves = Math.min(Math.round(LEGS.butterMaxDeg / 180), Math.max(1, Math.round(swung / Math.PI)))
  return { halves, points: LEGS.butterPoints * halves }
}

/** A butter's swing as it counts toward a name: signed, at most `butterMaxDeg`. */
function countedSwing(swing: number): number {
  const cap = (LEGS.butterMaxDeg * Math.PI) / 180
  return clamp(swing, -cap, cap)
}

/**
 * End a press. On the snow it scores: a press by how long it was held, and a butter by how
 * far it swung, after a moment (`carryTime`) in case a flick pops it into the air. Into the
 * air or onto a rail it does not score.
 */
function endPress(state: SkiState, score = false): void {
  const legs = state.legs
  if (!legs) return
  if (score && legs.press !== 0) {
    const end = legs.press > 0 ? 'Nose' : 'Tail'
    const swung = Math.abs(legs.butter)
    const butter = butterScore(swung)
    const press = legs.pressTime >= LEGS.pressMinTime ? Math.round(LEGS.pressPoints * Math.min(legs.pressTime, LEGS.pressMaxTime)) : 0
    if (swung >= Math.PI / 2) {
      if (legs.pending) scorePending(state)
      legs.pending = butter.halves
        ? { name: `${end} Butter ${butter.halves * 180}`, points: butter.points, spinDeg: butter.halves * 180, prefix: `${end} Butter`, swing: legs.butter, left: LEGS.carryTime }
        : { name: press ? `${end} Press` : '', points: press, spinDeg: 0, prefix: `${end} Butter`, swing: legs.butter, left: LEGS.carryTime }
    } else if (press) {
      snowTrick(state, `${end} Press`, press, 0)
    }
  }
  legs.press = 0
  legs.pressTime = 0
  legs.pressHeld = 0
  legs.butter = 0
  legs.buttering = false
  legs.settle = 0
  legs.manual = false
  legs.balance = 0
}

/** A manual ridden off a roll is kept for a moment: land still holding it and it carries on. */
function keepManual(state: SkiState): void {
  const legs = state.legs
  if (!legs || !legs.manual || legs.press === 0 || legs.buttering) return
  legs.held = { press: legs.press, time: legs.pressTime, balance: legs.balance, left: LEGS.manualAir }
}

/** Score a manual that left the snow and was not picked up again on landing. */
function scoreHeld(state: SkiState): void {
  const held = state.legs?.held
  if (!held) return
  state.legs!.held = null
  if (held.time >= LEGS.pressMinTime) snowTrick(state, `${held.press > 0 ? 'Nose' : 'Tail'} Press`, Math.round(LEGS.pressPoints * Math.min(held.time, LEGS.pressMaxTime)), 0)
}

/** Score a butter that ended on the snow and did not pop into the air. */
function scorePending(state: SkiState): void {
  const pending = state.legs?.pending
  if (!pending) return
  state.legs!.pending = null
  if (pending.name) snowTrick(state, pending.name, pending.points, pending.spinDeg)
}

function snowTrick(state: SkiState, name: string, points: number, spinDeg: number): void {
  state.trick = {
    seq: (state.trick?.seq ?? 0) + 1,
    kind: 'snow',
    name,
    points,
    grade: 'clean',
    efh: 0,
    airTime: 0,
    spinDeg,
    flips: 0,
    grab: null,
    grabTime: 0,
    switchLanding: state.ridingSwitch,
    railMetres: 0,
    hop: true,
  }
}

/**
 * Start a crash. `entrySpeed` is the planar speed (m/s) that sets how long
 * the rider stays down and how far they slide; defaults to current velocity.
 */
export function beginCrash(state: SkiState, entrySpeed = Math.hypot(state.vx, state.vz)): void {
  state.crashSpeed = Math.max(0, entrySpeed)
  state.crashAge = 0
  const planar = Math.hypot(state.vx, state.vz)
  state.crashHeading = planar > 0.2 ? Math.atan2(-state.vx, state.vz) : state.heading
  // About 1.2 s at a crawl, up to about 2.8 s past 25 m/s.
  state.crashed = FREESTYLE.crashTime * (0.75 + Math.min(1.25, state.crashSpeed / 18))
  state.grounded = true
  state.mode = 'crashed'
  state.rail = null
  state.railLine = null
  state.air = null
}

function crash(state: SkiState): void {
  beginCrash(state)
}

function stepCrashed(state: SkiState, sampleTerrain: SampleTerrain, dt: number): void {
  state.crashed -= dt
  state.crashAge += dt
  // Slow with snow friction plus tumble loss so fast crashes slide farther.
  const speed = Math.hypot(state.vx, state.vz)
  const decel = 3.5 + Math.min(10, speed * 0.28)
  const keep = speed > 0 ? Math.max(0, 1 - (decel * dt) / speed) : 0
  state.vx *= keep
  state.vz *= keep
  state.x += state.vx * dt
  state.z += state.vz * dt
  const ground = readSample(sampleTerrain, state.x, state.z)
  if (!ground) {
    holdOffMap(state)
    return
  }
  state.y = ground.height
  state.vy = 0
  if (state.crashed <= 0) {
    // Get up facing down the hill; gear is back under the boots (view re-attaches).
    state.crashed = 0
    state.crashSpeed = 0
    state.crashAge = 0
    state.crashHeading = 0
    state.vx = state.vz = 0
    const fall = fallLineHeading(facingUp(ground.normal))
    state.ridingSwitch = false
    if (fall !== null) state.heading = fall
    state.crashGrace = PHYSICS.crashGraceTime
    state.air = null
    state.rail = null
  }
}

/** The rail feel for these controls: see `RAIL_FEEL`. */
function railFeel(state: SkiState, env: SkiEnv): RailFeel {
  return RAIL_FEEL[env.feel ?? (state.legs ? 'sim' : 'arcade')]
}

function placeOnRail(state: SkiState): void {
  const rail = state.rail
  if (!rail) return
  const { point, tangent } = railAt(rail.rail, rail.s)
  // Just caught, the skis are still sliding over onto the top from where they met it.
  const settle = rail.settle
  const rate = rail.settleRate
  state.x = point.x + (settle?.x ?? 0)
  state.y = point.y + (settle?.y ?? 0)
  state.z = point.z + (settle?.z ?? 0)
  state.vx = tangent.x * rail.vs + (rate?.x ?? 0)
  state.vy = tangent.y * rail.vs + (rate?.y ?? 0)
  state.vz = tangent.z * rail.vs + (rate?.z ?? 0)
  const railHeading = Math.atan2(-tangent.x, tangent.z)
  state.heading = wrapAngle(railHeading + rail.headingOffset + (rail.headingRemainder ?? 0))
  state.grounded = true
}

function stepOnRail(
  state: SkiState,
  input: SkiInput,
  steer: number,
  balanceWind: number,
  jump: boolean,
  pop: boolean,
  sampleTerrain: SampleTerrain,
  dt: number,
  env: SkiEnv,
): void {
  const rail = state.rail
  if (!rail) return
  // Crouch to charge the pop, as on the snow. A throw that also feeds balance leans less.
  if (jump) state.popCharge = Math.min(1, state.popCharge + dt / FREESTYLE.chargeTime)
  const noise = Math.sin(state.time * 7.3) * 0.9 + Math.sin(state.time * 13.1 + 1.7) * 0.6
  const pitch = clamp(input.pitch ?? 0, -1, 1)
  const feel = railFeel(state, env)
  const outcome = pop ? 'end' : stepRail(rail, jump ? clamp(steer - balanceWind + crouchedBalance(balanceWind), -1, 1) : steer, dt, noise, pitch, feel)
  placeOnRail(state)
  state.edgeAngle = 0
  state.skid = rail.style === 'slide' ? 1 : 0
  if (outcome === 'riding') return
  // Leave the rail: carry the tangent velocity, plus a pop or a soft step-off.
  const { tangent } = railAt(rail.rail, rail.s)
  const lift = pop ? FREESTYLE.popMin + (FREESTYLE.popMax - FREESTYLE.popMin) * Math.max(0.5, state.popCharge) : 0.55
  state.vy += lift
  const side = { x: -tangent.z, z: tangent.x }
  // Off the side you fell to; off the end or popped, drifting the way you lean, so the exit carries the ride.
  const drift = outcome === 'fell' ? Math.sign(rail.balance) * 1.5 : clamp(rail.balance, -1, 1) * feel.exitDrift * (pop ? 0.5 : 1)
  state.vx += side.x * drift
  state.vz += side.z * drift
  state.y += 0.05
  // The ride so far joins the rail trick, which scores when the skis are back on the snow.
  const line = state.railLine ?? (state.railLine = newRailLine(rail))
  foldRailRide(line, rail)
  if (outcome === 'fell') line.fell = true
  state.rail = null
  state.railCooldown = 0.35
  state.flipLock = Math.abs(pitch) > FREESTYLE.pressThreshold
  state.grounded = false
  // Short dismount air is graded as a hop so step-offs do not false-bail.
  state.air = newAir(0)
  beginRailAir(state, pop ? 'pop' : 'off', rail.rail, sampleTerrain, env.rails ?? [rail.rail], pop ? { x: 0, y: lift, z: 0 } : undefined)
  state.popCharge = 0
  const ground = readSample(sampleTerrain, state.x, state.z)
  if (!ground) holdOffMap(state)
}

function railTrickStick(input: SkiInput): number | undefined {
  return input.airScheme === 'hold' && input.trick ? clamp(input.trick.x, -1, 1) : undefined
}

/** Filter out shared-stick balance before reading a rail spin. */
function railThrow(steer: number, balanceInput: number | undefined): number {
  if (balanceInput === undefined) return steer
  const increase = (steer - balanceInput) * Math.sign(steer)
  return Math.abs(steer) >= FREESTYLE.railThrowSteer && increase >= FREESTYLE.railThrowDelta ? steer : 0
}

/**
 * Rail spin wind-up: while crouched (jump held) the last direction the stick was pushed past
 * `railWindupSteer`, and for how long. Let go of for long, it lapses. The step jump is let go
 * (the pop) only adds a direction if there was none, so the stick springing back as the
 * thumb comes off does not undo the wind-up.
 */
function trackRailWindup(state: SkiState, steer: number, jump: boolean, released: boolean, dt: number): void {
  if (released) {
    if (state.spinDir === 0 && Math.abs(steer) >= FREESTYLE.railWindupSteer) state.spinDir = Math.sign(steer)
    return
  }
  if (!jump) {
    state.spinDir = 0
    state.spinHeld = 0
    state.spinIdle = 0
    return
  }
  if (Math.abs(steer) >= FREESTYLE.railWindupSteer) {
    const dir = Math.sign(steer)
    state.spinHeld = dir === state.spinDir ? state.spinHeld + dt : dt
    state.spinDir = dir
    state.spinIdle = 0
  } else if (state.spinDir !== 0) {
    state.spinIdle += dt
    if (state.spinIdle > FREESTYLE.railWindupForget) {
      state.spinDir = 0
      state.spinHeld = 0
    }
  }
}

/** Crouched on a rail: the stick balances as usual up to the wind-up threshold, and much less past it. */
function crouchedBalance(steer: number): number {
  const over = Math.abs(steer) - FREESTYLE.railWindupSteer
  return over <= 0 ? steer : Math.sign(steer) * (FREESTYLE.railWindupSteer + over * FREESTYLE.railCrouchBalance)
}

/**
 * Start an air onto, along or off a rail: predict where it comes down (back on a rail, or the
 * snow) and set its spin from the wind-up. A pop from the snow that will not reach a rail is
 * left as an ordinary air. A pop (`pop`, the velocity it added) that comes down on a rail is
 * only as big as its spin needs, so a 90 on or a switch-up is a hop that meets the rail soon
 * after, not a launch halfway down it.
 */
function beginRailAir(
  state: SkiState,
  kind: RailAir['kind'],
  from: Rail | null,
  sampleTerrain: SampleTerrain,
  rails: readonly Rail[],
  pop?: Vec3,
): void {
  const air = state.air
  if (!air) return
  const skip = kind === 'off' ? from : null
  // Only the rails it could reach (most pops are nowhere near one); from the snow, only ones straight ahead.
  const reach = Math.hypot(state.vx, state.vz) * 1.6 + 2
  const near = kind === 'on' ? railsAhead(rails, state.x, state.z, state.vx, state.vz, reach) : railsWithin(rails, state.x, state.z, reach)
  if (kind === 'on' && !near.length) return
  let predicted = predictRailAir(near, state, { x: state.vx, y: state.vy, z: state.vz }, sampleTerrain, skip)
  const line = state.railLine
  // A pop in the first metre or so of a rail, before any spin, is the spin on (jump let go a beat late).
  const onIfCaught = kind === 'on' || (kind === 'pop' && line !== null && line.on === 0 && !line.ups.length && line.metres <= FREESTYLE.railOnGrace)
  const popped = kind !== 'off'
  const dir = popped ? state.spinDir : 0
  const full = popped && state.spinHeld >= FREESTYLE.railWindupFull
  const rel = wrapAngle(state.heading - Math.atan2(-state.vx, state.vz))
  if (pop && near.length) {
    // Choose the smallest share of the pop that leaves enough air to finish the wound-up spin.
    const whole = predicted
    const quarter = Math.PI / 2
    let fitted = false
    for (const wantFull of full ? [true, false] : [false]) {
      const wanted = Math.max(Math.abs(railSpinTarget(rel, dir, wantFull, true, onIfCaught, Infinity)), quarter)
      const needed = wanted / FREESTYLE.railSpinRateMax + FREESTYLE.railSpinEarly + 0.03
      for (const share of [0.2, 0.4, 0.6, 0.8, 1]) {
        const velocity = { x: state.vx - pop.x * (1 - share), y: state.vy - pop.y * (1 - share), z: state.vz - pop.z * (1 - share) }
        const tried = share === 1 ? whole : predictRailAir(near, state, velocity, sampleTerrain, skip)
        if (!tried.rail || tried.first < needed || (whole.rail && tried.rail !== whole.rail)) continue
        state.vx = velocity.x
        state.vy = velocity.y
        state.vz = velocity.z
        predicted = tried
        fitted = true
        break
      }
      if (fitted) break
    }
  }
  const catches = predicted.rail !== null
  if (kind === 'on' && !catches) return
  const spinOn = onIfCaught && catches
  air.rail = {
    kind,
    from,
    catches,
    dir,
    full,
    rel,
    spinOn,
    last: air.time + predicted.time,
  }
  // Paced to meet the rail as it first can (or the snow); a long spin may run on to the last moment.
  air.timeToLand = predicted.first
  air.predictedFrom = air.time
  air.quick = railSpinTarget(rel, dir, full, catches, spinOn, predicted.time)
  air.quickArmed = false
  air.quickRail = true
}

/** Re-predict a rail air; if it now comes down somewhere else (a rail or the snow), aim the spin at a stop that lands there. */
function repredictRailAir(state: SkiState, air: AirState, railAir: RailAir, sampleTerrain: SampleTerrain, rails: readonly Rail[]): void {
  const predicted = predictRailAir(rails, state, { x: state.vx, y: state.vy, z: state.vz }, sampleTerrain, railAir.kind === 'off' ? railAir.from : null)
  air.timeToLand = predicted.first
  railAir.last = air.time + predicted.time
  const catches = predicted.rail !== null
  if (catches === railAir.catches) return
  railAir.catches = catches
  air.quick = railSpinTarget(railAir.rel, railAir.dir || Math.sign(air.quick ?? 0), railAir.full, catches, railAir.spinOn, predicted.time, air.spin)
}

/** A rail air came down on a rail: a spin on starts (or names) the rail trick, a turn along it is a switch-up. */
function noteRailCatch(state: SkiState, caught: RailState, railAir: RailAir, quarters: number): void {
  let line = state.railLine
  // Onto a different rail: the last one scores as it stood.
  if (line && line.rail !== caught.rail) {
    publishRailLine(state, line, 0, 'clean', false)
    line = null
  }
  if (!line || railAir.kind === 'on') {
    state.railLine = newRailLine(caught, railAir.spinOn ? quarters : 0)
    return
  }
  if (caught.style === 'slide') line.slid = true
  if (railAir.spinOn) {
    line.on = quarters
    line.style = caught.style
    line.lastTurn = Math.sign(quarters)
  } else if (quarters !== 0) {
    // A 180 from a slide is a frontswap when it turns through facing down the rail, a backswap through facing up it.
    const q0 = quarterOf(railAir.rel)
    const home = q0 === 1 ? -1 : q0 === 3 ? 1 : 0
    const side = Math.abs(quarters) === 2 && home !== 0 ? (Math.sign(quarters) === home ? 'front' : 'back') : null
    line.ups.push({ turn: quarters, side })
    line.lastTurn = Math.sign(quarters)
  }
}

/** Publish a finished rail trick. `out` is the spin off it in quarter turns; a bailed landing scores nothing. */
function publishRailLine(state: SkiState, line: RailLine, out: number, grade: TrickEvent['grade'], landedSwitch: boolean): void {
  const bailed = grade === 'crash'
  const sketchy = !bailed && grade === 'sketchy'
  state.trick = {
    seq: (state.trick?.seq ?? 0) + 1,
    kind: 'rail',
    name: railLineName(line, out, landedSwitch),
    points: bailed ? 0 : Math.round(railLinePoints(line, out, landedSwitch) * (sketchy && !line.fell ? 0.6 : 1)),
    grade: bailed ? 'crash' : line.fell || sketchy ? 'sketchy' : 'clean',
    efh: 0,
    airTime: 0,
    spinDeg: Math.abs(out) * 90,
    flips: 0,
    grab: null,
    grabTime: 0,
    switchLanding: landedSwitch,
    railMetres: line.metres,
    slipped: line.fell,
  }
}

function applyDrag(
  along: number,
  across: number,
  dragArea: number,
  dt: number,
  write: (along: number, across: number) => void,
): void {
  const speed = Math.hypot(along, across)
  if (speed <= 0) {
    write(along, across)
    return
  }
  const accel = (0.5 * PHYSICS.airDensity * dragArea * speed * speed) / PHYSICS.mass
  const keep = Math.max(0, 1 - (accel * dt) / speed)
  write(along * keep, across * keep)
}

function finish(state: SkiState, steer: number, brake: number): void {
  state.speed = Math.hypot(state.vx, state.vy, state.vz)
  state.mode = classify(state, steer, brake)
}

function classify(state: SkiState, steer: number, brake: number): SkiMode {
  if (state.offMap) return 'off-map'
  if (state.crashed > 0) return 'crashed'
  if (state.rail) return 'rail'
  if (!state.grounded) return 'air'
  if (brake > PHYSICS.brakeEngage && state.speed > PHYSICS.brakeModeSpeed) return 'braking'
  if (state.speed < PHYSICS.stillSpeed) return 'still'
  if (state.skid >= PHYSICS.skidMode) return 'skidding'
  const edgeHeld = Math.abs(state.edgeAngle) >= (PHYSICS.carveEdgeMinDeg * Math.PI) / 180
  if (edgeHeld && Math.abs(steer) > PHYSICS.steerDeadzone) return 'carving'
  if (state.tuck) return 'tucked'
  return 'straight'
}

/** Stick deflection slews heading toward a traverse and does not pass it. */
function slewHeading(heading: number, steer: number, rate: number, dt: number, fallLine: number | null = null): number {
  if (Math.abs(steer) <= PHYSICS.steerDeadzone) return heading
  // On a slope the held stick slews toward a heading measured from the local
  // fall line, so it settles in a traverse. On the flat (or in the air) it
  // just keeps turning.
  if (fallLine === null) return moveTowardAngle(heading, heading + Math.sign(steer) * Math.PI * 0.5, rate * dt)
  // Work in angles from the fall line, without wrapping, so going from one
  // traverse to the other turns down through the fall line, never the short
  // way round through uphill.
  const off = wrapAngle(heading - fallLine)
  const targetOff = steer * ((PHYSICS.maxTraverseDeg * Math.PI) / 180)
  const delta = targetOff - off
  // Never turn against the stick (past the traverse it holds instead).
  if (Math.sign(delta) !== Math.sign(steer)) return heading
  const step = Math.sign(delta) * Math.min(Math.abs(delta), rate * dt)
  return wrapAngle(fallLine + off + step)
}

/** Ski yaw in rad/s, from the sidecut or a leg pivot. */
export function skiYawRate(speed: number, steerMag: number, edgeRad: number, sidecut: number, model: TurnModel = 'classic'): number {
  const v = Math.max(0, speed)
  const pivot = steerYawRate(v, steerMag)
  if (steerMag <= PHYSICS.steerDeadzone) return pivot

  const radius = sidecut * Math.cos(Math.min(edgeRad, 1.4))
  const sidecutRate = edgeRad < 0.02 ? 0 : v / radius
  const classic = Math.max(pivot, Math.min(sidecutRate, LOAD_MAX * PHYSICS.gravity / Math.max(v, 1)))
  if (model === 'classic' || v <= 28 / 3.6) return classic

  // Blend out the leg pivot above short-swing speeds. Limit the carve rate
  // at speed so the requested radius grows with centripetal acceleration.
  const transition = clamp((v * 3.6 - 28) / 12, 0, 1)
  const blend = transition * transition * (3 - 2 * transition)
  const widePivot = pivot / (1 + ((v - 15 / 3.6) / 2.5) ** 2)
  const wideCarve = Math.min(sidecutRate, 0.75 * PHYSICS.gravity / v) * steerMag
  return classic + (Math.max(widePivot, wideCarve) - classic) * blend
}

/** Heading that points straight down the slope, or null on the flat. */
export function fallLineHeading(n: Vec3): number | null {
  const horizontal = Math.hypot(n.x, n.z)
  if (horizontal < PHYSICS.flatSlopeSin) return null
  // The normal leans toward downhill, so its horizontal part is the fall line.
  return Math.atan2(-n.x, n.z)
}

/**
 * Lateral acceleration the edges can hold, m/s². Edge plus some angulation
 * sets the cutting resistance (tan of the angle, plus 0.2 for a flat ski,
 * after Komissarov 2021); the snow caps it at `latMax` g-units.
 */
export function edgeGrip(normalAccel: number, edgeRad: number, braking: boolean, latMax: number): number {
  const edge = Math.abs(edgeRad)
  const angulation = (PHYSICS.angulationDeg * Math.PI) / 180 * clamp((edge - 0.17) / 0.35, 0, 1)
  const mu = Math.min(Math.tan(Math.min(edge + angulation, 1.3)) + 0.2, latMax)
  const grip = normalAccel * mu
  return braking ? grip * PHYSICS.brakeGripScale : grip
}

/** Shortest air a judged comp scores, seconds (a mogul crest is less). */
export const JUDGED_AIR_MIN = 0.25

/** The most edge keyboard steering asks for at this speed (m/s), degrees. */
export function keyboardEdgeCap(speed: number): number {
  const [from, to] = PHYSICS.keyEdgeFadeKmh
  const t = clamp((speed * 3.6 - from) / (to - from), 0, 1)
  return PHYSICS.maxEdgeDeg + (PHYSICS.keyEdgeHighDeg - PHYSICS.maxEdgeDeg) * t
}

/**
 * Hockey-stop side. The stick wins. Otherwise yaw toward the side the skis
 * are already on relative to travel. Perfectly aligned skis open to the right.
 */
function chooseBrakeSide(steer: number, heading: number, travel: number): number {
  if (Math.abs(steer) > PHYSICS.steerDeadzone) return Math.sign(steer)
  const misalign = wrapAngle(heading - travel)
  if (Math.abs(misalign) > PHYSICS.steerDeadzone) return Math.sign(misalign)
  return 1
}

function clampStep(current: number, target: number, step: number): number {
  return current < target ? Math.min(target, current + step) : Math.max(target, current - step)
}

function holdOffMap(state: SkiState): void {
  state.offMap = true
  state.grounded = false
  state.vx = 0
  state.vy = 0
  state.vz = 0
  state.speed = 0
  state.skid = 0
  state.mode = 'off-map'
}

function readSample(sampleTerrain: SampleTerrain, x: number, z: number): SurfaceSample | null {
  const sample = sampleTerrain(x, z)
  if (!sample) return null
  const { height, normal } = sample
  if (!Number.isFinite(height) || !Number.isFinite(normal.x) || !Number.isFinite(normal.y) || !Number.isFinite(normal.z)) {
    return null
  }
  if (Math.hypot(normal.x, normal.y, normal.z) < PHYSICS.minNormalLength) return null
  return sample
}

function facingUp(normal: Vec3): Vec3 {
  const n = unit(normal)
  return n.y < 0 ? scale(n, -1) : n
}

function pitchOf(normal: Vec3): number {
  return Math.acos(clamp(Math.abs(unit(normal).y), 0, 1))
}
