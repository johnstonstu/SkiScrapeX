import type { SkiState } from '../sim'
import { createSfxEngine, type PlacedSound, type SampleKind, type SfxEngine, type UiSound } from './sfx/engine'
import type { CheerPlan } from './sfx/crowd'
import type { ChimeKey, SfxRide, SfxScene } from './sfx/mix'
import { TAKE_FILES, TAKE_URL, type TakeBank, type TakeSlot } from './sfx/takes'

/** Optional one-shot WAVs under `public/audio/` layered on the synthesized sounds (missing files are fine). */
const SAMPLE_URLS: Record<SampleKind, string> = {
  plant: 'audio/plant.wav',
  landing: 'audio/landing.wav',
  latch: 'audio/latch.wav',
}

export interface SkiAudioHooks {
  /** A crash or hard landing just sounded; `level` 0..1. The music ducks under it. */
  onImpact?(level: number): void
  /** The Sound button changed. */
  onMute?(muted: boolean): void
}

/**
 * The game's sound effects (`sfx/engine.ts`) on the page's audio output:
 * started by the first user gesture, muted by the Sound button, silent while
 * the tab is hidden.
 */
export function createSkiAudio(button: HTMLButtonElement, hooks: SkiAudioHooks = {}) {
  let ctx: AudioContext | undefined
  let master: GainNode | undefined
  let engine: SfxEngine | undefined
  let muted = false
  let paused = false
  let level = 0.8
  let riderVoice = true
  let key: ChimeKey | null = null
  const scene: Partial<SfxScene> = {}
  const samples: Partial<Record<SampleKind, AudioBuffer>> = {}
  const takes: TakeBank = {}
  try { muted = localStorage.getItem('apex.soundMuted') === 'true' } catch { /* Private storage. */ }
  const label = () => {
    button.textContent = muted ? 'Sound · Off' : 'Sound · On'
    button.setAttribute('aria-pressed', String(!muted))
  }
  const volume = () => {
    if (!ctx || !master) return
    master.gain.setTargetAtTime(muted || document.hidden ? 0 : 0.6 * level, ctx.currentTime, 0.025)
    // Nothing to hear: let the audio thread sleep (battery on phones).
    if (muted || document.hidden) {
      if (ctx.state === 'running') void ctx.suspend().catch(() => {})
    } else if (ctx.state !== 'running') void ctx.resume().catch(() => {})
  }
  const loadSamples = () => {
    for (const [kind, url] of Object.entries(SAMPLE_URLS) as [SampleKind, string][]) {
      void fetch(url)
        .then((res) => (res.ok ? res.arrayBuffer() : Promise.reject()))
        .then((raw) => ctx!.decodeAudioData(raw))
        .then((buf) => {
          samples[kind] = buf
        })
        .catch(() => {
          /* Synthesized only when the file is missing. */
        })
    }
  }
  // Recorded voices (about 300 KB in all), one small file at a time so they never crowd the game's own loading.
  const loadTakes = async () => {
    for (const [slot, files] of Object.entries(TAKE_FILES) as [TakeSlot, readonly string[]][]) {
      for (const file of files) {
        try {
          const res = await fetch(TAKE_URL(file))
          if (!res.ok) continue
          const buffer = await ctx!.decodeAudioData(await res.arrayBuffer())
          ;(takes[slot] ??= []).push(buffer)
        } catch {
          /* Synthesized when a take is missing. */
        }
      }
    }
  }
  // Keep the prepared graph disconnected until the first user gesture.
  // It must not queue UI sounds, fetch voices or respond to visibility changes.
  function buildGraph() {
    const AudioCtor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioCtor) return
    const context = new AudioCtor({ latencyHint: 'interactive' })
    try {
      const output = context.createGain()
      output.gain.value = 0
      const effects = createSfxEngine(context, output, { onImpact: hooks.onImpact, samples, takes })
      return { context, output, effects }
    } catch (error) {
      void context.close().catch(reason => console.warn('Closing incomplete sound graph failed', reason))
      throw error
    }
  }
  let prepared: ReturnType<typeof buildGraph>
  function prepare() {
    if (ctx || prepared || muted || level === 0 || document.hidden) return
    try {
      prepared = buildGraph()
      if (prepared?.context.state === 'running') {
        void prepared.context.suspend().catch(error => console.warn('Suspending prepared effects failed', error))
      }
    } catch (error) {
      console.warn('Preparing sound effects failed. Retrying on first input.', error)
    }
  }
  const unlock = () => {
    if (muted) return
    if (!ctx) {
      const graph = prepared ?? buildGraph()
      if (!graph) return
      prepared = undefined
      ctx = graph.context
      master = graph.output
      engine = graph.effects
      master.connect(ctx.destination)
      engine.setPaused(paused)
      engine.setRiderVoice(riderVoice)
      engine.setScene(scene)
      engine.setKey(key)
      loadSamples()
      void loadTakes()
      // iOS drops the context to "interrupted" after a call or Siri; pick it back up.
      ctx.addEventListener('statechange', () => {
        if (ctx && (ctx.state as string) === 'interrupted' && !document.hidden && !muted) void ctx.resume().catch(() => {})
      })
    }
    volume()
  }
  // Phones only count the end of a touch as the gesture that may start audio, so listen for both ends.
  for (const type of ['keydown', 'pointerdown', 'pointerup', 'touchend', 'click'] as const) window.addEventListener(type, unlock, { passive: true })
  document.addEventListener('visibilitychange', volume)
  button.addEventListener('click', () => {
    muted = !muted
    try { localStorage.setItem('apex.soundMuted', String(muted)) } catch { /* Private storage. */ }
    unlock()
    volume()
    label()
    hooks.onMute?.(muted)
  })
  label()
  const audible = () => Boolean(engine) && !muted
  return {
    prepare,
    get muted() { return muted },
    /** A menu is open: the mountain goes quiet, interface sounds still play. */
    pause(value: boolean) {
      paused = value
      engine?.setPaused(value)
    },
    /** 0 to 1, from settings. */
    setVolume(value: number) { level = Math.max(0, Math.min(1, value)); volume() },
    /** The rider's grunts, breaths and shouts, from settings. */
    setRiderVoice(on: boolean) {
      riderVoice = on
      engine?.setRiderVoice(on)
    },
    reset() { engine?.reset() },
    /** Soft whoosh when another skier passes close without contact. */
    nearMiss(closing: number) { if (audible() && !paused) engine!.nearMiss(closing) },
    /** Into a tree (`crash`) or knocked aside by one. `into` is the speed into the trunk, m/s. */
    treeHit(into: number, crash: boolean) { if (audible() && !paused) engine!.treeHit(into, crash) },
    /** Riders on a chair cheer; `x, y, z` is where they are from the camera (right, up, behind). Null when nothing can sound. */
    chairCheer(plan: CheerPlan, x: number, y: number, z: number): PlacedSound | null {
      return audible() && !paused && ctx?.state === 'running' ? engine!.chairCheer(plan, x, y, z) : null
    },
    /** An interface sound: menu moves, the race count, trick cards. */
    ui(kind: UiSound) { if (audible()) engine!.ui(kind) },
    /** Where the rider is on the mountain, for the background layers. */
    setScene(next: Partial<SfxScene>) {
      Object.assign(scene, next)
      engine?.setScene(next)
    },
    /** Tune the chimes to the music's key (null for the default). */
    setKey(next: ChimeKey | null) {
      key = next
      engine?.setKey(next)
    },
    update(s: SkiState, ride: SfxRide | null) {
      if (engine && ctx?.state === 'running') engine.update(s, ride)
    },
  }
}

export type SkiAudio = ReturnType<typeof createSkiAudio>
