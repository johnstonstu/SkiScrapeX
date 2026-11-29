import { createMusicSession, type MusicSession } from './musicScore'
import { createMusicTracker, createPlaceTracker, type MusicInput, type MusicMood, type PlaceWeights } from './musicState'
import { createSynth, type Synth } from './musicSynth'
import { createTrackPlayer, readManifest, type MusicTrack, type NowPlaying, type TrackPlayer } from './musicTracks'
import { libraryOf, songsFor, SYNTH_SONGS, type LibraryEntry, type MusicSource, type RadioMix } from './musicLibrary'

export type { MusicTrack, NowPlaying } from './musicTracks'
export { libraryOf, RADIO_MIXES, songsFor, SYNTH_SONGS, type LibraryEntry, type MusicSource, type RadioMix } from './musicLibrary'

const MANIFEST_URL = 'audio/music/tracks.json'
/** Cross-fade between the synth and the radio, seconds (time constant). */
const SWAP = 0.08

export interface MusicStatus {
  source: MusicSource | 'off'
  /** What is actually playing (the radio falls back to the synth when no songs are installed). */
  playing: MusicSource | 'none'
  mood: MusicMood
  wanted: MusicMood
  /** Mood of the last scheduled bar. */
  barMood: MusicMood
  intensity: number
  place: string
  session: string
  /** Bar within the synth song. */
  bar: number
  track: string | null
  /** Seconds into the current track while it plays, else null. */
  trackTime: number | null
  paused: boolean
  /** Output levels of the synth and the radio (0 to 1); never both up at once. */
  gates: { synth: number; radio: number }
  contextState: AudioContextState | 'none'
}

const randomSeed = () => (Math.random() * 2 ** 32) >>> 0

/**
 * Music. By default the reactive synth: the tracker picks a mood from how the
 * rider skis, the place tracker where they are, and the synth plays the
 * matching score (`musicSynth.ts`). The pocket player can switch to the radio
 * (the bundled songs, `musicTracks.ts`); that choice lasts for the session, so
 * every visit starts on the synth. The two never sound together: each has its
 * own gate and switching closes one as it opens the other. Its own
 * AudioContext, unlocked by the first gesture, suspended while the tab is hidden.
 */
