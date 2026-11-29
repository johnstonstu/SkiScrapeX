import type { MusicPlace, NoteEvent } from './musicScore'

/** Synth voices for the procedural music: one short-lived node graph per note, all on the audio clock. */

const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12)

export interface VoiceKit {
  /**
   * Start `note` at `time`; `step` is the length of a 16th in seconds; `bright`
   * 0..1 opens filters; `place` picks the timbre (plucks in the trees, bells
   * up high, warm keys in the village).
   */
  play(note: NoteEvent, time: number, step: number, out: AudioNode, bright: number, place?: MusicPlace): void
}

export function createVoiceKit(ctx: BaseAudioContext): VoiceKit {
  const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
  const data = noiseBuffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1

  const env = (time: number, peak: number, attack: number, hold: number, release: number) => {
    const g = ctx.createGain()
    g.gain.setValueAtTime(0, time)
    g.gain.linearRampToValueAtTime(peak, time + attack)
    if (hold > 0) g.gain.setValueAtTime(peak, time + attack + hold)
    g.gain.setTargetAtTime(0, time + attack + hold, release / 3)
    return { gain: g, end: time + attack + hold + release * 1.5 }
  }
  const osc = (type: OscillatorType, freq: number, time: number, end: number, detune = 0) => {
    const o = ctx.createOscillator()
    o.type = type
    o.frequency.value = freq
    o.detune.value = detune
    o.start(time)
    o.stop(end)
    return o
  }
  const noise = (time: number, end: number) => {
    const n = ctx.createBufferSource()
    n.buffer = noiseBuffer
    n.loop = true
    n.start(time, Math.random() * 0.5)
    n.stop(end)
    return n
  }
  const filter = (type: BiquadFilterType, freq: number, q = 0.7) => {
    const f = ctx.createBiquadFilter()
    f.type = type
    f.frequency.value = freq
    f.Q.value = q
    return f
  }

  return {
    play(note, rawTime, step, out, bright, place = 'open') {
      const v = note.velocity
      const time = rawTime + (note.offset ?? 0) * step
      const length = note.steps * step
      switch (note.layer) {
        case 'pad': {
          // Detuned saws through a soft low-pass, slow swell and long tail. Warmer
          // in the trees and the village; up high, slower with a sine shimmer an octave up.
          const alpine = place === 'alpine'
          const { gain, end } = env(time, (alpine ? 0.042 : 0.05) * v, Math.min(alpine ? 2 : 1.2, length * 0.35), length * 0.5, alpine ? 2.6 : 1.6)
          const warm = place === 'forest' || place === 'village'
          const lp = filter('lowpass', (warm ? 520 : 700) + bright * (warm ? 900 : 1500), 0.4)
          lp.connect(gain).connect(out)
          for (const midi of note.notes) {
            osc(warm ? 'triangle' : 'sawtooth', hz(midi), time, end, -7).connect(lp)
            osc('sawtooth', hz(midi), time, end, 7).connect(lp)
          }
          if (alpine) {
            const shimmer = ctx.createGain()
            shimmer.gain.value = 0.35
            shimmer.connect(gain)
            for (const midi of note.notes) osc('sine', hz(midi + 12), time, end, 4).connect(shimmer)
          }
          break
        }
        case 'bass': {
          const { gain, end } = env(time, 0.2 * v, 0.01, Math.max(0.04, length - 0.08), 0.12)
          const lp = filter('lowpass', 420 + bright * 500, 1.2)
          lp.connect(gain).connect(out)
          osc('triangle', hz(note.notes[0]), time, end).connect(lp)
          const sub = ctx.createGain()
          sub.gain.value = 0.7
          osc('sine', hz(note.notes[0] - 12), time, end).connect(sub).connect(gain)
          break
        }
        case 'kick': {
          const { gain, end } = env(time, 0.7 * v, 0.002, 0.02, 0.3)
          const o = osc('sine', 150, time, end)
          o.frequency.setValueAtTime(150, time)
          o.frequency.exponentialRampToValueAtTime(42, time + 0.13)
          o.connect(gain).connect(out)
          break
        }
        case 'snare': {
          const { gain, end } = env(time, 0.32 * v, 0.002, 0.01, 0.16)
          noise(time, end).connect(filter('bandpass', 1900, 0.8)).connect(gain).connect(out)
          const body = env(time, 0.18 * v, 0.002, 0, 0.08)
          osc('triangle', 190, time, body.end).connect(body.gain).connect(out)
          break
        }
        case 'hat': {
          const open = note.variant === 1
          const { gain, end } = env(time, (open ? 0.09 : 0.07) * v, 0.001, 0, open ? 0.26 : 0.045)
          noise(time, end).connect(filter('highpass', 7200, 0.8)).connect(gain).connect(out)
          break
        }
        case 'perc': {
          if (note.variant === 4) {
            // Shaker.
            const { gain, end } = env(time, 0.05 * v, 0.004, 0, 0.06)
            noise(time, end).connect(filter('bandpass', 5200, 1.5)).connect(gain).connect(out)
          } else {
            // Tom: higher variants pitch up, like a fill rolling down the kit.
            const pitch = 95 + (note.variant ?? 0) * 28
            const { gain, end } = env(time, 0.35 * v, 0.002, 0, 0.24)
            const o = osc('sine', pitch, time, end)
            o.frequency.setValueAtTime(pitch * 1.4, time)
            o.frequency.exponentialRampToValueAtTime(pitch, time + 0.08)
            o.connect(gain).connect(out)
          }
          break
        }
        case 'arp': {
          const f = hz(note.notes[0])
          if (place === 'forest') {
            // A kalimba pluck: a sine with a quick bright overtone, dry and woody.
            const { gain, end } = env(time, 0.09 * v, 0.003, 0, Math.max(0.25, length * 0.9))
            gain.connect(out)
            osc('sine', f, time, end).connect(gain)
            const tine = env(time, 0.035 * v, 0.001, 0, 0.09)
            tine.gain.connect(out)
            osc('sine', f * 5.4, time, tine.end).connect(tine.gain)
          } else if (place === 'alpine') {
            // Glassy bell: a sine and an inharmonic partial that fades first.
            const { gain, end } = env(time, 0.06 * v, 0.004, 0, Math.max(0.5, length * 1.4))
            gain.connect(out)
            osc('sine', f, time, end).connect(gain)
            const ring = env(time, 0.025 * v, 0.002, 0, 0.35)
            ring.gain.connect(out)
            osc('sine', f * 2.76, time, ring.end).connect(ring.gain)
          } else {
            const { gain, end } = env(time, 0.07 * v, 0.005, 0, Math.max(0.12, length * 0.8))
            const lp = filter('lowpass', (place === 'village' ? 1400 : 1800) + bright * 3000, 0.5)
            lp.connect(gain).connect(out)
            osc('triangle', f, time, end).connect(lp)
            osc('sine', f * 2, time, end).connect(lp)
          }
          break
        }
        case 'lead': {
          const f = hz(note.notes[0])
          if (place === 'alpine' || place === 'forest') {
            // Up high a bell, in the trees a breathy flute: soft attack, slow vibrato.
            const bell = place === 'alpine'
            const { gain, end } = env(time, (bell ? 0.05 : 0.045) * v, bell ? 0.004 : 0.06, bell ? 0 : length * 0.6, bell ? Math.max(0.8, length * 1.5) : 0.25)
            gain.connect(out)
            const o = osc(bell ? 'sine' : 'triangle', f, time, end)
            o.connect(gain)
            if (bell) {
              const ring = env(time, 0.02 * v, 0.002, 0, 0.5)
              ring.gain.connect(out)
              osc('sine', f * 3.01, time, ring.end).connect(ring.gain)
            } else {
              const vib = ctx.createOscillator()
              vib.frequency.value = 5
              const depth = ctx.createGain()
              depth.gain.value = 9
              vib.connect(depth).connect(o.detune)
              vib.start(time + 0.12)
              vib.stop(end)
              const breath = env(time, 0.006 * v, 0.03, length * 0.4, 0.15)
              noise(time, breath.end).connect(filter('bandpass', f * 2, 2)).connect(breath.gain).connect(out)
            }
          } else {
            // A soft saw-and-square lead through a low-pass, with a touch of glide in.
            const { gain, end } = env(time, 0.032 * v, 0.012, Math.max(0.03, length * 0.7), 0.18)
            const lp = filter('lowpass', 1600 + bright * 2600, 1.4)
            lp.connect(gain).connect(out)
            const a = osc('sawtooth', f, time, end, -5)
            a.frequency.setValueAtTime(f * 0.985, time)
            a.frequency.exponentialRampToValueAtTime(f, time + 0.04)
            a.connect(lp)
            osc('square', f, time, end, 5).connect(lp)
          }
          break
        }
        case 'keys': {
          // Electric piano: sine bodies, a short bright tine on the strike, a gentle decay.
          const { gain, end } = env(time, 0.03 * v, 0.004, length * 0.3, Math.max(0.35, length * 0.9))
          gain.connect(out)
          const tine = env(time, 0.012 * v, 0.001, 0, 0.08)
          tine.gain.connect(out)
          for (const midi of note.notes) {
            osc('sine', hz(midi), time, end).connect(gain)
            osc('sine', hz(midi) * 7, time, tine.end).connect(tine.gain)
          }
          break
        }
        case 'stab': {
          const { gain, end } = env(time, 0.045 * v, 0.003, 0.02, 0.16)
          const lp = filter('lowpass', 2600 + bright * 2400, 2)
          lp.frequency.setValueAtTime(4200, time)
          lp.frequency.exponentialRampToValueAtTime(900, time + 0.18)
          lp.connect(gain).connect(out)
          for (const midi of note.notes) osc('square', hz(midi), time, end).connect(lp)
          break
        }
      }
    },
  }
}
