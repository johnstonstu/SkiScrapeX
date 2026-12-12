import { LEGS, type LegInput } from '../sim/legs'

/**
 * Two-stick skis on a controller (experimental, skis only; the sim side is `sim/legs.ts`).
 * The left stick is the left ski, the right stick the right ski: sideways tips that ski on
 * edge, up and down move its weight to the tip or the tail.
 *
 * Pops are flicked, as in skateboarding games: load both sticks down (the tails) or up (the
 * tips), then flick them through to the other side. Down then up is an ollie, up then down
 * a nollie. Swing the sticks sideways as they go (a diagonal flick) and it throws a spin that
 * way. Easing the sticks back instead, or letting go, just stands up: no pop. A on the pad
 * still crouches and pops as before.
 */
export const FLICK = {
  /** Both sticks (their mean) past this load a pop: the same line as a press. */
  load: LEGS.pressLevel,
  /** A flick must reach this far on the other side... */
  reach: 0.4,
  /** ...within this long after leaving the load, seconds. Slower is standing up. */
  window: 0.2,
  /** After a pop the sticks must come back inside this before the next load. */
  rearm: 0.3,
  /** A pop or a stand-up is reported for this long, so a frame with no physics step cannot lose it, seconds. */
  hold: 0.1,
  /**
   * Swinging the sticks sideways during the flick throws a spin that way: the swing (in stick
   * travel) under the first number is no throw, and the second is a full one.
   */
  throwFrom: 0.25,
  throwFull: 0.6,
}

/**
 * "Steer + body", the experimental control route for skis and the snowboard (Stu, 2026-12-01:
 * one stick per ski was hard to read and hard to jump and pick a direction with, and was dropped
 * from the game; its reader stays below because the ski model's tests drive the skis with it). The left stick steers as it always has; the right
 * stick is your weight. Leaning it into the turn tightens and grips, leaning it out skids and
 * scrubs, up and down put the weight on the tips or tails (presses, and butters with the left
 * stick). The right stick alone flicks the pop, so the left is free to pick the way round. It is
 * turned into the same two-ski input, so the ski model in `sim/legs.ts` is shared.
 */
export const BODY = {
  /** Right stick sideways inside this is standing centred. */
  leanFrom: 0.2,
  /** Left stick sideways over which a lean counts fully as into or out of the turn. */
  turnFrom: 0.15,
  /** A full lean out pushes the outside ski this much further over than the inside (0.5 is a full stem). */
  stem: 0.5,
  /** A crouch held this long with the left stick over throws the pop that way (a hop 180, or a wound-up spin off a jump), seconds. */
  throwHold: 0.2,
  /** In the air the right stick, back or forward past this, flips (once it has been let back toward the middle, or pulled through to the other side, since takeoff). */
  flip: 0.45,
  /**
   * Manuals (snowboard): the right stick held up or down between these two, going near straight,
   * holds the weight on the nose or tail at any speed, with a balance to keep. Past the second it
   * is a crouch (down) and loads the flick pop, so the pop loads there, not at the press line.
   */
  manualFrom: 0.3,
  manualLoad: 0.8,
  /** The middle share of that band where the stick neither adds to nor eases the manual: a thumb does not hold a stick to a hair. */
  manualRest: 0.3,
}

/** Up or down on the sticks past this flips in the air, presses on a rail and picks the grab (as on the one stick). */
const PITCH_LEVEL = 0.45

export interface Sticks {
  /** Gamepad axes, -1..1, y positive down (as the pad reports it). */
  lx: number
  ly: number
  rx: number
  ry: number
}

export interface TwoStickRead {
  legs: LegInput
  /** Mean sideways, the steer. */
  steer: number
  /** The sideways that winds up a rail spin: the steer without the right stick's lean on a rail. */
  spin: number
  /** Mean up/down, + forward. */
  fore: number
  /** Up/down for flips and rail presses (0 inside the dead band). Steer + body: the right stick, in the air and on a rail only. */
  pitch: number
  /** Up/down that picks the grab when a trigger goes down: +1 up, -1 down, 0 neither. Steer + body: the left stick. */
  choose: number
  /** Steer + body: left stick forward pushes along, or tucks at speed. (One stick per ski tucks on a button.) */
  tuck: boolean
  /** An ollie is loaded on the tails (crouched and charging). */
  jump: boolean
  /** The load was let go without a flick: stand up, do not pop. */
  noPop: boolean
}

const clamp1 = (v: number) => Math.max(-1, Math.min(1, v))

