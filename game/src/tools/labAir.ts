/**
 * The rider lab's long-air line (`rider.html?sim&action=air`): a steady slope with a kicker and
 * a drop every `gap` metres, so each lap is a 2.5 second air onto a steeper landing (at the 17 m/s
 * the lab holds on the run-in), the kind the backcountry mountain will have. `airMove` is the scripted input for each air, written with
 * inputs only (stick, jump, grab), so the same script plays on any build of the sim.
 */
import type { SampleTerrain, SkiInput } from '../sim'

export interface AirLine {
  sampleTerrain: SampleTerrain
  /** Metres from `z` to the next lip. */
  toLip: (z: number) => number
  /** Which air (0, 1, 2 ...) the lip ahead of `z` is. */
  index: (z: number) => number
}

export interface AirLineOptions {
  pitchDeg?: number
  /** Metres between lips. */
  gap?: number
  /** Kicker: the snow rises this far over `ramp` metres to the lip. */
  kick?: number
  ramp?: number
  /** Past the lip the hill falls away a further `drop` metres over `landing` metres: a steep landing. */
  drop?: number
  landing?: number
  /** Z of the first lip. */
  first?: number
}

const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t))

export function createAirLine(options: AirLineOptions = {}): AirLine {
  const { pitchDeg = 26, gap = 320, kick = 4, ramp = 34, drop = 60, landing = 110, first = 420 } = options
  const grade = Math.tan((pitchDeg * Math.PI) / 180)
  const height = (z: number): number => {
    const k = Math.floor((z - first) / gap)
    const past = z - first - k * gap
    const before = gap - past
    // Past lips each leave the hill `drop` lower; the one just behind is still falling away.
    const fallen = drop * (Math.max(0, k) + (k >= 0 ? smooth(past / landing) : 0))
    const rise = before < ramp ? kick * (1 - before / ramp) ** 2 : 0
    return -grade * z - fallen + rise
  }
  const sampleTerrain: SampleTerrain = (_x, z) => {
    const h = 0.25
    const dz = (height(z + h) - height(z - h)) / (2 * h)
    const length = Math.hypot(dz, 1)
    return { height: height(z), normal: { x: 0, y: 1 / length, z: -dz / length } }
  }
  return {
    sampleTerrain,
    toLip: (z) => (z < first ? first - z : gap - ((z - first) % gap)),
    index: (z) => (z < first ? 0 : Math.floor((z - first) / gap) + 1),
  }
}

/** The moves the lab cycles through, one per air. */
export const AIR_MOVES = ['slow360', 'fast', 'grab', 'backflip', 'cork', 'stick', 'straight'] as const
export type AirMove = (typeof AIR_MOVES)[number]

/**
 * The input for one move. `toLip` metres and `speed` m/s on the run-in; `airTime` seconds since
 * the lip (negative on the snow). Crouch for the last second of the run-in, set the spin in the
 * crouch, let go at the lip.
 */
export function airMove(move: AirMove, toLip: number, speed: number, airTime: number): SkiInput {
  const input: SkiInput = { steer: 0, brake: 0, tuck: false, jump: false, grab: false, pitch: 0 }
  const eta = toLip / Math.max(speed, 1)
  if (airTime < 0) {
    input.jump = eta < 1 && eta > 0.03
    // The set: a touch of direction for a slow spin, held for a fast one.
    const set = move === 'slow360' ? 0.08 : move === 'fast' || move === 'grab' || move === 'cork' ? 0.3 : 0
    if (input.jump && eta < set) input.steer = 1
    return input
  }
  switch (move) {
    case 'fast':
      // Pulled in (crouch held) for the first half, then opened out to spot the landing.
      input.jump = airTime > 0.15 && airTime < 1.1
      break
    case 'grab':
      input.grab = airTime > 0.3 && airTime < 1.7
      input.grabKind = 'mute'
      // Let the stick go, then push it: a tweak.
      if (airTime > 0.9 && airTime < 1.6) input.steer = 1
      break
    case 'backflip':
      if (airTime > 0.1 && airTime < 0.7) input.pitch = -1
      break
    case 'cork':
      if (airTime > 0.15 && airTime < 1.2) input.pitch = -1
      input.jump = airTime > 0.15 && airTime < 1.2
      break
    case 'stick':
      // No wind-up: the stick held over for the whole air.
      input.steer = 1
      break
  }
  return input
}

/** Hold the run-in at `speed` m/s (the lab has no brake that keeps the skis straight): eases the velocity on the snow, leaves the air alone. */
export function holdSpeed(state: { grounded: boolean; crashed: number; vx: number; vy: number; vz: number; speed: number }, speed: number, dt: number): void {
  if (!state.grounded || state.crashed > 0) return
  const now = Math.hypot(state.vx, state.vy, state.vz)
  if (now < 0.5) return
  const k = 1 + ((speed - now) / now) * Math.min(1, dt * 2.5)
  state.vx *= k
  state.vy *= k
  state.vz *= k
}
