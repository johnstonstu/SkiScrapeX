import { describe, expect, it, vi } from 'vitest'
import { APEX, LOCATIONS, locationUrl, pickLocation, shadowRangeFor, type Location } from '../src/app/locations'
import { APEX_ECOLOGY, type Ecology } from '../src/world/ecology'
import { pickSpecies, Species } from '../src/world/forest'
import { buildExposure, exposureAt, SCOUR } from '../src/world/exposure'
import { createTerrainGrid } from '../src/world/terrainGrid'

const TALL: Location = { ...APEX, id: 'tall', name: 'Tall Peak', dataFolder: 'data/tall/' }

describe('locations', () => {
  it('starts with Apex, whose numbers are the ones the game used before locations', () => {
    expect(LOCATIONS[0]).toBe(APEX)
    expect(APEX.dataFolder).toBe('data/')
    expect(APEX.ecology).toEqual({
      treeline: { from: 2040, full: 2150 },
      bands: { subalpine: 1900, alpine: 2080 },
      summit: { elevation: 2060, treeHeight: 11 },
    })
    expect(shadowRangeFor(APEX, 110)).toBe(110)
    expect(shadowRangeFor(APEX, 160)).toBe(160)
    expect(APEX.shadow.far).toBe(1600)
  })

  it('ids are unique and URL-safe', () => {
    const ids = LOCATIONS.map((l) => l.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ids) expect(id).toMatch(/^[a-z0-9-]+$/)
    for (const l of LOCATIONS) expect(l.dataFolder.endsWith('/')).toBe(true)
  })

  it('picks a location from the ?location= value, falling back to the first', () => {
    const list = [APEX, TALL]
    expect(pickLocation(null, list)).toBe(APEX)
    expect(pickLocation('', list)).toBe(APEX)
    expect(pickLocation('tall', list)).toBe(TALL)
    expect(pickLocation(' TALL ', list)).toBe(TALL)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(pickLocation('atlantis', list)).toBe(APEX)
    expect(warn).toHaveBeenCalledOnce()
    warn.mockRestore()
  })

  it('builds travel links that keep settings parameters and drop places on the old mountain', () => {
    const list = [APEX, TALL]
    const there = new URL(locationUrl('tall', 'https://x.test/SkiScrapeX/?perf&at=10,20,30&park=claim&ride=quick&demo', list))
    expect(there.pathname).toBe('/SkiScrapeX/')
    expect(there.searchParams.get('location')).toBe('tall')
    expect(there.searchParams.has('perf')).toBe(true)
    for (const key of ['at', 'park', 'ride', 'demo']) expect(there.searchParams.has(key)).toBe(false)
    const back = new URL(locationUrl('apex', there.toString(), list))
    expect(back.searchParams.has('location')).toBe(false)
    expect(back.searchParams.has('perf')).toBe(true)
  })

  it('loads each stage builder as a function', async () => {
    for (const location of LOCATIONS) expect(typeof (await location.loadStage())).toBe('function')
  })
})

describe('per-location ecology', () => {
  // A mountain 600 m higher than Apex: every band moves up by the same amount.
  const shift = (e: Ecology, by: number): Ecology => ({
    treeline: { from: e.treeline.from + by, full: e.treeline.full + by },
    bands: { subalpine: e.bands.subalpine + by, alpine: e.bands.alpine + by },
    summit: { elevation: e.summit.elevation + by, treeHeight: e.summit.treeHeight },
  })
  const high = shift(APEX_ECOLOGY, 600)

  it('species bands default to Apex and move with the location', () => {
    for (let i = 0; i < 200; i++) {
      const roll = (i + 0.5) / 200
      for (const elevation of [1650, 1950, 2150]) {
        expect(pickSpecies(elevation, 8, roll)).toBe(pickSpecies(elevation, 8, roll, APEX_ECOLOGY.bands))
        expect(pickSpecies(elevation + 600, 8, roll, high.bands)).toBe(pickSpecies(elevation, 8, roll))
      }
    }
    // Apex's summit band is valley forest on the higher mountain: no rime ghosts.
    let ghosts = 0
    for (let i = 0; i < 1000; i++) if (pickSpecies(2150, 5, (i + 0.5) / 1000, high.bands) === Species.Ghost) ghosts++
    expect(ghosts).toBe(0)
  })

  it('treeline scouring follows the location', () => {
    const size = 41
    const heights = new Float32Array(size * size)
    for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) heights[r * size + c] = 560 - 0.35 * Math.abs(c * 5 - 100)
    const grid = createTerrainGrid({ columns: size, rows: size, stepMetres: 5 }, heights)
    const apex = buildExposure(grid, { originElevation: 1600, fromElevation: APEX_ECOLOGY.treeline.from, fullElevation: APEX_ECOLOGY.treeline.full })
    const below = buildExposure(grid, { originElevation: 1600, fromElevation: high.treeline.from, fullElevation: high.treeline.full })
    expect(exposureAt(apex, 100, 100)).toBeGreaterThan(SCOUR.rock)
    expect(exposureAt(below, 100, 100)).toBe(0)
    // Same ridge 600 m higher on that mountain: scoured exactly as Apex's.
    const raised = buildExposure(grid, { originElevation: 2200, fromElevation: high.treeline.from, fullElevation: high.treeline.full })
    expect(Array.from(raised.values)).toEqual(Array.from(apex.values))
  })
})
