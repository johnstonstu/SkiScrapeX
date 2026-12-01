import { writeFileSync } from 'node:fs'
import { it } from 'vitest'
import { loadApexWorld } from './apexWorld'
import { runHalfWidth } from '../src/world/resort'

/**
 * Writes the game's run and lift lines (after corrections and overlays) for
 * tools/likeness/track_check.py. Skipped unless SKISCRAPEX_WORLD_OUT names the
 * output file, so the normal suite never writes anything:
 *
 *   SKISCRAPEX_WORLD_OUT=~/SkiScrapeX-runs/_tracks/world.json npx vitest run tests/dumpWorldForLikeness.test.ts
 */
const out = process.env.SKISCRAPEX_WORLD_OUT
it.skipIf(!out)('dumps run and lift lines for the GPS lap check', () => {
  const { resort } = loadApexWorld()
  writeFileSync(
    out!,
    JSON.stringify({
      runs: resort.runs.map((r) => ({ id: r.id, name: r.name, difficulty: r.difficulty, kind: r.kind, halfWidth: r.kind === 'line' ? runHalfWidth(r) : 0, groomed: r.groomed, moguls: !!r.moguls, glade: !!r.glade, parts: r.parts })),
      lifts: resort.lifts.map((l) => ({ name: l.name, line: l.line })),
    }),
  )
})
