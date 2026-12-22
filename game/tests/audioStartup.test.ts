import { afterEach, expect, it, vi } from 'vitest'
import { createSkiAudio } from '../src/player/audio'

vi.mock('../src/player/sfx/engine', () => ({
  createSfxEngine: () => ({
    setPaused: vi.fn(), setRiderVoice: vi.fn(), setScene: vi.fn(), setKey: vi.fn(),
  }),
}))

afterEach(() => vi.unstubAllGlobals())

function setup(muted = false) {
  const open = vi.fn()
  const connect = vi.fn()
  const suspend = vi.fn()
  const resume = vi.fn()
  class AudioContext extends EventTarget {
    state = 'running'
    constructor() { super(); open() }
    createGain() { return { gain: { setTargetAtTime: vi.fn() }, connect } }
    async suspend() { suspend(); this.state = 'suspended' }
    async resume() { resume(); this.state = 'running' }
  }
  const events = Object.assign(new EventTarget(), { AudioContext })
  const page = Object.assign(new EventTarget(), { hidden: false })
  const fetch = vi.fn(async () => ({ ok: false }))
  vi.stubGlobal('fetch', fetch)
  vi.stubGlobal('window', events)
  vi.stubGlobal('document', page)
  vi.stubGlobal('localStorage', { getItem: () => String(muted) })
  const button = Object.assign(new EventTarget(), { setAttribute: vi.fn() })
  const sound = createSkiAudio(button as unknown as HTMLButtonElement)
  return { sound, page, open, connect, suspend, resume, fetch, press: () => events.dispatchEvent(new Event('keydown')) }
}

it('prepares once, with no playback or downloads until input, and reuses the prepared graph', () => {
  const { sound, page, open, connect, suspend, resume, fetch, press } = setup()
  sound.prepare()
  sound.prepare()
  sound.setVolume(0.8)
  page.dispatchEvent(new Event('visibilitychange'))
  expect(open).toHaveBeenCalledTimes(1)
  expect(suspend).toHaveBeenCalledTimes(1)
  expect(connect).not.toHaveBeenCalled()
  expect(fetch).not.toHaveBeenCalled()
  expect(resume).not.toHaveBeenCalled()
  press()
  press()
  sound.prepare()
  expect(open).toHaveBeenCalledTimes(1)
  expect(connect).toHaveBeenCalledTimes(1)
  expect(resume).toHaveBeenCalledTimes(1)
  expect(fetch).toHaveBeenCalled()
})

it('skips preparation when muted, hidden or at zero volume', () => {
  const muted = setup(true)
  muted.sound.prepare()
  muted.press()
  expect(muted.open).not.toHaveBeenCalled()
  const { sound, page, open, press, connect } = setup()
  page.hidden = true
  sound.prepare()
  page.hidden = false
  sound.setVolume(0)
  sound.prepare()
  expect(open).not.toHaveBeenCalled()
  sound.setVolume(1)
  press()
  expect(open).toHaveBeenCalledTimes(1)
  expect(connect).toHaveBeenCalledTimes(1)
})
