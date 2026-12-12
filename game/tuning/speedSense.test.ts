/**
 * Speed sense probe, part of `npm run tune` (`npm run tune -- speedSense`, not CI). How fast does the follow
 * camera make a given speed look? Rides a rider at a held speed straight down a steady groomed plane and
 * prints, per speed: where the camera sits, the lens, how big the rider is on screen, and how fast the snow
 * streams through the picture (screen heights per second) beside the rider and at the bottom of the screen.
 * Then a linked-turn pass: how far the rider swings across the picture and how much the view turns.
 *
 * The usual measure of speed sense is optic flow: speed over eye height. A camera that lifts and draws back
 * as the rider speeds up takes some of that away again; this prints how much.
 *
 * `SLOPE=25` changes the pitch (degrees), `TUCK=1` tucks, `LEAD=0` puts the camera's trail back.
 */
import { it } from 'vitest'
import { createSkiState, type SampleTerrain, type SkiState } from '../src/sim'
import { FOLLOW, createFollowCamera, speedLens, type FollowFrame } from '../src/player/followCamera'

const out = (s: string) => process.stdout.write(s + '\n')
const RAD = Math.PI / 180
const FRAME = 1 / 60
const BASE_FOV = 58
const ASPECT = 16 / 9
// `LEAD=0` is the camera before the trail was taken out (0.9.86 as first built).
if (process.env.LEAD !== undefined) FOLLOW.lead = Number(process.env.LEAD)

function plane(deg: number): SampleTerrain {
  const g = Math.tan(deg * RAD)
  const len = Math.hypot(g, 1)
  // Falls toward +Z (south), as heading 0 faces.
  return (_x, z) => ({ height: -z * g, normal: { x: 0, y: 1 / len, z: g / len } })
}

/** Screen position of a world point: x, y in half screen heights from the centre (y up), and depth along the view. */
function project(f: FollowFrame, fov: number, x: number, y: number, z: number) {
  let fx = f.lookX - f.x, fy = f.lookY - f.y, fz = f.lookZ - f.z
  const fl = Math.hypot(fx, fy, fz)
  fx /= fl; fy /= fl; fz /= fl
  // right = forward x up
  let rx = -fz, rz = fx
  const rl = Math.hypot(rx, rz)
  rx /= rl; rz /= rl
  const ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy
  const dx = x - f.x, dy = y - f.y, dz = z - f.z
  const depth = dx * fx + dy * fy + dz * fz
  const t = Math.tan((fov / 2) * RAD)
  return { x: (dx * rx + dz * rz) / depth / t, y: (dx * ux + dy * uy + dz * uz) / depth / t, depth }
}

function place(state: SkiState, terrain: SampleTerrain, speed: number, heading: number, slope: number, dt: number) {
  const c = Math.cos(slope * RAD)
  state.heading = heading
  state.vx = -Math.sin(heading) * speed * c
  state.vz = Math.cos(heading) * speed * c
  state.x += state.vx * dt
  state.z += state.vz * dt
  state.y = terrain(state.x, state.z)!.height
  state.vy = 0
  state.speed = speed
  state.grounded = true
}

export interface SpeedRow { kmh: number; back: number; clear: number; fov: number; rider: number; flowSide: number; flowLow: number; eyeHeights: number }

export function speedRow(kmh: number, slope: number, tuck: boolean, lens = speedLens): SpeedRow {
  const terrain = plane(slope)
  const cam = createFollowCamera()
  const state = createSkiState({ x: 0, z: 0, heading: 0 })
  state.tuck = tuck
  const speed = kmh / 3.6
  let f = cam.frame
  for (let i = 0; i < 300; i++) {
    place(state, terrain, speed, 0, slope, FRAME)
    f = cam.step(state, terrain, FRAME, { style: 'steady', snap: i === 0 })
  }
  const fov = BASE_FOV + lens(speed, tuck)
  const back = Math.hypot(f.x - state.x, f.z - state.z)
  const clear = f.y - terrain(f.x, f.z)!.height
  const feet = project(f, fov, state.x, state.y, state.z)
  const head = project(f, fov, state.x, state.y + 1.75, state.z)
  // Snow streaming past: a point on the snow 5 m to the side of the rider, and the snow at the bottom edge of the picture.
  const flow = (x: number, z: number) => {
    const a = project(f, fov, x, terrain(x, z)!.height, z)
    const b = project(f, fov, x, terrain(x, z - speed * Math.cos(slope * RAD) * FRAME)!.height, z - speed * Math.cos(slope * RAD) * FRAME)
    return (Math.hypot(a.x - b.x, a.y - b.y) / 2) / FRAME
  }
  // Bottom edge: walk the snow back from the rider toward the camera until it leaves the picture.
  let lowZ = state.z
  for (let d = 0; d < back; d += 0.1) {
    const p = project(f, fov, state.x, terrain(state.x, state.z - d)!.height, state.z - d)
    if (p.depth < 0.5 || p.y < -0.95) break
    lowZ = state.z - d
  }
  return { kmh, back, clear, fov, rider: (head.y - feet.y) / 2, flowSide: flow(state.x + 5, state.z), flowLow: flow(state.x, lowZ), eyeHeights: speed / clear }
}

