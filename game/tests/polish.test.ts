import { describe, expect, it, vi } from 'vitest'
import { createParkHud, parkSpeedCue, railCue } from '../src/app/parkHud'
import { applyCorrections } from '../src/world/corrections'
import { emptyProgress, renameRuns } from '../src/app/progress'
import { DEFAULT_SETTINGS, QUALITY, shadowsOn } from '../src/app/settings'
import { createTrickFeed } from '../src/app/tricks'
import type { SkiState, TrickEvent } from '../src/sim'
import { KICKERS, approachAim, featureAhead, type PlacedFeature } from '../src/world/park'
import type { Resort } from '../src/world/resort'

describe('official run spellings', () => {
  it('renames OSM spellings and still applies difficulty fixes', () => {
    const run = (name: string, difficulty = 'easy') => ({ id: name, name, difficulty, groomed: true, kind: 'line', parts: [] })
    const resort = { runs: [run('Dude ney Trail'), run('Grommit', 'expert'), run('97', 'advanced'), run('Upper Wishbone')], peaks: [] } as unknown as Resort
    applyCorrections(resort)
    expect(resort.runs.map((r) => r.name)).toEqual(['Dude-Ney Trail', 'Gromit', 'Highway 97', 'Wishbone'])
    expect(resort.runs[3].difficulty).toBe('intermediate')
  })

  it('carries saved medals, bests and coverage across a rename', () => {
    const progress = emptyProgress()
    progress.medals = { 'time:Grommit': 'gold', 'slalom:Little Joe': 'silver' }
    progress.bests = { 'time:Grommit': 41.5 }
    progress.covered = { 'Dude ney Trail': 900 }
    renameRuns(progress)
    expect(progress.medals).toEqual({ 'time:Gromit': 'gold', 'slalom:Little Joe': 'silver' })
    expect(progress.bests).toEqual({ 'time:Gromit': 41.5 })
    expect(progress.covered).toEqual({ 'Dude-Ney Trail': 900 })
  })
})

describe('shadows', () => {
  it('auto is off on Low and on elsewhere; on and off override', () => {
    const auto = { ...DEFAULT_SETTINGS }
    expect(shadowsOn(auto, QUALITY.low)).toBe(false)
    expect(shadowsOn(auto, QUALITY.medium)).toBe(true)
    expect(shadowsOn(auto, QUALITY.high)).toBe(true)
    expect(shadowsOn({ ...auto, shadows: 'on' }, QUALITY.low)).toBe(true)
    expect(shadowsOn({ ...auto, shadows: 'off' }, QUALITY.high)).toBe(false)
  })
})

