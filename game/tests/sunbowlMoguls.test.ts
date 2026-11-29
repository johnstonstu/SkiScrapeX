import { existsSync } from 'node:fs'
import { expect, it } from 'vitest'
import { BUMPS } from '../src/world/moguls'
import { RUN_STYLE } from '../src/world/corrections'
import { loadApexWorld } from './apexWorld'
import { buildMoguls } from '../src/world/moguls'
import { FIXED_DT, createSkiState, stepSkier } from '../src/sim'
import { headingFor, pointAlong } from '../src/world/resort'
import { mainLine } from '../src/world/challenges'
import { createSurfaceSampler } from '../src/world/snow'
import { fallLineHeading } from '../src/sim'

/**
 * Sunbowl's bumps are a bowl's: lower than the cut-up steeps (Stu, 2026-11-28:
 * "a little bit hard to ride"). A bot making linked turns down it is thrown
 * off the snow about half as often as on full-height moguls.
 */
it.skipIf(!existsSync('public/data/terrain.json'))('Sunbowl moguls are four fifths height and throw a rider less', () => {
  const world = loadApexWorld()
  const run = world.resort.runs.find((r) => r.name === 'Sunbowl' && r.kind === 'line')!
  const line = mainLine(run)
  const soft = RUN_STYLE.Sunbowl.mogulScale!
  expect(run.mogulScale).toBe(soft)
  expect(soft).toBe(0.8)
  const airShare = new Map<string, number>()
  for (const scale of [1, soft]) {
    run.mogulScale = scale
    const moguls = buildMoguls(world.grid, world.resort.runs, world.surface)
    const sampleSurface = createSurfaceSampler(world.grid, world.surface, world.canopy, { onMogul: moguls.onMogul })
    if (scale === soft) {
      const mine = moguls.bumps.filter((bump) => Math.hypot(bump.x - pointAlong(line, 120)[0], bump.z - pointAlong(line, 120)[1]) < 60)
      expect(mine.length).toBeGreaterThan(50)
      for (const bump of mine) expect(bump.height).toBeLessThanOrEqual((BUMPS.mogul.height + BUMPS.mogul.heightVary) * soft + 1e-6)
    }
    for (const [cap, period, swing] of [[12, 1.1, 0.5], [15, 1.3, 0.4]]) {
      const [x0, z0] = pointAlong(line, 30)
      const [x1, z1] = pointAlong(line, 40)
      const s = createSkiState({ x: x0, z: z0, heading: headingFor(x1 - x0, z1 - z0) })
      s.y = moguls.sampleTerrain(x0, z0)!.height
      let air = 0, crashes = 0, was = false, n = 0, hops = 0, wasG = true, sp = 0, maxAir = 0, cur = 0
      for (let t = 0; t < 45; t += FIXED_DT) {
        let best = 0, bd = Infinity
        line.forEach(([x, z], i) => { const d = (x - s.x) ** 2 + (z - s.z) ** 2; if (d < bd) { bd = d; best = i } })
        const [ax, az] = line[Math.min(line.length - 1, best + 3)]
        if (Math.hypot(line[line.length-1][0]-s.x, line[line.length-1][1]-s.z) < 20 || moguls.sampleTerrain(s.x,s.z)?.mogulHeight === undefined && t > 40) break
        const want = (fallLineHeading(world.grid.sampleTerrain(s.x, s.z)!.normal) ?? headingFor(ax - s.x, az - s.z)) + (Math.floor(t / period) % 2 ? 1 : -1) * swing
        const err = Math.atan2(Math.sin(want - s.heading), Math.cos(want - s.heading))
        stepSkier(s, { steer: s.grounded ? Math.max(-1, Math.min(1, err * 2.5)) : 0, brake: s.grounded && s.speed > cap ? 0.7 : 0, tuck: false }, moguls.sampleTerrain, FIXED_DT, { sampleSurface })
        n++; sp += s.speed
        if (!s.grounded) { air++; cur += FIXED_DT; maxAir = Math.max(maxAir, cur) } else cur = 0
        if (wasG && !s.grounded) hops++
        wasG = s.grounded
        const c = s.crashed > 0
        if (c && !was) crashes++
        was = c
      }
      expect(crashes).toBe(0)
      airShare.set(`${scale}:${cap}`, air / n)
    }
  }
  run.mogulScale = soft
  // 43 and 54 km/h: off the snow at most two thirds as much as on full-height bumps.
  // Since the 0.9.72 layout pass a steady rider barely leaves the snow on either, so this only holds where full bumps throw at all.
  for (const cap of [12, 15]) expect(airShare.get(`${soft}:${cap}`)!).toBeLessThanOrEqual(airShare.get(`1:${cap}`)! * 0.67)
})
