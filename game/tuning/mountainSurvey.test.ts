import { existsSync } from 'node:fs'
import { it } from 'vitest'
import { loadApexWorld } from '../tests/apexWorld'
import { buildMoguls } from '../src/world/moguls'
import { createSurfaceSampler } from '../src/world/snow'
import type { Point2 } from '../src/world/resort'
import { FIXED_DT, createSkiState, stepSkier, type SkiEnv } from '../src/sim'
import { SKI_MODELS } from '../src/ui/riderPanel'

/**
 * Ride every named line run with a steering bot (no poling, rolling in at
 * 8 m/s) and print how each went: where it stops, crashes, leaves the snow or
 * crawls. A survey for finding the weakest stretches, not a pass/fail test.
 * SURVEY_BOARD=1 rides a snowboard; SURVEY_RUNS=a,b limits it to some runs.
 */
const DATA = 'public/data/'
const hasData = existsSync(`${DATA}features.json`)

it.skipIf(!hasData)('mountain survey', () => {
  const world = loadApexWorld()
  const { grid, resort, surface, canopy } = world
  const { sampleTerrain, onMogul } = buildMoguls(grid, resort.runs, surface)
  const board = Boolean(process.env.SURVEY_BOARD)
  const env: SkiEnv = { sampleSurface: createSurfaceSampler(grid, surface, canopy, { onMogul }), ...(board ? { ski: SKI_MODELS.snowboard } : {}) }
  const dense = (line: Point2[]) =>
    line.flatMap((p, i) => {
      if (i === 0) return [p]
      const [a, b] = [line[i - 1], p]
      const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 5))
      return Array.from({ length: n }, (_, u) => [a[0] + ((b[0] - a[0]) * (u + 1)) / n, a[1] + ((b[1] - a[1]) * (u + 1)) / n] as Point2)
    })
  const rows: string[] = []
  const only = process.env.SURVEY_RUNS?.split(',')
  for (const run of resort.runs) {
    if (run.kind !== 'line' || !run.name || run.name === 'Unnamed run') continue
    if (only && !only.includes(run.name)) continue
    const line = dense(run.parts[0])
    if (line.length < 4) continue
    const end = line[line.length - 1]
    const h0 = Math.atan2(-(line[3][0] - line[0][0]), line[3][1] - line[0][1])
    const s = createSkiState({ x: line[0][0], z: line[0][1], heading: h0 })
    s.y = sampleTerrain(line[0][0], line[0][1])!.height
    s.vx = -Math.sin(h0) * 8
    s.vz = Math.cos(h0) * 8
    s.speed = 8
    let k = 0
    let reached = false
    let stalled = 0
    let stallAt: number[] | null = null
    const crashes: string[] = []
    let wasCrashed = false
    let air = 0
    let longestAir = 0
    let airAt: number[] = []
    let top = 0
    let t = 0
    let slow = 0
    let slowAt: number[] | null = null
    for (; t < 400 && !reached; t += FIXED_DT) {
      let near = Infinity
      for (let i = k; i < Math.min(line.length, k + 30); i++) {
        const d = (line[i][0] - s.x) ** 2 + (line[i][1] - s.z) ** 2
        if (d < near) ((near = d), (k = i))
      }
      let j = k
      for (let ahead = 0; j < line.length - 1 && ahead < 20; j++) ahead += Math.hypot(line[j + 1][0] - line[j][0], line[j + 1][1] - line[j][1])
      const want = Math.atan2(-(line[j][0] - s.x), line[j][1] - s.z)
      const error = Math.atan2(Math.sin(want - s.heading), Math.cos(want - s.heading))
      const steer = s.grounded ? Math.max(-1, Math.min(1, error * 2.5)) : 0
      stepSkier(s, { steer, brake: s.speed > 16 ? 0.8 : 0, tuck: s.speed < 10 }, sampleTerrain, FIXED_DT, env)
      if (s.speed < 1 && t > 2) {
        stalled += FIXED_DT
        stallAt ??= [Math.round(s.x), Math.round(s.z)]
      }
      if (s.speed < 4 && t > 3 && s.crashed <= 0) {
        slow += FIXED_DT
        slowAt ??= [Math.round(s.x), Math.round(s.z)]
      }
      if (s.crashed > 0 && !wasCrashed) crashes.push(`${Math.round(s.x)},${Math.round(s.z)}@${(s.speed * 3.6).toFixed(0)}`)
      wasCrashed = s.crashed > 0
      if (!s.grounded) {
        air += FIXED_DT
        if (air > longestAir) ((longestAir = air), (airAt = [Math.round(s.x), Math.round(s.z)]))
      } else air = 0
      top = Math.max(top, s.speed)
      reached = k >= line.length - 3 && Math.hypot(end[0] - s.x, end[1] - s.z) < 20
    }
    const flags = [
      !reached ? `STOP@${Math.round(s.x)},${Math.round(s.z)}` : '',
      stalled > 1 ? `stall ${stalled.toFixed(1)}s@${stallAt}` : '',
      slow > 4 ? `slow ${slow.toFixed(0)}s from ${slowAt}` : '',
      crashes.length ? `crash ${crashes.join(' ')}` : '',
      longestAir > 0.6 ? `air ${longestAir.toFixed(2)}s@${airAt}` : '',
    ].filter(Boolean)
    rows.push(`${flags.length ? '!!' : 'ok'} ${run.name.padEnd(24)} ${(run.difficulty ?? "").padEnd(12)} ${(t).toFixed(0).padStart(3)}s top ${(top * 3.6).toFixed(0).padStart(3)} km/h  ${flags.join(' | ')}`)
  }
  console.log(rows.join('\n'))
}, 1200000)
