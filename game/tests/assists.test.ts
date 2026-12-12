import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ASSIST_DEFAULTS, PACE_STRENGTH, assistQuery, assistWords, createLinkOverrides, linkAssists } from '../src/app/assists'
import { DEFAULT_SETTINGS, filterSettingsSaves, readSettings, writeSettings, type Settings } from '../src/app/settings'
import { KEYS } from '../src/app/storage'
import { createParkPace } from '../src/app/parkPace'
import { FIXED_DT, createSkiState, stepSkier, createSteadySlope, type SkiInput } from '../src/sim'
import { createFollowCamera } from '../src/player/followCamera'

/**
 * Stu (2026-12-06), from ChatGPT's review of the park theories: "Landing assist" turned off the speed help
 * into jumps and the spin finishing together, so on/off could not say which one feels arcadey. They are
 * separate settings now, with a camera option, and each can be set by a link for A, B, A testing.
 */
const data = new Map<string, string>()
beforeEach(() => {
  data.clear()
  vi.stubGlobal('localStorage', { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) })
})
afterEach(() => vi.unstubAllGlobals())

describe('the assists one at a time', () => {
  it('starts with everything as it was: full speed help, spins finished, the camera following travel', () => {
    expect(ASSIST_DEFAULTS).toEqual({ paceAssist: 'full', spinAssist: true, airCamera: 'travel' })
    expect(readSettings()).toMatchObject(ASSIST_DEFAULTS)
    expect(PACE_STRENGTH).toEqual({ full: 1, half: 0.5, off: 0 })
  })

  it('turns an old save with Landing assist off into both halves off, and drops the old key', () => {
    data.set(KEYS.settings, JSON.stringify({ landingAssist: false, fov: 60 }))
    const off = readSettings()
    expect(off).toMatchObject({ paceAssist: 'off', spinAssist: false, airCamera: 'travel', fov: 60 })
    expect('landingAssist' in off).toBe(false)
    data.set(KEYS.settings, JSON.stringify({ landingAssist: true }))
    expect(readSettings()).toMatchObject(ASSIST_DEFAULTS)
    data.set(KEYS.settings, JSON.stringify({ paceAssist: 'lots', airCamera: 7 }))
    expect(readSettings()).toMatchObject({ paceAssist: 'full', airCamera: 'travel' })
  })

  it('reads a link: only the values it names and knows', () => {
    expect(linkAssists(new URLSearchParams('?park=claim&pace=half&spinfinish=off&aircam=hold'))).toEqual({ paceAssist: 'half', spinAssist: false, airCamera: 'hold' })
    expect(linkAssists(new URLSearchParams('?pace=OFF'))).toEqual({ paceAssist: 'off' })
    expect(linkAssists(new URLSearchParams('?pace=lots&spinfinish=maybe&aircam=up'))).toEqual({})
    expect(assistQuery({ paceAssist: 'half', spinAssist: true, airCamera: 'hold' })).toBe('pace=half&spinfinish=on&aircam=hold')
    // What a report writes, a link reads back.
    expect(linkAssists(new URLSearchParams(assistQuery({ paceAssist: 'off', spinAssist: false, airCamera: 'travel' })))).toEqual({ paceAssist: 'off', spinAssist: false, airCamera: 'travel' })
    expect(assistWords({ paceAssist: 'off', spinAssist: true, airCamera: 'hold' }, { paceAssist: 'off' })).toBe('speed into jumps off (link), spin finishing on, air camera holds heading')
  })

  it("holds a link's values for the visit without saving them, until one is picked by hand", () => {
    data.set(KEYS.settings, JSON.stringify({ paceAssist: 'full', spinAssist: true, fov: 62 }))
    const settings: Settings = readSettings()
    const link = createLinkOverrides(settings, { paceAssist: 'off', airCamera: 'hold' })
    filterSettingsSaves((next, changed) => link.forSave(next, changed))
    expect(settings).toMatchObject({ paceAssist: 'off', airCamera: 'hold', fov: 62 })
    // Something else changes (the volume, the radio mix): the link's values are not written.
    settings.volume = 0.3
    writeSettings(settings, 'volume')
    writeSettings(settings)
    expect(JSON.parse(data.get(KEYS.settings)!)).toMatchObject({ paceAssist: 'full', airCamera: 'travel', volume: 0.3 })
    expect(Object.keys(link.linked).sort()).toEqual(['airCamera', 'paceAssist'])
    // Picked by hand: that one is the player's now and is saved; the other still is not.
    settings.paceAssist = 'half'
    writeSettings(settings, 'paceAssist')
    expect(JSON.parse(data.get(KEYS.settings)!)).toMatchObject({ paceAssist: 'half', airCamera: 'travel' })
    expect(Object.keys(link.linked)).toEqual(['airCamera'])
    filterSettingsSaves((next) => next)
  })
})

