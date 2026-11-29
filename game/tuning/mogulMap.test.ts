import { existsSync, writeFileSync } from 'node:fs'
import { it } from 'vitest'
import { loadApexWorld } from '../tests/apexWorld'
import { buildMoguls } from '../src/world/moguls'
import { pointAlong, headingFor } from '../src/world/resort'
import { mainLine } from '../src/world/challenges'

/** MOGUL_MAP=dir: top-down shaded maps (PGM) of 60 m of each mogul run, fall line pointing down the image, 10 px/m. */
it.skipIf(!existsSync('public/data/terrain.json') || !process.env.MOGUL_MAP)('mogul maps', () => {
  const world = loadApexWorld()
  const moguls = buildMoguls(world.grid, world.resort.runs, world.surface)
  for (const name of ["Kristi's Run", 'Gunbarrel', 'West Bank', 'K2', 'Old Mill', 'Sunbowl', 'Make My Day']) {
    const run = world.resort.runs.find((r) => r.name === name && r.kind === 'line' && r.moguls)
    if (!run) continue
    const line = mainLine(run)
    const [cx, cz] = pointAlong(line, 80)
    const [nx, nz] = pointAlong(line, 90)
    const h = headingFor(nx - cx, nz - cz)
    const fx = -Math.sin(h), fz = Math.cos(h) // down the run
    const rx = fz, rz = -fx
    const W = 500, H = 600, ppm = 10
    const px = Buffer.alloc(W * H)
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const a = (j - 100) / ppm, b = (i - W / 2) / ppm
      const x = cx + fx * a + rx * b, z = cz + fz * a + rz * b
      const s = moguls.sampleTerrain(x, z)
      const m = s?.mogulHeight ?? 0
      px[j * W + i] = s ? Math.max(0, Math.min(255, 30 + m * 240)) : 0
    }
    writeFileSync(`${process.env.MOGUL_MAP}/${name.replace(/\W/g, '')}.pgm`, Buffer.concat([Buffer.from(`P5 ${W} ${H} 255\n`), px]))
  }
})
