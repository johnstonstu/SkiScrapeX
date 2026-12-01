/**
 * The snowmobile's two-stroke: a buzzy sawtooth pair a little apart (the beat is the
 * engine's wobble) through a waveshaper and a low-pass that opens with the throttle, plus
 * filtered noise for the track and the clutch. Pitch follows `rpm`; level follows the load.
 * Silent and cheap when nobody is on a sled (the oscillators stop after a fade).
 */
export interface SledSound {
  /** 0 idle .. 1 flat out. */
  rpm: number
  /** Throttle, 0..1. */
  load: number
  /** Metres per second over the snow, for the track noise. */
  speed: number
  /** 0 packed .. 1 deep loose snow under it: the track noise turns from a rattle to a hiss. */
  powder?: number
  /** 0..1 carving on its edge in loose snow: a rush of snow. */
  carve?: number
  /** Metres from the camera, for the level. */
  distance: number
}

export function createSledEngine(ctx: BaseAudioContext, out: AudioNode) {
  let nodes: { a: OscillatorNode; b: OscillatorNode; sub: OscillatorNode; tone: BiquadFilterNode; gain: GainNode; track: GainNode; trackBand: BiquadFilterNode; noise: AudioBufferSourceNode } | null = null
  let stopAt = 0

  const start = () => {
    const gain = ctx.createGain()
    gain.gain.value = 0
    const tone = ctx.createBiquadFilter()
    tone.type = 'lowpass'
    tone.frequency.value = 700
    tone.Q.value = 2.5
    const shape = ctx.createWaveShaper()
    const curve = new Float32Array(1024)
    for (let i = 0; i < curve.length; i++) {
      const x = (i / (curve.length - 1)) * 2 - 1
      curve[i] = Math.tanh(x * 2.6)
    }
    shape.curve = curve
    const a = ctx.createOscillator()
    a.type = 'sawtooth'
    const b = ctx.createOscillator()
    b.type = 'sawtooth'
    const sub = ctx.createOscillator()
    sub.type = 'square'
    const mixA = ctx.createGain()
    mixA.gain.value = 0.32
    const mixB = ctx.createGain()
    mixB.gain.value = 0.26
    const mixSub = ctx.createGain()
    mixSub.gain.value = 0.18
    a.connect(mixA).connect(shape)
    b.connect(mixB).connect(shape)
    sub.connect(mixSub).connect(shape)
    shape.connect(tone).connect(gain).connect(out)
    // Track and snow: band-passed noise.
    const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    const noise = ctx.createBufferSource()
    noise.buffer = buffer
    noise.loop = true
    const trackBand = ctx.createBiquadFilter()
    trackBand.type = 'bandpass'
    trackBand.frequency.value = 300
    trackBand.Q.value = 0.8
    const track = ctx.createGain()
    track.gain.value = 0
    noise.connect(trackBand).connect(track).connect(out)
    for (const osc of [a, b, sub, noise]) osc.start()
    nodes = { a, b, sub, tone, gain, track, trackBand, noise }
  }

  return {
    /** Each frame: the sled to hear, or null (fades out, then stops). */
    update(sled: SledSound | null) {
      const t = ctx.currentTime
      if (!sled) {
        if (nodes) {
          nodes.gain.gain.setTargetAtTime(0, t, 0.15)
          nodes.track.gain.setTargetAtTime(0, t, 0.15)
          if (!stopAt) stopAt = t + 1.2
          if (t > stopAt) {
            for (const n of [nodes.a, nodes.b, nodes.sub, nodes.noise]) n.stop()
            nodes.gain.disconnect()
            nodes.track.disconnect()
            nodes = null
            stopAt = 0
          }
        }
        return
      }
      stopAt = 0
      if (!nodes) start()
      const n = nodes!
      // About 1,600 rpm idle to 8,000 at the top: the firing note from about 27 to 130 Hz.
      const hz = 27 + sled.rpm * 105
      n.a.frequency.setTargetAtTime(hz, t, 0.06)
      n.b.frequency.setTargetAtTime(hz * 1.012 + 0.6, t, 0.06)
      n.sub.frequency.setTargetAtTime(hz / 2, t, 0.06)
      n.tone.frequency.setTargetAtTime(380 + sled.load * 1500 + sled.rpm * 900, t, 0.08)
      const near = 1 / (1 + Math.max(0, sled.distance - 3) / 18)
      n.gain.gain.setTargetAtTime((0.05 + sled.load * 0.09 + sled.rpm * 0.04) * near, t, 0.07)
      // The track over packed snow rattles low; in loose snow it hisses higher, and a carve throws a rush of it.
      const powder = sled.powder ?? 0
      const carve = sled.carve ?? 0
      n.track.gain.setTargetAtTime((Math.min(1, sled.speed / 20) * (0.05 + powder * 0.03) + carve * 0.06) * near, t, 0.1)
      n.trackBand.frequency.setTargetAtTime(180 + sled.speed * 22 + powder * 700 + carve * 900, t, 0.1)
      n.trackBand.Q.setTargetAtTime(0.8 - powder * 0.35, t, 0.1)
    },
  }
}