describe('speed help apart from the rail and pipe line-up', () => {
  /** A rider coasting at a kicker on a steady slope, with the park pace at `strength`: the lip speed it leaves at. */
  function lipSpeed(strength: number) {
    const slope = createSteadySlope(14)
    // A feature list the pace can read: one jump 40 m down, its window well under the coasting speed.
    const lip = { x: 0, y: slope.sampleTerrain(0, 40)!.height + 1, z: 40 }
    const feature = { spec: { kind: 'kicker', label: 'Test', height: 1 }, x: 0, z: 34, dirX: 0, dirZ: 1, footprint: 12, halfWidth: 4, lip, window: [9, 10] as [number, number], knuckle: 10, toe: 20 }
    const s = createSkiState({ x: 0, z: 0, heading: 0 })
    s.y = slope.sampleTerrain(0, 0)!.height
    s.vz = 15
    s.speed = 15
    const pace = createParkPace()
    const input: SkiInput = { steer: 0, brake: 0, tuck: false }
    for (let t = 0; t < 2.5 && s.z < 38; t += FIXED_DT) {
      stepSkier(s, input, slope.sampleTerrain, FIXED_DT)
      pace.step(s, input, [feature as never], [], FIXED_DT, strength, 1)
    }
    return s.speed
  }

  it('eases the run-in less at half and not at all off', () => {
    const full = lipSpeed(1)
    const half = lipSpeed(0.5)
    const off = lipSpeed(0)
    expect(full).toBeLessThan(half)
    expect(half).toBeLessThan(off)
  })
})

describe('the camera holding its heading through an air', () => {
  it('keeps the takeoff heading in the air and turns to travel without it', () => {
    const slope = createSteadySlope(20)
    const run = (airHold: boolean) => {
      const cam = createFollowCamera()
      // On the snow heading down the fall line, then airborne travelling 25 degrees off it.
      const s = createSkiState({ x: 0, z: 0, heading: 0 })
      s.y = slope.sampleTerrain(0, 0)!.height
      ;[s.vx, s.vz, s.speed] = [0, 18, 18]
      cam.step(s, slope.sampleTerrain, 1 / 60, { style: 'steady', snap: true, airHold })
      const before = cam.heading
      const a = (25 * Math.PI) / 180
      s.grounded = false
      s.y += 3
      ;[s.vx, s.vz] = [-Math.sin(a) * 18, Math.cos(a) * 18]
      for (let i = 0; i < 60; i++) cam.step(s, slope.sampleTerrain, 1 / 60, { style: 'steady', airHold })
      return (cam.heading - before) * (180 / Math.PI)
    }
    expect(Math.abs(run(true))).toBeLessThan(0.01)
    expect(Math.abs(run(false))).toBeGreaterThan(15)
  })
})

it('keeps every saved setting in the defaults', () => {
  for (const key of ['paceAssist', 'spinAssist', 'airCamera'] as const) expect(key in DEFAULT_SETTINGS).toBe(true)
})
