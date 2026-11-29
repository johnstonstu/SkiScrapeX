import { existsSync } from 'node:fs'
import { it } from 'vitest'
import { loadApexWorld } from '../tests/apexWorld'
import { buildMoguls } from '../src/world/moguls'
import { createSurfaceSampler } from '../src/world/snow'
import { FIXED_DT, createSkiState, fallLineHeading, stepSkier } from '../src/sim'
import { headingFor, pointAlong } from '../src/world/resort'
import { mainLine } from '../src/world/challenges'

/**
 * Mogul airs: bots down every mogul run at several speeds, rhythms and
 * crouch habits. Prints the airs per run (count, share of time off the snow,
 * worst peak height above the snow under the rider, worst airtime, takeoff
 * vertical speed) so a "huge pop" shows as an outlier. MOGUL_TRACE=1 lists the
 * ten biggest airs with where they took off.
 */
const RUNS = ["Kristi's Run", 'Gunbarrel', 'West Bank', 'K2', 'Make My Day', 'Old Mill', 'Sunbowl']
const BOTS = [
  { name: 'steady 12', cap: 12, period: 0.9, swing: 0.55, crouch: 'never' },
  { name: 'fast 17', cap: 17, period: 1.1, swing: 0.45, crouch: 'never' },
  { name: 'straight 22', cap: 22, period: 3, swing: 0.15, crouch: 'never' },
  { name: 'crouch 14', cap: 14, period: 0.9, swing: 0.5, crouch: 'hold' },
  { name: 'pumper 15', cap: 15, period: 0.8, swing: 0.5, crouch: 'pump' },
  { name: 'masher 18', cap: 18, period: 1.0, swing: 0.4, crouch: 'tap' },
] as const

