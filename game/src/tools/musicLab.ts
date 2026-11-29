import { createMusicSession, type MusicPlace } from '../player/musicScore'
import type { MusicMood } from '../player/musicState'
import { createSynth } from '../player/musicSynth'

/**
 * Music lab (`music.html`): render the reactive synth offline through a
 * scripted run (mood, place and speed over time), the same every run, to
 * listen to or measure. `window.renderMusic(script)` returns 16-bit stereo WAV
 * bytes as base64.
 */
export interface MusicCue {
  /** Seconds from the start. */
  at: number
  mood: MusicMood
  place: MusicPlace
  /** 0..1, as the tracker's speed-led intensity. */
  intensity: number
}

export interface MusicScript {
  seed: number
  seconds: number
  cues: MusicCue[]
  /** Game music volume (the settings slider), 0..1. */
  volume?: number
}

const SAMPLE_RATE = 44100

async function renderMusic(script: MusicScript): Promise<string> {
  const ctx = new OfflineAudioContext(2, Math.ceil(script.seconds * SAMPLE_RATE), SAMPLE_RATE)
  // The same chain as the game: synth, speed filter, compressor, music volume.
  const out = ctx.createGain()
  out.gain.value = (script.volume ?? 0.6) * 0.5
  const comp = ctx.createDynamicsCompressor()
  comp.threshold.value = -18
  comp.ratio.value = 3
  comp.connect(out).connect(ctx.destination)
  const tone = ctx.createBiquadFilter()
  tone.type = 'lowpass'
  tone.frequency.value = 2000
  tone.Q.value = 0.5
  tone.connect(comp)
  let n = 0
  const synth = createSynth(ctx, tone, createMusicSession(script.seed), () => createMusicSession(script.seed + 1000 + ++n))
  const cues = [...script.cues].sort((a, b) => a.at - b.at)
  for (let t = 0; t < script.seconds; t += 0.05) {
    const cue = [...cues].reverse().find((c) => c.at <= t) ?? cues[0]
    synth.setPlace(cue.place)
    const cutoff = cue.mood === 'ambient' ? 2200 : 3500 + cue.intensity * 14000
    tone.frequency.setTargetAtTime(cutoff, t, 0.4)
    synth.pump(t, cue.mood, cue.intensity)
  }
  const buffer = await ctx.startRendering()
  return toWavBase64(buffer)
}

function toWavBase64(buffer: AudioBuffer): string {
  const channels = buffer.numberOfChannels
  const frames = buffer.length
  const bytes = new DataView(new ArrayBuffer(44 + frames * channels * 2))
  const text = (at: number, s: string) => [...s].forEach((c, i) => bytes.setUint8(at + i, c.charCodeAt(0)))
  text(0, 'RIFF')
  bytes.setUint32(4, 36 + frames * channels * 2, true)
  text(8, 'WAVEfmt ')
  bytes.setUint32(16, 16, true)
  bytes.setUint16(20, 1, true)
  bytes.setUint16(22, channels, true)
  bytes.setUint32(24, buffer.sampleRate, true)
  bytes.setUint32(28, buffer.sampleRate * channels * 2, true)
  bytes.setUint16(32, channels * 2, true)
  bytes.setUint16(34, 16, true)
  text(36, 'data')
  bytes.setUint32(40, frames * channels * 2, true)
  const data = Array.from({ length: channels }, (_, c) => buffer.getChannelData(c))
  let at = 44
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < channels; c++) {
      bytes.setInt16(at, Math.max(-1, Math.min(1, data[c][i])) * 0x7fff, true)
      at += 2
    }
  }
  const u8 = new Uint8Array(bytes.buffer)
  let binary = ''
  for (let i = 0; i < u8.length; i += 0x8000) binary += String.fromCharCode(...u8.subarray(i, i + 0x8000))
  return btoa(binary)
}

;(window as unknown as { renderMusic: typeof renderMusic }).renderMusic = renderMusic
document.body.dataset.ready = 'true'
