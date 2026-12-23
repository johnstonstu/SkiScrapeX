/**
 * What the last jump looked like, so a note about it can be acted on (Stu, 2026-12-06, after ChatGPT's
 * review of the park feel theories: "a spot alone loses the run-up"). It keeps two things:
 *
 * - The approach: the rider on the snow a couple of seconds before the last real air (or rail), copied with
 *   speed, heading and edge, so the pause menu's Retry approach can put them back on the same run-up.
 * - The last air: speed at the lip before and after the park's trim, the line into it, spin leaving the lip,
 *   air time, the trick, how far off the landing was and where on the jump it came down, for the ride report.
 *
 * Pure: no DOM. Call `beforePace` and `step` after every physics step (around the park pace), `landed` with
 * the park's landing call.
 */
import { wrapAngle } from '../sim/vec'
import type { SkiState } from '../sim'

/** A spot on a run-up the rider can be put back on. */
export interface Approach {
  /** A copy of the rider on the snow, with the jump, crouch and wind-up let go. */
  state: SkiState
  /** Seconds from there to the takeoff (or onto the rail) the first time. */
  lead: number
  /** What it led to: a park feature's name, a rail, or a jump. */
  what: string
}

/** The last jump (a park feature's, or a second or more of air anywhere), for the ride report. */
export interface AirReport {
  what: string
  /** Speed at the approach spot, m/s (null without one). */
  runUp: number | null
  /** Speed leaving the lip before and after the park's trim, m/s. */
  lipBefore: number
  lipAfter: number
  /** Off a park jump: degrees the takeoff was off the jump's line and metres off its middle (+ to the skier's right). */
  offLine: number | null
  offMiddle: number | null
  /** Spin rate leaving the lip, degrees a second (+ to the right). */
  spinAtLip: number
  /** Pop off the lip, m/s up (0 for none). */
  popUp: number
  airTime: number
  /** The trick as named, its landing grade, and the landing's errors (skis off the line, tipped, impact as metres of fall). */
  trick: string | null
  grade: string | null
  spinErr: number | null
  flipErr: number | null
  efh: number | null
  /** Where on a park jump it came down: sweet, cased or overshot. */
  outcome: string | null
  crashed: boolean
}

/** What a takeoff came off: a park feature (its axis and lip), or plain snow. */
export interface Takeoff {
  what: string
  feature?: { dirX: number; dirZ: number; lip?: { x: number; z: number } }
}

/** Seconds between copies of the rider on the snow, and how many seconds of them are kept. */
const SAMPLE = 0.1
const KEEP = 6
/** How far back up the run-up the approach starts, and the least run-up it leaves. */
export const APPROACH_LEAD = 2.5
const MIN_LEAD = 0.8
/** Seconds after a landing (or getting up) before the snow counts as a run-up. */
const SETTLE = 0.3
/**
 * An air off a park feature this long or more is a jump; off anything else it takes `BIG_AIR` (a pop on the
 * flat flies about 0.6 s with the regular controls, and riding on between features must not lose the run-up).
 */
export const JUMP_AIR = 0.3
export const BIG_AIR = 1

const deg = (r: number) => (r * 180) / Math.PI
/** Seconds of air that make a takeoff a jump worth keeping. */
const airNeeded = (takeoff: Takeoff) => (takeoff.feature ? JUMP_AIR : BIG_AIR)

/** The rider copied for a retry: the same place, speed, heading and edge, the inputs let go. */
export function approachCopy(state: SkiState): SkiState {
  const copy = structuredClone({ ...state, trick: null, air: null, rail: null, railLine: null }) as SkiState
  copy.jumpHeld = false
  copy.popCharge = 0
  copy.windup = 0
  copy.windupHeld = undefined
  copy.flipWind = undefined
  copy.lipTrick = undefined
  copy.popSetup = undefined
  copy.popLanding = undefined
  copy.popQueued = undefined
  copy.crouchSince = undefined
  copy.pitchSince = undefined
  copy.steerSince = undefined
  copy.spinHeld = 0
  copy.spinIdle = 0
  copy.spinDir = 0
  return copy
}

/** Put the rider back on an approach. Their clock and last trick stay, so nothing replays or runs backwards. */
export function restoreApproach(skier: SkiState, approach: Approach): void {
  const { time, trick } = skier
  Object.assign(skier, structuredClone(approach.state))
  skier.time = time
  skier.trick = trick
}