export function createMusic(options: { enabled: boolean; mix: RadioMix; volume: number; muted: boolean }) {
  let { enabled, mix, volume, muted } = options
  let source: MusicSource = 'procedural'
  let ctx: AudioContext | undefined
  let out: GainNode, duckGain: GainNode, tone: BiquadFilterNode, synthGate: GainNode, radioGate: GainNode
  let synth: Synth | undefined
  let timer = 0
  const tracker = createMusicTracker('ambient')
  const places = createPlaceTracker('open')
  let manifest: MusicTrack[] | null = null
  let manifestTried = false
  let player: TrackPlayer | null = null
  let paused = false
  /** A file picked from the list, played once the list it is in is loaded. */
  let pendingFile: string | null = null
  /** Title of a named synth song, while one plays. */
  let synthTitle: string | null = null
  let firstSession: MusicSession = createMusicSession(randomSeed())
  /** Songs hold while a menu is open, so the lyrics pick up where they left off. */
  let menuHeld = false
  const listeners = new Set<() => void>()
  const changed = () => listeners.forEach((fn) => fn())

  const listFor = () => songsFor(manifest ?? [], mix)
  const playing = (): MusicSource | 'none' => {
    if (!enabled || !ctx) return 'none'
    if (source === 'procedural') return 'procedural'
    if (!manifestTried) return 'none'
    return listFor().length > 0 ? 'radio' : 'procedural'
  }
  const level = () => (enabled && !muted && !paused ? volume * 0.5 : 0)
  const applyLevel = () => {
    if (ctx) out.gain.setTargetAtTime(level(), ctx.currentTime, 0.08)
  }

  /** The next synth song: the next named one after a named one, else a fresh seed. */
  const nextSong = (): MusicSession => {
    if (synthTitle) {
      const at = SYNTH_SONGS.findIndex((s) => s.title === synthTitle)
      const next = SYNTH_SONGS[(at + 1) % SYNTH_SONGS.length]
      synthTitle = next.title
      queueMicrotask(changed)
      return createMusicSession(next.seed)
    }
    queueMicrotask(changed)
    return createMusicSession(randomSeed())
  }

  const build = (c: AudioContext) => {
    out = c.createGain()
    out.gain.value = 0
    duckGain = c.createGain()
    const comp = c.createDynamicsCompressor()
    comp.threshold.value = -18
    comp.ratio.value = 3
    comp.connect(duckGain).connect(out).connect(c.destination)
    tone = c.createBiquadFilter()
    tone.type = 'lowpass'
    tone.frequency.value = 2000
    tone.Q.value = 0.5
    synthGate = c.createGain()
    synthGate.gain.value = 0
    tone.connect(synthGate).connect(comp)
    radioGate = c.createGain()
    radioGate.gain.value = 0
    radioGate.connect(comp)
    synth = createSynth(c, tone, firstSession, nextSong)
    player = createTrackPlayer(c, radioGate, changed)
  }

  const pump = () => {
    if (!ctx || !synth || ctx.state !== 'running' || paused) return
    if (playing() !== 'procedural') return
    synth.pump(ctx.currentTime, tracker.mood, tracker.intensity)
  }

  const loadManifest = () => {
    if (manifestTried) return
    void fetch(MANIFEST_URL)
      .then((res) => (res.ok ? res.json() : { tracks: [] }))
      .then((json: unknown) => {
        manifest = readManifest(json)
      })
      .catch((error: unknown) => {
        console.warn('Music: could not read the track list, playing the synth instead.', error)
        manifest = []
      })
      .finally(() => {
        manifestTried = true
        syncSource()
      })
  }

  /** A new synth song (its "next song"). */
  const reroll = (seed = randomSeed(), title: string | null = null) => {
    synthTitle = title
    const session = createMusicSession(seed)
    if (synth) synth.setSession(session)
    else firstSession = session
    changed()
  }

  /** Open one gate and close the other, and start or stop the radio, to match the settings. */
  const syncSource = () => {
    if (!ctx || !player || !synth) return
    if (enabled && source === 'radio' && !manifestTried) loadManifest()
    const now = playing()
    const t = ctx.currentTime
    const gate = (node: GainNode, on: boolean) => {
      node.gain.cancelScheduledValues(t)
      node.gain.setTargetAtTime(on ? 1 : 0, t, SWAP)
    }
    if (now === 'radio') {
      gate(synthGate, false)
      gate(radioGate, true)
      synth.hush(t)
      player.setList(listFor())
      if (pendingFile && manifestTried) {
        player.select(pendingFile)
        pendingFile = null
      }
      player.setPaused(paused || menuHeld)
      player.setActive(true)
    } else {
      player.setActive(false)
      gate(radioGate, false)
      gate(synthGate, now === 'procedural')
      if (now === 'none') synth.stop()
    }
    if (enabled && !timer) timer = window.setInterval(pump, 25)
    if (!enabled && timer) {
      window.clearInterval(timer)
      timer = 0
      synth.stop()
    }
    applyLevel()
    changed()
  }

  const unlock = () => {
    if (!enabled || muted || !window.AudioContext) return
    if (!ctx) {
      ctx = new AudioContext()
      build(ctx)
      syncSource()
    }
    if (ctx.state === 'suspended' && !document.hidden) void ctx.resume().then(syncSource, () => {})
  }
  // Phones only count the end of a touch as the gesture that may start audio, so listen for both ends.
  for (const type of ['keydown', 'pointerdown', 'pointerup', 'touchend', 'click'] as const) window.addEventListener(type, unlock, { passive: true })
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return
    if (document.hidden) {
      player?.suspend()
      void ctx.suspend().catch(() => {})
    } else {
      // Browsers may refuse this without a gesture; then the next key or tap resumes it.
      void ctx.resume().then(syncSource, () => {})
    }
  })

  /** Step through the named synth songs. */
  const nextSynth = (step: number) => {
    const at = SYNTH_SONGS.findIndex((s) => s.title === synthTitle)
    const next = SYNTH_SONGS[(at + step + SYNTH_SONGS.length) % SYNTH_SONGS.length]
    reroll(next.seed, next.title)
  }

  const onRadio = () => playing() === 'radio'

  return {
    setEnabled(value: boolean) {
      enabled = value
      if (enabled) unlock()
      syncSource()
    },
    /** The synth, or the radio. Not saved: every visit starts on the synth. */
    setSource(value: MusicSource) {
      source = value
      syncSource()
    },
    get source() {
      return source
    },
    setMix(value: RadioMix) {
      mix = value
      syncSource()
    },
    get mix() {
      return mix
    },
    setVolume(value: number) {
      volume = Math.max(0, Math.min(1, value))
      applyLevel()
    },
    setMuted(value: boolean) {
      muted = value
      if (!muted) unlock()
      applyLevel()
    },
    /** Where the rider is (a few times a second); the synth changes its sound on the next phrase. */
    setPlace(weights: PlaceWeights, dt: number) {
      synth?.setPlace(places.update(weights, dt))
    },
    /** The song list, loading it if needed. */
    library(): LibraryEntry[] | null {
      if (!manifestTried) {
        loadManifest()
        return null
      }
      return libraryOf(manifest ?? [])
    },
    /** Play a file from the list; switch source and mix first so the file is in the playing list. */
    playFile(file: string) {
      unlock()
      pendingFile = file
      syncSource()
    },
    /** Play a named synth song (switch the source to the synth first). */
    playSynth(seed: number) {
      unlock()
      const song = SYNTH_SONGS.find((s) => s.seed === seed)
      reroll(seed, song?.title ?? null)
    },
    next() {
      unlock()
      if (onRadio()) player?.next()
      else if (playing() === 'procedural') nextSynth(1)
    },
    prev() {
      unlock()
      if (onRadio()) player?.prev()
      else if (playing() === 'procedural') nextSynth(-1)
    },
    togglePause() {
      unlock()
      paused = !paused
      player?.setPaused(paused || menuHeld)
      applyLevel()
      changed()
    },
    /** Called whenever the song, source or pause state changes. */
    onChange(fn: () => void) {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    /** What the player screen shows. The synth reports its song as the title. */
    nowPlaying(): (NowPlaying & { source: MusicSource | 'none' }) | null {
      const now = playing()
      if (now === 'none') return null
      if (now === 'procedural') {
        const session = synth?.session ?? firstSession
        const n = SYNTH_SONGS.findIndex((s) => s.title === synthTitle)
        return { source: now, file: null, title: synthTitle ?? 'Reactive synth', artist: `Synth · ${session.name}`, number: n + 1, count: n >= 0 ? SYNTH_SONGS.length : 1, time: 0, duration: 0, paused, lyrics: null }
      }
      const np = player?.nowPlaying()
      return np ? { ...np, source: now } : null
    },
    /** Duck under a crash or hard impact: `amount` 0..1. */
    duck(amount: number) {
      if (!ctx || amount <= 0) return
      const t = ctx.currentTime
      const floor = 1 - Math.min(1, amount) * 0.75
      duckGain.gain.cancelScheduledValues(t)
      duckGain.gain.setTargetAtTime(floor, t, 0.02)
      duckGain.gain.setTargetAtTime(1, t + 0.35 + amount * 0.6, 0.5)
    },
    /** Per frame: pick the mood and shape the sound. */
    update(input: MusicInput) {
      tracker.update(input)
      if (input.menu !== menuHeld) {
        menuHeld = input.menu
        player?.setPaused(paused || menuHeld)
      }
      if (!ctx) return
      // Inside a mood, speed opens the synth's filter: from muffled when slow to full at top speed.
      const cutoff = tracker.mood === 'ambient' ? 2200 : 3500 + tracker.intensity * 14000
      tone.frequency.setTargetAtTime(cutoff, ctx.currentTime, 0.4)
    },
    /** The key of the synth while it is what is playing, so other sounds can chime in tune. */
    key(): { root: number; scale: readonly number[] } | null {
      const session = synth?.session ?? firstSession
      return enabled && !onRadio() ? { root: session.root, scale: session.scale } : null
    },
    status(): MusicStatus {
      const np = onRadio() ? player?.nowPlaying() : null
      const session = synth?.session ?? firstSession
      return {
        source: enabled ? source : 'off',
        playing: playing(),
        mood: tracker.mood,
        wanted: tracker.wanted,
        barMood: synth?.barMood ?? 'ambient',
        intensity: Math.round(tracker.intensity * 100) / 100,
        place: synth?.place ?? 'open',
        session: session.name,
        bar: synth?.bar ?? 0,
        track: np?.title ?? null,
        trackTime: np && !np.paused ? Math.round(np.time * 10) / 10 : null,
        paused,
        gates: { synth: ctx ? Math.round(synthGate.gain.value * 100) / 100 : 0, radio: ctx ? Math.round(radioGate.gain.value * 100) / 100 : 0 },
        contextState: ctx ? ctx.state : 'none',
      }
    },
  }
}

export type Music = ReturnType<typeof createMusic>
