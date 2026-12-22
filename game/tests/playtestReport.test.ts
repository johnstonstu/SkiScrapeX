import { describe, expect, it } from 'vitest'
// @ts-expect-error plain ESM helper without types
import { classifyConsole, compareScenario, diffSmoke, markdown, summarize, verdict } from '../scripts/playtest/report.mjs'

// One row per frame: t, x, y, z, grounded, speed, mode, crashed, drawCalls, challenge.
const row = (t: number, x: number, speed: number, extra: Partial<{ grounded: number; crashed: number; draw: number; mode: string }> = {}) =>
  [t, x, 0, 0, extra.grounded ?? 1, speed, extra.mode ?? 'carving', extra.crashed ?? 0, extra.draw ?? 200, 'free']

describe('playtest summarize', () => {
  it('measures distance, speed, air, crashes and stuck windows after the bot starts', () => {
    const fps = 10
    const rows = []
    for (let i = 0; i < 10; i++) rows.push(row(i / fps, 0, 0)) // before the bot: ignored
    for (let i = 10; i < 30; i++) rows.push(row(i / fps, (i - 10) * 1, 10, { grounded: i >= 20 && i < 25 ? 0 : 1, draw: 200 + i }))
    for (let i = 30; i < 35; i++) rows.push(row(i / fps, 19, 0.5, { crashed: 1, mode: 'crashed' }))
    for (let i = 35; i < 60; i++) rows.push(row(i / fps, 19, 0.2, { mode: 'still' }))
    const m = summarize(rows, { fps, from: 1 })
    expect(m.distance_m).toBe(19)
    expect(m.top_speed_kmh).toBe(36)
    expect(m.airtime_s).toBe(0.5)
    expect(m.longest_air_s).toBe(0.5)
    expect(m.crashes).toBe(1)
    expect(m.stuck_windows).toBe(1)
    expect(m.stuck_at[0].t).toBeCloseTo(3.5, 1)
    expect(m.max_draw_calls).toBe(229)
    expect(m.end_mode).toBe('still')
    // Frames from before the feel signals were recorded give no feel metrics.
    expect(m.washouts).toBeUndefined()
  })

  it('counts washouts, skid, glide, boosts and tricks when the frames carry them', () => {
    const fps = 10
    const rows = []
    for (let i = 0; i < 40; i++) {
      // washout from 1.0 to 1.2 s and again from 2.0 s; skid 0.2 riding; glide for 1 s; boost for 0.5 s
      const washout = (i >= 10 && i < 12) || (i >= 20 && i < 23) ? 1 : 0
      rows.push([...row(i / fps, i, 8), washout, 0.2, i >= 25 && i < 35 ? 0.6 : 0, i >= 30 && i < 35 ? 1 : 0, 0, 0])
    }
    const tricks = [{ t: 0.5, name: 'Hop', grade: 'clean', points: 50 }, { t: 2.5, name: 'Straight air', grade: 'sketchy', points: 80 }, { t: 3, name: 'Rail', grade: 'clean', points: 120 }]
    const m = summarize(rows, { fps, from: 1, tricks })
    expect(m.washouts).toBe(2)
    expect(m.avg_skid).toBe(0.2)
    expect(m.glide_s).toBe(1)
    expect(m.boost_s).toBe(0.5)
    expect(m.tricks).toBe(2)
    expect(m.landings).toBe('1 sketchy, 1 clean')
    expect(m.trick_points).toBe(200)
  })
})