describe('terrain park feedback', () => {
  it('keeps the distance cue through the ramp until the rider passes the lip', () => {
    const jump: PlacedFeature = { spec: KICKERS.S, x: 0, z: 100, dirX: 0, dirZ: 1, footprint: 30, halfWidth: 2.5 }
    const approach = featureAhead([jump], 0, 99, 0, 1)!
    const onRamp = featureAhead([jump], 0, 101, 0, 1)!
    expect(onRamp.feature).toBe(jump)
    expect(onRamp.distance).toBeCloseTo(approach.distance - 2)
    expect(featureAhead([jump], 0, 128, 0, 1)).toBeNull()
    expect(featureAhead([jump], 12, 101, 0, 1)).toBeNull()
    const aim = approachAim([jump], [], 0, 99, 0, 1, 40)
    expect(aim?.kind).toBe('jump')
    expect(aim!.distance).toBeGreaterThan(0)
    const rail: PlacedFeature = {
      spec: { kind: 'rail', label: 'Flat rail', height: 0.8, length: 7, width: 0.08 },
      x: 0,
      z: 120,
      dirX: 0,
      dirZ: 1,
      footprint: 7,
      halfWidth: 3,
    }
    expect(approachAim([rail], [], 0, 100, 0, 1, 40)?.kind).toBe('rail')
  })

  it('shows both speed limits as on pace and asks riders to steer against the lean', () => {
    expect([19, 20, 30, 31].map((speed) => parkSpeedCue(speed, 20, 30))).toEqual(['Build speed', 'On pace', 'On pace', 'Scrub speed'])
    expect(railCue(0)).toEqual({ position: 50, label: 'Centred', tone: 'ready' })
    expect(railCue(-2)).toEqual({ position: 0, label: 'Steer right', tone: 'danger' })
    expect(railCue(0.6)).toEqual({ position: 80, label: 'Steer left', tone: 'caution' })
  })

  it('prioritizes the nearer box for the last two seconds and keeps the map reduced through the air', () => {
    const nodes = new Map<string, { textContent: string; style: { setProperty: () => void } }>()
    const panel = {
      hidden: true,
      dataset: {} as Record<string, string>,
      classList: { toggle() {} },
      querySelector(selector: string) {
        const node = { textContent: '', style: { setProperty() {} } }
        nodes.set(selector, node)
        return node
      },
    }
    const hud = createParkHud(panel as unknown as HTMLElement)
    const box: PlacedFeature = { spec: { kind: 'box', label: 'Flat box' }, x: 0, z: 36, dirX: 0, dirZ: 1, footprint: 7, halfWidth: 3 }
    const jump: PlacedFeature = { ...box, spec: KICKERS.M, z: 45, window: [16, 22] }
    const cue = { feature: jump, distance: 50, predicted: 20, target: 19 }
    const skier = { x: 0, z: 0, vx: 0, vz: 12, grounded: true, crashed: 0, rail: null, surface: { kind: 'park' } } as unknown as SkiState

    expect(hud.update(skier, [box, jump], true, [], cue, 0)).toEqual({ line: true, priority: false })
    expect(hud.update({ ...skier, vz: 21 }, [box, jump], true, [], cue, 100)).toEqual({ line: true, priority: true })
    expect(panel.dataset.kind).toBe('rail')
    expect(nodes.get('.park-cue-title')?.textContent).toBe('Flat box')
    expect(hud.update({ ...skier, grounded: false }, [box, jump], true, [], null, 500)).toEqual({ line: true, priority: true })
    expect(panel.hidden).toBe(true)
    expect(hud.update(skier, [], true, [], null, 1500)).toEqual({ line: true, priority: false })
    expect(hud.update(skier, [], true, [], null, 3200)).toEqual({ line: false, priority: false })

    const table = { ...jump, lip: { x: 0, y: 0, z: 54 } }
    const atLip = { ...skier, z: 52 }
    hud.update(atLip, [table], true, [], { ...cue, feature: table, distance: 2 }, 3500)
    expect(panel.dataset.phase).toBe('lip')
    expect(nodes.get('.park-cue-context')?.textContent).toBe('At the lip')
    expect(nodes.get('.park-cue-range')?.textContent).toBe('Lip ~72 · 58–79 km/h')

    const flight = { ...atLip, grounded: false, air: {} } as SkiState
    hud.update(flight, [table], true, [], null, 3650)
    expect(panel.dataset.phase).toBe('takeoff')
    expect(nodes.get('.park-cue-status')?.textContent).toBe('')
    expect(panel.hidden).toBe(false)
    expect(hud.update(flight, [table], true, [], null, 3890)).toEqual({ line: true, priority: true })
    expect(panel.hidden).toBe(true)
  })

  it('counts each event once and accepts the same sequence number after a restart', () => {
    vi.stubGlobal('window', { setTimeout: vi.fn(), clearTimeout: vi.fn() })
    vi.stubGlobal('navigator', {})
    try {
      const popup = { className: '', innerHTML: '' } as HTMLElement
      const feed = createTrickFeed(popup)
      const air: TrickEvent = {
        seq: 1, kind: 'air', name: '360', points: 280, grade: 'perfect', efh: 0.4, airTime: 1,
        spinDeg: 360, flips: 0, grab: null, grabTime: 0, switchLanding: false, railMetres: 0,
      }
      expect(feed.onTrick(air, 'sweet', 19.2)).toBe(true)
      expect(popup.className).toContain('score')
      expect(popup.innerHTML).toContain('Takeoff 69 km/h')
      expect(popup.innerHTML).toContain('+350')
      expect(feed.onTrick(air)).toBe(false)
      feed.onTrick({ ...air, seq: 2, kind: 'rail', name: '50/50', grade: 'clean', points: 110, railMetres: 6 })
      expect(popup.innerHTML).not.toContain('Takeoff')
      expect(popup.innerHTML).toContain('2 linked ×2')
      expect(popup.innerHTML).toContain('>920<')
      feed.show('Goal done', '+120 Stoke', 'bank')
      expect(popup.innerHTML).toContain('Goal done')
      expect(popup.innerHTML).toContain('2 linked ×2')
      feed.update(8, false)
      feed.update(10, true, true)
      expect(popup.innerHTML).toContain('trick-line')
      feed.update(0.51, true)
      expect(popup.innerHTML).not.toContain('trick-line')
      expect(feed.total).toBe(920)
      expect(feed.stats).toMatchObject({ perfect: 1, clean: 0, railMetres: 6, bestName: '360', bestPoints: 350 })
      feed.resetTotal()
      expect(feed.total).toBe(0)
      expect(popup.className).toBe('')
      expect(feed.onTrick({ ...air, grade: 'clean' })).toBe(true)
      expect(feed.stats).toMatchObject({ perfect: 0, clean: 1, railMetres: 0, bestName: '360', bestPoints: 280 })
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('keeps a short park air debrief on screen before a goal notice and adds no points', () => {
    vi.useFakeTimers()
    vi.stubGlobal('window', { setTimeout, clearTimeout })
    try {
      const popup = { className: '', innerHTML: '' } as HTMLElement
      const feed = createTrickFeed(popup)
      expect(feed.onTrick(null, 'cased', 13)).toBe(false)
      expect(feed.total).toBe(0)
      expect(popup.innerHTML).toContain('Cased the deck')
      expect(popup.innerHTML).toContain('Takeoff 47 km/h')
      expect(popup.innerHTML).not.toContain('trick-points')
      feed.show('Goal done', '+120 Stoke', 'bank')
      vi.advanceTimersByTime(2100)
      expect(popup.innerHTML).toContain('Takeoff 47 km/h')
      vi.advanceTimersByTime(100)
      expect(popup.innerHTML).toContain('Goal done')
      expect(popup.innerHTML).not.toContain('Takeoff')
      vi.advanceTimersByTime(2200)
      expect(popup.className).toBe('out bank')
    } finally {
      vi.useRealTimers()
      vi.unstubAllGlobals()
    }
  })

  it('lets a skipped trick pass unscored (stepping off a chair), then scores the next one', () => {
    vi.stubGlobal('window', { setTimeout: vi.fn(), clearTimeout: vi.fn() })
    vi.stubGlobal('navigator', {})
    try {
      const feed = createTrickFeed({ className: '', innerHTML: '' } as HTMLElement)
      const hop: TrickEvent = {
        seq: 7, kind: 'air', name: 'Air', points: 40, grade: 'clean', efh: 0.2, airTime: 0.3,
        spinDeg: 0, flips: 0, grab: null, grabTime: 0, switchLanding: false, railMetres: 0,
      }
      feed.skip(hop)
      expect(feed.onTrick(hop)).toBe(false)
      expect(feed.total).toBe(0)
      expect(feed.onTrick({ ...hop, seq: 8 })).toBe(true)
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
