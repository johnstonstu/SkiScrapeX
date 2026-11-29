import { existsSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AREAS, CURRENT_ASKS, focusFor, questionsFor } from '../src/app/feedbackFocus'
import { newReport, readOutbox, reportText, reviewLink, sendReport, TEXT_MAX, type FeedbackContext } from '../src/app/feedback'

const context: FeedbackContext = {
  build: '0.9.71',
  url: 'https://johnstonstu.github.io/SkiScrapeX/?park=claim',
  place: 'Gunbarrel',
  title: 'Gunbarrel · from Quickdraw',
  area: 'steeps',
  mode: 'free ski',
  ride: 'skis',
  input: 'keys',
  device: { mobile: false, touch: false, screen: '1920x1080@1', ua: 'test' },
  quality: 'high',
  at_xz: [1234.4, 2345.6, 90.2],
  session: 300,
}

function storage() {
  const data = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) })
}

describe('feedback focus', () => {
  it('maps named places to their area, case-insensitively', () => {
    expect(focusFor({ name: 'Gunbarrel' }).id).toBe('steeps')
    expect(focusFor({ name: "grandfather's trail" }).id).toBe('cruisers')
    expect(focusFor({ name: 'Claim Jumper' }).id).toBe('freestyle')
    expect(focusFor({ name: 'Golden Eagle' }).id).toBe('bowl')
  })

  it('falls back by lift, park and grade', () => {
    expect(focusFor({ name: 'Somewhere new', onLift: true }).id).toBe('lifts')
    expect(focusFor({ name: '', inPark: true }).id).toBe('freestyle')
    expect(focusFor({ name: 'Okanagan Run', inPark: true }).id).toBe('freestyle')
    expect(focusFor({ name: 'Unknown black', difficulty: 'advanced' }).id).toBe('steeps')
    expect(focusFor({ name: 'Unknown blue', difficulty: 'intermediate' }).id).toBe('cruisers')
  })

  it('gives every question a unique id and a first "all good" answer', () => {
    for (const area of AREAS) {
      const questions = questionsFor({ name: area.places[0] })
      const ids = questions.map((q) => q.id)
      expect(new Set(ids).size).toBe(ids.length)
      for (const q of questions) expect(q.options.length).toBeGreaterThanOrEqual(2)
    }
    expect(questionsFor({ name: 'T-Bar', onLift: true }).some((q) => q.id === 'shape')).toBe(false)
    expect(CURRENT_ASKS.length).toBeGreaterThan(0)
  })

  it('names no place twice', () => {
    const names = AREAS.flatMap((area) => area.places.map((p) => p.toLowerCase()))
    expect(names.length).toBe(new Set(names).size)
  })

  it.skipIf(!existsSync('public/data/features.json'))('names only places that exist on the mountain', async () => {
    const { loadApexWorld } = await import('./apexWorld')
    const { resort } = loadApexWorld()
    const known = new Set([...resort.runs.map((r) => r.name), ...resort.lifts.map((l) => l.name), ...resort.parks.map((p) => p.name ?? '')].map((n) => n.toLowerCase()))
    // Park sites and layouts the game adds on top of OSM, and the demo park.
    const added = new Set(['okanagan', 'nuggets', 'demo park'])
    const missing = AREAS.flatMap((area) => area.places).filter((p) => !known.has(p.toLowerCase()) && !added.has(p.toLowerCase()))
    expect(missing).toEqual([])
  })
})

describe('feedback reports', () => {
  beforeEach(storage)

  it('caps the note and name and keeps the context', () => {
    const report = newReport(context, { shape: 'Too flat' }, 'x'.repeat(TEXT_MAX + 50), ' Sam ', null, new Date('2026-11-29T18:00:00Z'))
    expect(report.text.length).toBe(TEXT_MAX)
    expect(report.name).toBe('Sam')
    expect(report.place).toBe('Gunbarrel')
    expect(report.at).toBe('2026-11-29T18:00:00.000Z')
  })

  it('writes a review link and a readable text copy', () => {
    const report = newReport(context, { shape: 'Too flat', 'steeps.moguls': 'Fun' }, 'Bumps disappear halfway down', 'Sam', null)
    expect(reviewLink(report)).toBe('https://johnstonstu.github.io/SkiScrapeX/?at=1234,2346,90')
    const text = reportText(report)
    expect(text).toContain('Where: Gunbarrel (steeps)')
    expect(text).toContain('shape: Too flat')
    expect(text).toContain('Bumps disappear halfway down')
    expect(text).toContain('From: Sam')
  })

  it('keeps an unsent report in the outbox without its screenshot, then sends it with the next one', async () => {
    const first = newReport(context, {}, 'one', '', 'data:image/jpeg;base64,AAAA')
    expect(await sendReport('', first)).toBe(false)
    expect(readOutbox().map((r) => r.id)).toEqual([first.id])
    expect(readOutbox()[0].screenshot).toBeNull()

    const posted: string[] = []
    const fetcher = async (_url: string, init: RequestInit) => {
      posted.push(JSON.parse(String(init.body)).id)
      expect(init.mode).toBe('no-cors')
      expect((init.headers as Record<string, string>)['Content-Type']).toContain('text/plain')
    }
    const second = newReport(context, {}, 'two', '', null)
    expect(await sendReport('https://example.test/exec', second, fetcher)).toBe(true)
    expect(posted).toEqual([second.id, first.id])
    expect(readOutbox()).toEqual([])
  })

  it('treats a network failure as unsent', async () => {
    const report = newReport(context, {}, 'offline', '', null)
    const fetcher = async () => {
      throw new TypeError('Failed to fetch')
    }
    expect(await sendReport('https://example.test/exec', report, fetcher)).toBe(false)
    expect(readOutbox()).toHaveLength(1)
  })
})