describe('playtest console', () => {
  it('reports request errors on the first run even without a baseline comparison', () => {
    const log = classifyConsole([{ type: 'requestfailed', text: 'net::ERR_ABORTED /data/hillshade.png' }])
    expect(verdict([{ console: log }], null, false)).toMatch(/^BROKEN/)
  })
  it('keeps capture noise out of the counts, groups repeats and counts a failed texture upload as an error', () => {
    const c = classifyConsole([
      { type: 'warning', text: '[.WebGL-0x1a2b]GL Driver Message (OpenGL, Performance, GL_CLOSE_PATH_NV, High): GPU stall due to ReadPixels' },
      { type: 'warning', text: 'Screen wake lock request failed NotAllowedError' },
      { type: 'warning', text: '[.WebGL-0x1a2b] GL_INVALID_ENUM: glTexParameteri: Invalid enum.' },
      { type: 'warning', text: '[.WebGL-0x9f9f] GL_INVALID_ENUM: glTexParameteri: Invalid enum.' },
      { type: 'pageerror', text: 'TypeError: x is undefined' },
      // A texture upload that failed: an outfit map that never reached the GPU.
      { type: 'warning', text: '[.WebGL-0x1a2b] GL_INVALID_OPERATION: glTexStorage2D: Texture is immutable.' },
      { type: 'warning', text: '[.WebGL-0x1a2b] GL_INVALID_VALUE: glTexSubImage2DRobustANGLE: Offset overflows texture dimensions.' },
    ])
    expect(c.noise).toBe(2)
    expect(c.glWarnings).toBe(2)
    expect(c.errors).toBe(3)
    expect(c.messages).toHaveLength(4)
  })
})

describe('playtest compare', () => {
  const quiet = { errors: 0, glWarnings: 0, warnings: 0, noise: 0, messages: [] }
  const metrics = { distance_m: 120, avg_speed_kmh: 37, top_speed_kmh: 42, airtime_s: 0.3, crashes: 0, stuck_windows: 0, max_draw_calls: 228 }

  it('stays quiet inside bot noise', () => {
    const flags = compareScenario({ metrics, console: quiet }, { metrics: { ...metrics, distance_m: 117, top_speed_kmh: 45.6 }, console: quiet })
    expect(flags).toEqual([])
  })

  it('flags errors, new crashes, lost distance and extra draw calls, worst first', () => {
    const flags = compareScenario(
      { metrics, console: quiet },
      { metrics: { ...metrics, distance_m: 90, crashes: 2, max_draw_calls: 250 }, console: { ...quiet, errors: 1, messages: [{ kind: 'error', message: 'pageerror: boom', count: 1 }] } },
    )
    expect(flags[0].level).toBe('broken')
    expect(flags.map((f: { level: string }) => f.level)).toEqual(['broken', 'broken', 'regressed', 'regressed', 'regressed'])
    expect(verdict([{ flags }], { ok: true })).toMatch(/^BROKEN/)
  })

  it('treats random WebGL warnings as information only', () => {
    const flags = compareScenario({ metrics, console: quiet }, { metrics, console: { ...quiet, glWarnings: 16, messages: [{ kind: 'gl-warning', message: 'GL_INVALID_VALUE', count: 16 }] } })
    expect(flags.every((f: { level: string }) => f.level === 'info')).toBe(true)
    expect(verdict([{ flags }], { ok: true })).toMatch(/^OK/)
  })

  it('lists smoke-pass differences and writes a report', () => {
    expect(diffSmoke({ title: { x: 1, mode: 'still' }, errors1: [] }, { title: { x: 2, mode: 'still' }, errors1: ['e'] })).toEqual([])
    expect(diffSmoke({ park: { x: 1, mode: 'still' } }, { park: { x: 1, mode: 'crashed' } })).toEqual(['park: {"mode":"still"} -> {"mode":"crashed"}'])
    const md = markdown({
      verdict: 'OK: no errors and no regressions against the baseline',
      meta: { label: 'test', baseline: { label: 'live' }, date: 'now', renderer: 'SwiftShader', width: 640, height: 360, quality: 'low', fps: 15, matchedStart: true, tail: 4 },
      scenarios: [{ name: 'kristis', about: 'moguls', metrics: { ...metrics, stuck_at: [], end_mode: 'carving' }, baseline: { metrics }, console: quiet, flags: [], files: { sheet: 'kristis/sheet.jpg' } }],
      smoke: { ok: true },
    })
    expect(md).toContain('# Playtest report: test vs live')
    expect(md).toContain('kristis/sheet.jpg')
    expect(md).toContain('after shader preparation')
    expect(md).toContain('4 extra seconds')
  })
})