export function createRideLog() {
  const ring: { time: number; state: SkiState }[] = []
  let lastSample = -Infinity
  /** When the rider last came (back) onto the snow. */
  let groundSince = -Infinity
  let wasOnSnow = true
  let preSpeed = 0
  /** The takeoff under way: where its approach would start and what it came off. */
  let pending: {
    at: number
    pick: { time: number; state: SkiState } | null
    takeoff: Takeoff
    lipBefore: number
    lipAfter: number
    offLine: number | null
    offMiddle: number | null
    spinAtLip: number
    popUp: number
    seq: number
    committed: boolean
  } | null = null
  let approach: Approach | null = null
  /** Put back by a retry: kept as it is while the next run-up leads to the same thing. */
  let retried: Approach | null = null
  let lastAir: AirReport | null = null
  let stage: unknown = null

  /** The copy to start an approach from: about `APPROACH_LEAD` back, on snow ridden since the last landing. */
  const choose = (takeoffAt: number) => {
    const usable = ring.filter((r) => r.time >= groundSince + SETTLE && r.time <= takeoffAt - MIN_LEAD)
    const pool = usable.length ? usable : ring.filter((r) => r.time >= groundSince)
    if (!pool.length) return null
    let pick = pool[0]
    for (const r of pool) if (r.time <= takeoffAt - APPROACH_LEAD) pick = r
    return pick
  }

  const commit = (what: string) => {
    if (!pending?.pick || pending.committed) return
    pending.committed = true
    if (retried && retried.what === what) {
      approach = retried
    } else approach = { state: pending.pick.state, lead: pending.at - pending.pick.time, what }
    retried = null
  }

  return {
    get approach(): Approach | null {
      return approach
    },
    get lastAir(): AirReport | null {
      return lastAir
    },
    /** A new start on the same stage: the run-up copies go, the last approach and air stay. */
    reset() {
      ring.length = 0
      retried = null
      lastSample = -Infinity
      groundSince = -Infinity
      wasOnSnow = true
      pending = null
    },
    /** The stage being ridden: another one (the demo park, test slopes) drops everything. */
    setStage(next: unknown) {
      if (next === stage) return
      stage = next
      this.reset()
      approach = null
      retried = null
      lastAir = null
    },
    /** The rider was put back on `approach`: the next run-up to the same thing keeps it exactly. */
    restored(at: Approach) {
      this.reset()
      retried = at
      approach = at
    },
    /** After the physics step, before the park pace trims the lip speed. */
    beforePace(skier: SkiState) {
      preSpeed = skier.speed
    },
    /** After the physics step and the park pace. `under` names what a takeoff came off (asked only at a takeoff). */
    step(skier: SkiState, under: () => Takeoff) {
      const onSnow = skier.grounded && !skier.rail && skier.crashed <= 0
      if (onSnow && !wasOnSnow) groundSince = skier.time
      if (onSnow && skier.time - lastSample >= SAMPLE - 1e-6) {
        // A relocated rider needs a new run-up even when the stage has not changed.
        const last = ring.at(-1)
        if (last && wasOnSnow && Math.hypot(skier.x - last.state.x, skier.z - last.state.z) >
          2 + Math.max(last.state.speed, skier.speed) * (skier.time - last.time)) {
          ring.length = 0
          retried = null
        }
        lastSample = skier.time
        ring.push({ time: skier.time, state: approachCopy(skier) })
        while (ring.length && ring[0].time < skier.time - KEEP) ring.shift()
      }
      // Off the snow, not falling: a takeoff (or straight onto a rail or box).
      if (wasOnSnow && !onSnow && skier.crashed <= 0) {
        const takeoff = under()
        let offLine: number | null = null
        let offMiddle: number | null = null
        const f = takeoff.feature
        if (f) {
          const travel = Math.atan2(-skier.vx, skier.vz)
          offLine = deg(wrapAngle(travel - Math.atan2(-f.dirX, f.dirZ)))
          // The skier's right of a line heading (dirX, dirZ) is (-dirZ, dirX).
          if (f.lip) offMiddle = (skier.x - f.lip.x) * -f.dirZ + (skier.z - f.lip.z) * f.dirX
        }
        pending = {
          at: skier.time,
          pick: choose(skier.time),
          takeoff,
          lipBefore: preSpeed,
          lipAfter: skier.speed,
          offLine,
          offMiddle,
          spinAtLip: deg(skier.air?.spinRate ?? 0),
          popUp: skier.air?.popUp ?? 0,
          seq: skier.trick?.seq ?? 0,
          committed: false,
        }
      }
      if (pending) {
        if (skier.air) pending.popUp = Math.max(pending.popUp, skier.air.popUp ?? 0)
        if (skier.air && skier.air.time >= airNeeded(pending.takeoff)) commit(pending.takeoff.what)
      }
      if (pending && skier.rail) {
        // Onto a rail: its run-up is the approach; what comes off the rail is the rail's, not this takeoff's.
        commit(pending.takeoff.what === 'jump' ? 'rail' : pending.takeoff.what)
        pending = null
      }
      if (pending) {
        // Back on the snow, or down: the air is over.
        if (!skier.air) {
          const air = skier.time - pending.at
          if (air >= airNeeded(pending.takeoff)) {
            const trick = skier.trick && skier.trick.seq !== pending.seq && skier.trick.kind === 'air' ? skier.trick : null
            lastAir = {
              what: pending.takeoff.what,
              runUp: pending.pick ? pending.pick.state.speed : null,
              lipBefore: pending.lipBefore,
              lipAfter: pending.lipAfter,
              offLine: pending.offLine,
              offMiddle: pending.offMiddle,
              spinAtLip: pending.spinAtLip,
              popUp: pending.popUp,
              airTime: trick?.airTime ?? air,
              trick: trick?.name ?? null,
              grade: trick?.grade ?? (skier.crashed > 0 ? 'crash' : null),
              spinErr: trick?.spinErrDeg ?? null,
              flipErr: trick?.flipErrDeg ?? null,
              efh: trick?.efh ?? null,
              outcome: null,
              crashed: skier.crashed > 0,
            }
          }
          pending = null
        }
      }
      wasOnSnow = onSnow
    },
    /** Where the park says the last air came down (app/parkPace.ts `takeLanding`). */
    landed(outcome: string) {
      if (lastAir) lastAir.outcome = outcome
    },
  }
}

export type RideLog = ReturnType<typeof createRideLog>