it.skipIf(!existsSync('public/data/terrain.json'))('mogul airs', () => {
  const world = loadApexWorld()
  const moguls = buildMoguls(world.grid, world.resort.runs, world.surface)
  const sampleSurface = createSurfaceSampler(world.grid, world.surface, world.canopy, { onMogul: moguls.onMogul })
  const terrain = moguls.sampleTerrain
  const all: { run: string; bot: string; peak: number; time: number; vy: number; speed: number; x: number; z: number; jump: boolean; kind: string; away: number; bump: number }[] = []
  const lines: string[] = []
  for (const name of RUNS) {
    const run = world.resort.runs.find((r) => r.name === name && r.kind === 'line' && r.moguls)
    if (!run) { lines.push(`${name}: not found`); continue }
    const line = mainLine(run)
    for (const bot of BOTS) {
      const [x0, z0] = pointAlong(line, 25)
      const [x1, z1] = pointAlong(line, 35)
      const s = createSkiState({ x: x0, z: z0, heading: headingFor(x1 - x0, z1 - z0) })
      s.y = terrain(x0, z0)!.height
      let airs = 0, airSteps = 0, n = 0, crashes = 0, was = false
      let cur: (typeof all)[number] | null = null
      let jumpHeld = false
      for (let t = 0; t < 50; t += FIXED_DT) {
        const end = line[line.length - 1]
        if (Math.hypot(end[0] - s.x, end[1] - s.z) < 15) break
        let best = 0, bd = Infinity
        line.forEach(([x, z], i) => { const d = (x - s.x) ** 2 + (z - s.z) ** 2; if (d < bd) { bd = d; best = i } })
        const [ax, az] = line[Math.min(line.length - 1, best + 3)]
        const toLine = headingFor(ax - s.x, az - s.z)
        const fall = fallLineHeading(world.grid.sampleTerrain(s.x, s.z)!.normal) ?? toLine
        const centre = bd > 12 * 12 ? toLine : fall
        const want = centre + (Math.floor(t / bot.period) % 2 ? 1 : -1) * bot.swing
        const err = Math.atan2(Math.sin(want - s.heading), Math.cos(want - s.heading))
        const phase = (t % bot.period) / bot.period
        const jump = bot.crouch === 'hold' ? true : bot.crouch === 'pump' ? phase < 0.6 : bot.crouch === 'tap' ? phase < 0.25 : false
        const released = jumpHeld && !jump
        const wasGrounded = s.grounded
        jumpHeld = jump
        stepSkier(s, { steer: s.grounded ? Math.max(-1, Math.min(1, err * 2.5)) : 0, brake: s.grounded && s.speed > bot.cap ? 0.7 : 0, tuck: false, jump: jumpHeld }, terrain, FIXED_DT, { sampleSurface })
        n++
        const g = terrain(s.x, s.z)
        if (!s.grounded && !s.rail) {
          airSteps++
          if (!cur) {
            airs++
            const nb = world.grid.sampleTerrain(s.x, s.z)!.normal
            const away = s.vx * nb.x + s.vy * nb.y + s.vz * nb.z
            cur = { run: name, bot: bot.name, peak: 0, time: 0, vy: s.vy, speed: Math.hypot(s.vx, s.vz), x: s.x, z: s.z, jump, kind: !wasGrounded ? 'rail?' : released ? 'pop' : 'crest', away, bump: g?.mogulHeight ?? 0 }
          }
          cur.time += FIXED_DT
          if (g) cur.peak = Math.max(cur.peak, s.y - g.height)
        } else if (cur) {
          all.push(cur)
          cur = null
        }
        const c = s.crashed > 0
        if (c && !was) crashes++
        was = c
      }
      const mine = all.filter((a) => a.run === name && a.bot === bot.name)
      const peak = Math.max(0, ...mine.map((a) => a.peak))
      const longest = Math.max(0, ...mine.map((a) => a.time))
      const vy = Math.max(0, ...mine.map((a) => a.vy))
      lines.push(`${name.padEnd(13)} ${bot.name.padEnd(12)} airs ${String(airs).padStart(3)} off ${(airSteps / Math.max(1, n) * 100).toFixed(0).padStart(2)}% peak ${peak.toFixed(2)} m longest ${longest.toFixed(2)} s takeoff vy ${vy.toFixed(1)} m/s crashes ${crashes} (${(n * FIXED_DT).toFixed(0)} s)`)
    }
  }
  const big = [...all].sort((a, b) => b.peak - a.peak).slice(0, 12)
  lines.push('biggest airs:')
  for (const a of big) lines.push(`  ${a.run} / ${a.bot}: peak ${a.peak.toFixed(2)} m, ${a.time.toFixed(2)} s, takeoff vy ${a.vy.toFixed(1)}, ${(a.speed * 3.6).toFixed(0)} km/h, ${a.kind}, off base ${a.away.toFixed(2)} m/s, bump ${a.bump.toFixed(2)}, at ${a.x.toFixed(0)},${a.z.toFixed(0)}`)
  for (const kind of ['pop', 'crest']) {
    const k = all.filter((a) => a.kind === kind).map((a) => a.peak).sort((a, b) => a - b)
    const aw = all.filter((a) => a.kind === kind).map((a) => a.away).sort((a, b) => a - b)
    lines.push(`${kind}: ${k.length} airs, peak median ${(k[k.length >> 1] ?? 0).toFixed(2)} max ${(k[k.length - 1] ?? 0).toFixed(2)} m; off-base speed median ${(aw[aw.length >> 1] ?? 0).toFixed(2)} max ${(aw[aw.length - 1] ?? 0).toFixed(2)} m/s`)
  }
  const peaks = all.map((a) => a.peak).sort((a, b) => a - b)
  const q = (p: number) => peaks[Math.floor(p * (peaks.length - 1))] ?? 0
  lines.push(`all airs ${all.length}: peak median ${q(0.5).toFixed(2)} p90 ${q(0.9).toFixed(2)} p99 ${q(0.99).toFixed(2)} max ${q(1).toFixed(2)} m; over 1.5 m: ${peaks.filter((p) => p > 1.5).length}`)
  process.stdout.write(lines.join('\n') + '\n')
}, 600_000)
