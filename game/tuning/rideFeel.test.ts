import { existsSync, writeFileSync } from 'node:fs'
import { it } from 'vitest'
import { loadApexWorld } from '../tests/apexWorld'
import { buildMoguls } from '../src/world/moguls'
import { createSurfaceSampler } from '../src/world/snow'
import type { Point2 } from '../src/world/resort'
import { FIXED_DT, createSkiState, stepSkier, type SkiEnv } from '../src/sim'
import { SKI_MODELS } from '../src/ui/riderPanel'
import { createFollowCamera } from '../src/player/followCamera'

/**
 * Ride every named line run fast, on the regular controls with the follow camera, and print what a rider
 * would feel: airs nobody asked for, hard landings, crashes, the quickest swing of the view and sudden
 * steps in the camera's height. `RIDE_BOARD=1` rides a snowboard, `RIDE_RUNS=a,b` limits it, `RIDE_MAX=22`
 * sets the speed (m/s) it brakes above, `RIDE_WEAVE=0.6` adds linked turns. `OUT=file` saves the table.
 * A survey, not a pass/fail test: `npm run tune -- rideFeel`.
 */
const hasData = existsSync('public/data/features.json')
const FRAME = 1 / 60

it.skipIf(!hasData)('ride feel survey', () => {
  const { grid, resort, surface, canopy } = loadApexWorld()
  const { sampleTerrain, onMogul } = buildMoguls(grid, resort.runs, surface)
  const env: SkiEnv = { sampleSurface: createSurfaceSampler(grid, surface, canopy, { onMogul }), ...(process.env.RIDE_BOARD ? { ski: SKI_MODELS.snowboard } : {}) }
  const limit = Number(process.env.RIDE_MAX ?? 22), weave = Number(process.env.RIDE_WEAVE ?? 0)
  const only = process.env.RIDE_RUNS?.split(',')
  const rows: string[] = []
  for (const run of resort.runs) {
    if (run.kind !== 'line' || !run.name || run.name === 'Unnamed run' || (only && !only.includes(run.name))) continue
    const line: Point2[] = []
    run.parts[0].forEach((p, i, part) => {
      if (!i) return line.push(p)
      const a = part[i - 1], n = Math.max(1, Math.ceil(Math.hypot(p[0] - a[0], p[1] - a[1]) / 5))
      for (let u = 1; u <= n; u++) line.push([a[0] + ((p[0] - a[0]) * u) / n, a[1] + ((p[1] - a[1]) * u) / n])
    })
    if (line.length < 8) continue
    const h0 = Math.atan2(-(line[3][0] - line[0][0]), line[3][1] - line[0][1])
    const s = createSkiState({ x: line[0][0], z: line[0][1], heading: h0 })
    s.y = sampleTerrain(s.x, s.z)!.height
    s.vx = -Math.sin(h0) * 9; s.vz = Math.cos(h0) * 9; s.speed = 9
    const cam = createFollowCamera()
    cam.step(s, sampleTerrain, FRAME, { style: 'steady', snap: true })
    let k = 0, t = 0, air = 0, airs = 0, crashes = 0, hard = 0, sum = 0, n = 0, done = false, wasCrashed = false
    let swing = 0, swingAt = '', lift = 0, liftAt = '', long = 0, longAt = '', yaw = NaN, dy = NaN, camY = NaN, seq = s.trick?.seq
    const at = () => `${Math.round(s.x)},${Math.round(s.z)}`
    for (; t < 240 && !done; t += FRAME) {
      let near = Infinity
      for (let i = k; i < Math.min(line.length, k + 30); i++) {
        const d = (line[i][0] - s.x) ** 2 + (line[i][1] - s.z) ** 2
        if (d < near) { near = d; k = i }
      }
      const j = Math.min(line.length - 1, k + 3 + Math.round(s.speed / 6))
      const want = Math.atan2(-(line[j][0] - s.x), line[j][1] - s.z) + weave * Math.sin(t * 2.4)
      const error = Math.atan2(Math.sin(want - s.heading), Math.cos(want - s.heading))
      const steer = s.grounded ? Math.max(-1, Math.min(1, error * 2.5)) : 0
      for (let q = 0; q < Math.round(FRAME / FIXED_DT); q++) stepSkier(s, { steer, brake: s.speed > limit ? 0.7 : 0, tuck: s.speed < 9, feel: 'arcade' }, sampleTerrain, FIXED_DT, env)
      if (s.trick && s.trick.seq !== seq) { seq = s.trick.seq; if (s.trick.efh > 1.3) hard++ }
      if (s.crashed > 0 && !wasCrashed) crashes++
      wasCrashed = s.crashed > 0
      if (!s.grounded) { air += FRAME; if (air > long) { long = air; longAt = at() } } else { if (air > 0.15) airs++; air = 0 }
      const f = cam.step(s, sampleTerrain, FRAME, { style: 'steady' })
      const now = Math.atan2(-(f.lookX - f.x), f.lookZ - f.z)
      if (t > 1 && s.crashed <= 0) {
        const turn = (Math.abs(Math.atan2(Math.sin(now - yaw), Math.cos(now - yaw))) * 180) / Math.PI / FRAME
        if (turn > swing) { swing = turn; swingAt = at() }
        const step = f.y - camY, jump = Math.abs(step - dy) / FRAME
        if (jump > lift) { lift = jump; liftAt = at() }
        dy = step
      } else dy = f.y - camY
      yaw = now; camY = f.y
      sum += s.speed; n++
      done = k >= line.length - 3
    }
    rows.push([run.name.padEnd(24), (run.difficulty ?? '').padEnd(12), `${t.toFixed(0).padStart(3)}s mean ${((sum / n) * 3.6).toFixed(0).padStart(3)} km/h`, `airs ${String(airs).padStart(2)} longest ${long.toFixed(2)}@${longAt}`.padEnd(34), `hard ${hard} crash ${crashes}`, `swing ${swing.toFixed(0)} deg/s@${swingAt}`.padEnd(28), `lift step ${lift.toFixed(2)} m/s@${liftAt}`, done ? '' : 'NOT DOWN'].join('  '))
  }
  const text = rows.join('\n')
  if (process.env.OUT) writeFileSync(process.env.OUT, text + '\n')
  else process.stdout.write(text + '\n')
}, 1200000)
