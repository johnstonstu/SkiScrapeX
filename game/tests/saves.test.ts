import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS, readSettings } from '../src/app/settings'
import { cleanProgress, readProgress } from '../src/app/progress'
import { KEYS } from '../src/app/storage'
import { nuggetHints } from '../src/app/nuggetHints'

// Release criterion 3: save data survives updates. Old, partial and damaged saves load.
const data = new Map<string, string>()
beforeEach(() => {
  data.clear()
  vi.stubGlobal('localStorage', { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) })
})
afterEach(() => vi.unstubAllGlobals())

describe('settings saves', () => {
  it('retains the old combined off switch and respects a separate controller preference', () => {
    data.set(KEYS.settings, JSON.stringify({ cameraShake: false }))
    expect(readSettings().controllerRumble).toBe(false)
    data.set(KEYS.settings, JSON.stringify({ cameraShake: false, controllerRumble: true }))
    expect(readSettings()).toMatchObject({ cameraShake: false, controllerRumble: true })
  })
  it('reads an empty store as the defaults', () => {
    expect(readSettings()).toEqual(DEFAULT_SETTINGS)
  })

  it('upgrades a 0.8-era save and keeps what the player chose', () => {
    data.set(KEYS.settings, JSON.stringify({ quality: 'medium', shadows: false, steering: 1.3, volume: 0.4, musicSource: 'radio', fov: 62 }))
    const settings = readSettings()
    expect(settings).toMatchObject({ quality: 'medium', shadows: 'off', steering: 1.3, volume: 0.4, fov: 62, keys: {}, textSize: 'standard', hud: 'auto' })
    expect('musicSource' in settings).toBe(false)
  })

  it('puts damaged values back to their defaults', () => {
    data.set(KEYS.settings, JSON.stringify({ steering: 'fast', volume: 7, fov: null, music: 'yes', keys: { jump: ['KeyF'], bogus: 1 }, textSize: 'huge' }))
    const settings = readSettings()
    expect(settings.steering).toBe(DEFAULT_SETTINGS.steering)
    expect(settings.volume).toBe(1)
    expect(settings.fov).toBe(DEFAULT_SETTINGS.fov)
    expect(settings.music).toBe(true)
    expect(settings.keys).toEqual({ jump: ['KeyF'] })
    expect(settings.textSize).toBe('standard')
  })

  it('ignores a save that is not an object', () => {
    for (const raw of ['"oops"', '[1,2]', 'null', '{not json']) {
      data.set(KEYS.settings, raw)
      expect(readSettings()).toEqual(DEFAULT_SETTINGS)
    }
  })
})

describe('progress saves', () => {
  it('keeps a good profile as it is', () => {
    const good = {
      medals: { 'time:Okanagan Run': 'gold' },
      bests: { 'time:Okanagan Run': 71.2 },
      covered: { 'Okanagan Run': 900 },
      nuggets: ['n1', 'n2'],
      totals: { runs: 12, distance: 18000, vertical: 6200, topSpeed: 24 },
      stoke: 4200,
    }
    data.set(KEYS.progress, JSON.stringify(good))
    expect(readProgress()).toMatchObject(good)
  })

  it('keeps the good parts of a damaged profile', () => {
    const progress = cleanProgress({
      medals: { a: 'gold', b: 'platinum', c: 3 } as never,
      bests: { a: 70, b: 'x' } as never,
      covered: null as never,
      nuggets: ['n1', 5, 'n1'] as never,
      totals: { runs: 4, distance: 'far' } as never,
      stoke: Number.NaN,
      ticket: { goals: 'none' } as never,
    })
    expect(progress.medals).toEqual({ a: 'gold' })
    expect(progress.bests).toEqual({ a: 70 })
    expect(progress.covered).toEqual({})
    expect(progress.nuggets).toEqual(['n1'])
    expect(progress.totals).toEqual({ runs: 4, distance: 0, vertical: 0, topSpeed: 0 })
    expect(progress.stoke).toBeUndefined()
    expect(progress.ticket).toBeUndefined()
  })

  it('reads a pre-Stoke save with no totals', () => {
    data.set(KEYS.progress, JSON.stringify({ medals: {}, nuggets: ['n3'] }))
    const progress = readProgress()
    expect(progress.nuggets).toEqual(['n3'])
    expect(progress.totals.runs).toBe(0)
    expect(progress.stoke).toBeUndefined()
  })
})

describe('nugget hints', () => {
  it('lists the runs beside nuggets still to find, most first', () => {
    const near = new Map([['a', 'Okanagan Run'], ['b', 'Ridge Run'], ['c', 'Ridge Run'], ['d', 'Okanagan Run'], ['e', '']])
    const hints = nuggetHints([{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }, { id: 'e' }], new Set(['d']), near)
    expect(hints).toEqual([{ near: 'Ridge Run', count: 2 }, { near: 'Okanagan Run', count: 1 }])
  })
})