export function createTwoStick() {
  let phase: 'idle' | 'loaded' | 'leaving' | 'spent' = 'idle'
  let side = 0
  let leftAt = 0
  let loadedAt = 0
  let weight: [number, number] = [0, 0]
  let manualOn = false
  let poseArmedX = false
  let flipArmed = false
  let wasAir = false
  let takeoffBy = 0
  let popUntil = -Infinity
  let popKind: 'ollie' | 'nollie' = 'ollie'
  let popThrow = 0
  let loadTip = 0
  let standUntil = -Infinity
  return {
    /** `now` in seconds. `sensitivity` scales the sideways, as the Steering sensitivity setting does for one stick. */
    read(sticks: Sticks, now: number, sensitivity = 1, style: 'skis' | 'body' = 'skis', at: boolean | 'snow' | 'air' | 'rail' = 'snow', poses = true, manuals = false): TwoStickRead {
      const where = at === true ? 'air' : at === false ? 'snow' : at
      const airborne = where === 'air'
      const body = style === 'body'
      let tip: [number, number]
      let fore: [number, number]
      let mean: number
      let sideways: number
      let bodyLean = 0
      let manual: number | undefined
      // On a rail the line is the manual's too, so a tail press has its own band under the crouch.
      const loadAt = body && (manuals || where === 'rail') ? BODY.manualLoad : FLICK.load
      let railLean = 0
      let bodyPitch = 0
      if (body) {
        const steer = clamp1(sticks.lx * sensitivity)
        const by = clamp1(-sticks.ry)
        let bx = Math.abs(sticks.rx) <= BODY.leanFrom ? 0 : clamp1((Math.sign(sticks.rx) * (Math.abs(sticks.rx) - BODY.leanFrom)) / (1 - BODY.leanFrom))
        mean = by
        sideways = steer
        railLean = where === 'rail' ? bx : 0
        weight = [bx, by]
        if (airborne) {
          // The right stick is still the body. Back or forward flips; sideways poses the skis (left crosses
          // the tips, an Iron Cross; right spreads them, a Spread Eagle). Whichever way the stick is further
          // over wins, so a flip never poses and a pose never flips. The left stick only spins.
          // The stick is still where the flick (or a manual, or a lean) left it at takeoff: it flips once it
          // has been back toward the middle or pulled through to the other side, and poses once it has been
          // back to the middle sideways.
          // Where it was on the last frame on the snow, so a pull that lands in the very frame of takeoff still counts as through.
          if (!wasAir) flipArmed = Math.abs(takeoffBy) < FLICK.rearm
          if (Math.abs(by) < FLICK.rearm || (by * takeoffBy < 0 && Math.abs(by) >= BODY.flip)) flipArmed = true
          if (Math.abs(sticks.rx) < FLICK.rearm) poseArmedX = true
          const flipping = flipArmed && Math.abs(by) >= BODY.flip && Math.abs(by) >= Math.abs(sticks.rx)
          if (flipping) bodyPitch = by
          if (!poseArmedX || !poses || flipping) bx = 0
          tip = [clamp1(steer - bx), clamp1(steer + bx)]
          fore = [0, 0]
        } else {
          poseArmedX = false
          flipArmed = false
          takeoffBy = by
          // On a rail up and down press the nose or the tail. Right back is the crouch that loads the pop
          // off, as on the snow, and is not also a tail press.
          if (where === 'rail' && Math.abs(by) > PITCH_LEVEL && by > -loadAt) bodyPitch = by
          const way = clamp1(steer / BODY.turnFrom)
          const lean = bx * way
          bodyLean = lean
          const into = Math.max(0, lean)
          const out = Math.max(0, -lean) * BODY.stem
          // A manual: the stick held partway up or down. It starts near straight and then holds through a turn.
          const depth = Math.abs(by)
          manualOn = manuals && where === 'snow' && depth >= BODY.manualFrom && (manualOn || Math.abs(steer) < LEGS.turnFull)
          let weightFore = by
          if (manualOn) {
            weightFore = Math.sign(by) * Math.max(depth, LEGS.pressLevel)
            const mid = (BODY.manualFrom + BODY.manualLoad) / 2
            if (depth < BODY.manualLoad) {
              const off = clamp1((depth - mid) / (BODY.manualLoad - mid))
              manual = Math.abs(off) <= BODY.manualRest ? 0 : (Math.sign(off) * (Math.abs(off) - BODY.manualRest)) / (1 - BODY.manualRest)
            }
          }
          tip = [clamp1(steer + out), clamp1(steer - out)]
          fore = [clamp1(weightFore + way * into), clamp1(weightFore - way * into)]
        }
        wasAir = airborne
      } else {
        tip = [clamp1(sticks.lx * sensitivity), clamp1(sticks.rx * sensitivity)]
        fore = [clamp1(-sticks.ly), clamp1(-sticks.ry)]
        mean = (fore[0] + fore[1]) / 2
        sideways = (tip[0] + tip[1]) / 2
        weight = [0, mean]
      }
      if (phase === 'idle') {
        if (Math.abs(mean) >= loadAt) {
          phase = 'loaded'
          side = Math.sign(mean)
          loadTip = sideways
          loadedAt = now
        }
      } else if (phase === 'loaded') {
        loadTip = sideways
        if (side * mean < loadAt) {
          phase = 'leaving'
          leftAt = now
        }
      } else if (phase === 'leaving') {
        if (side > 0 && -side * mean >= FLICK.reach && Math.abs(loadTip) >= LEGS.turnFull && Math.abs(sideways) >= LEGS.turnFull && loadTip * sideways > 0) {
          // Carving the same way from tips to tails: that is the weight moving back through a
          // turn, not a nollie. Stand up, no pop. (Tails to tips in a carve still ollies.)
          phase = 'spent'
          standUntil = now + FLICK.hold
        } else if (-side * mean >= FLICK.reach) {
          phase = 'spent'
          popKind = side < 0 ? 'ollie' : 'nollie'
          // One stick per ski throws with the swing of the flick; steer + body with the left stick held through a crouch.
          const swing = body ? (leftAt - loadedAt >= BODY.throwHold ? sideways : 0) : sideways - loadTip
          popThrow = Math.abs(swing) < FLICK.throwFrom ? 0 : clamp1(swing / FLICK.throwFull)
          popUntil = now + FLICK.hold
          standUntil = -Infinity
        } else if (side * mean >= loadAt) {
          phase = 'loaded'
        } else if (now - leftAt > FLICK.window) {
          phase = 'idle'
          standUntil = now + FLICK.hold
        }
      } else if (Math.abs(mean) < FLICK.rearm) {
        phase = 'idle'
      }
      const lean = { ...(bodyLean !== 0 ? { lean: bodyLean } : {}), ...(manual !== undefined ? { manual } : {}) }
      const legs: LegInput = now < popUntil ? { tip, fore, ...lean, pop: popKind, ...(popThrow ? { throw: popThrow } : {}) } : { tip, fore, ...lean }
      // Steer + body: the left stick's up and down is the tuck (or push along) and, with a trigger, the grab
      // choice. It does not flip and does not press: those are the body, the right stick.
      const leftFore = clamp1(-sticks.ly)
      const pitchFrom = body ? bodyPitch : mean
      const chooseFrom = body ? leftFore : mean
      return {
        legs,
        steer: body ? clamp1(sideways + railLean) : (tip[0] + tip[1]) / 2,
        spin: body ? sideways : (tip[0] + tip[1]) / 2,
        fore: mean,
        pitch: Math.abs(pitchFrom) > PITCH_LEVEL ? pitchFrom : 0,
        choose: Math.abs(chooseFrom) > PITCH_LEVEL ? Math.sign(chooseFrom) : 0,
        // One stick per ski has no stick left for a tuck: it is on a button (X / Square), which works in both styles.
        tuck: body && leftFore >= LEGS.pressLevel && Math.abs(leftFore) >= Math.abs(sticks.lx),
        // Only the tails load crouches (the ollie). Weight on the tips is a press or a lean forward: it
        // stays standing, and a nollie pops straight from the flick (`legs.pop`).
        jump: (phase === 'loaded' || phase === 'leaving') && side < 0,
        noPop: now < standUntil,
      }
    },
    /** Forget a load in progress (menus, lifts, a lost window focus). */
    reset() {
      phase = 'idle'
      side = 0
      popUntil = -Infinity
      standUntil = -Infinity
      weight = [0, 0]
      manualOn = false
      wasAir = false
      flipArmed = false
      takeoffBy = 0
    },
    /** Steer + body: where the right stick has the weight, [sideways, tail to tip], each -1 to 1, for the readout. */
    get weight(): readonly [number, number] {
      return weight
    },
    /** 'tails' or 'tips' while a pop is loaded, for the readout. */
    get loaded(): 'tails' | 'tips' | null {
      return phase === 'loaded' || phase === 'leaving' ? (side < 0 ? 'tails' : 'tips') : null
    },
  }
}