it('speed sense: what each speed looks like through the follow camera', () => {
  const slope = Number(process.env.SLOPE ?? 15)
  const tuck = process.env.TUCK === '1'
  out(`\nFollow camera at a held speed, ${slope} degree groomed plane${tuck ? ', tucked' : ''} (base lens ${BASE_FOV}, back ${FOLLOW.back}, height ${FOLLOW.height})`)
  out('km/h   back m  over snow m  lens deg  rider % of screen  snow beside (screens/s)  snow at bottom (screens/s)  eye heights/s')
  const rows = [20, 30, 45, 60, 75, 90, 105, 120, 140].map((k) => speedRow(k, slope, tuck))
  for (const r of rows) {
    out(`${String(r.kmh).padStart(4)}   ${r.back.toFixed(1).padStart(5)}   ${r.clear.toFixed(2).padStart(9)}   ${r.fov.toFixed(1).padStart(7)}   ${(r.rider * 100).toFixed(1).padStart(15)}   ${r.flowSide.toFixed(2).padStart(20)}   ${r.flowLow.toFixed(2).padStart(24)}   ${r.eyeHeights.toFixed(1).padStart(11)}`)
  }
  const a = rows[1], b = rows[5]
  out(`30 to 90 km/h: speed x3.0, snow beside the rider x${(b.flowSide / a.flowSide).toFixed(2)}, eye heights/s x${(b.eyeHeights / a.eyeHeights).toFixed(2)}, rider ${(a.rider * 100).toFixed(0)}% to ${(b.rider * 100).toFixed(0)}% of the screen`)
})

it('linked turns: how far the rider swings across the picture, and how much the view turns', () => {
  const slope = Number(process.env.SLOPE ?? 15)
  out('\nLinked turns (heading swings either side of the fall line), steady and tight camera')
  out('style   km/h  swing deg  period s   rider across screen (half widths, max)   view turn deg (peak to peak)   view turn deg/s (max)')
  for (const style of ['steady', 'tight'] as const) {
    for (const [kmh, swing, period] of [[40, 40, 2.4], [60, 30, 3], [80, 20, 3.6], [60, 60, 5]] as const) {
      const terrain = plane(slope)
      const cam = createFollowCamera()
      const state = createSkiState({ x: 0, z: 0, heading: 0 })
      const speed = kmh / 3.6
      let maxAcross = 0, lo = Infinity, hi = -Infinity, maxRate = 0, last = 0
      for (let i = 0; i < 60 * period * 4; i++) {
        const t = i * FRAME
        place(state, terrain, speed, swing * RAD * Math.sin((2 * Math.PI * t) / period), slope, FRAME)
        const f = cam.step(state, terrain, FRAME, { style, snap: i === 0 })
        const yaw = Math.atan2(-(f.lookX - f.x), f.lookZ - f.z) / RAD
        if (t > period) {
          const p = project(f, BASE_FOV + speedLens(speed, false), state.x, state.y + 0.9, state.z)
          maxAcross = Math.max(maxAcross, Math.abs(p.x) / ASPECT)
          lo = Math.min(lo, yaw); hi = Math.max(hi, yaw)
          maxRate = Math.max(maxRate, Math.abs(yaw - last) / FRAME)
        }
        last = yaw
      }
      out(`${style.padEnd(6)}  ${String(kmh).padStart(4)}  ${String(swing).padStart(9)}  ${String(period).padStart(8)}   ${maxAcross.toFixed(2).padStart(38)}   ${(hi - lo).toFixed(1).padStart(28)}   ${maxRate.toFixed(1).padStart(20)}`)
    }
  }
})
