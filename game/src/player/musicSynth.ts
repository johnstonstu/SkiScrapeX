import { createBarScheduler, type BarScheduler } from './musicClock'
import { composeStep, MOOD_MIX, MUSIC_LAYERS, PLACE_ECHO, songBars, type MusicLayer, type MusicPlace, type MusicSession } from './musicScore'
import type { MusicMood } from './musicState'
import { createVoiceKit } from './musicVoices'

/**
 * The procedural synth as an audio graph: stems with their own levels, a
 * dotted-eighth echo, and the bar scheduler that plays the score. Shared by
 * the game (`music.ts`, on a live context pumped by a timer) and the music lab
 * (`tools/musicLab.ts`, on an OfflineAudioContext pumped through a script).
 */
export function createSynth(ctx: BaseAudioContext, out: AudioNode, first: MusicSession, nextSong: () => MusicSession) {
  let session = first
  const bus = ctx.createGain()
  bus.connect(out)
  const delay = ctx.createDelay(2)
  delay.delayTime.value = (60 / session.bpm) * 0.75
  const feedback = ctx.createGain()
  feedback.gain.value = PLACE_ECHO.open.feedback
  const wet = ctx.createGain()
  wet.gain.value = PLACE_ECHO.open.wet
  const send = ctx.createGain()
  send.connect(delay).connect(feedback).connect(delay)
  delay.connect(wet).connect(bus)
  const layers = {} as Record<MusicLayer, GainNode>
  for (const layer of MUSIC_LAYERS) {
    const g = ctx.createGain()
    g.gain.value = MOOD_MIX.ambient[layer]
    g.connect(bus)
    if (layer === 'arp' || layer === 'stab' || layer === 'lead' || layer === 'keys') g.connect(send)
    layers[layer] = g
  }
  const kit = createVoiceKit(ctx)
  let scheduler: BarScheduler | null = null
  /** Scheduler bar on which the current song started. */
  let songStart = 0
  let place: MusicPlace = 'open'
  let wantPlace: MusicPlace = 'open'
  let barMood: MusicMood = 'ambient'
  let songBar = 0

  const setEcho = (time: number) => {
    delay.delayTime.setTargetAtTime((60 / session.bpm) * 0.75, time, 0.05)
    wet.gain.setTargetAtTime(PLACE_ECHO[place].wet, time, 0.8)
    feedback.gain.setTargetAtTime(PLACE_ECHO[place].feedback, time, 0.8)
  }

  return {
    get session() {
      return session
    },
    get place() {
      return place
    },
    get barMood() {
      return barMood
    },
    /** Bar within the current song. */
    get bar() {
      return songBar
    },
    /** Change song now (the next pump starts it on a fresh bar line). */
    setSession(next: MusicSession) {
      session = next
      scheduler = null
    },
    /** Where the rider is; it takes effect on the next four-bar phrase. */
    setPlace(next: MusicPlace) {
      wantPlace = next
    },
    /** Forget the schedule (paused, switched off, or another source took over). */
    stop() {
      scheduler = null
    },
    /** Silence the stems now, dropping any level changes still queued for later bars. */
    hush(time: number) {
      for (const layer of MUSIC_LAYERS) {
        layers[layer].gain.cancelScheduledValues(time)
        layers[layer].gain.setTargetAtTime(0, time, 0.05)
      }
      scheduler = null
    },
    /** Schedule every step that falls before `now` plus the look-ahead. */
    pump(now: number, mood: MusicMood, bright: number) {
      if (!scheduler) {
        scheduler = createBarScheduler({ bpm: session.bpm, start: now + 0.1, mood })
        songStart = 0
        setEcho(now)
      }
      scheduler.request(mood)
      for (const step of scheduler.pump(now)) {
        const bar = step.bar - songStart
        if (bar >= songBars(session) && step.stepInBar === 0) {
          // The song is over: the next one starts on this bar line, at its own tempo.
          session = nextSong()
          scheduler = createBarScheduler({ bpm: session.bpm, start: step.time, mood: step.mood })
          songStart = 0
          setEcho(step.time)
          for (const layer of MUSIC_LAYERS) layers[layer].gain.setTargetAtTime(MOOD_MIX[step.mood][layer], step.time, 0.2)
          return
        }
        if (step.stepInBar === 0 && bar % 4 === 0 && wantPlace !== place) {
          place = wantPlace
          setEcho(step.time)
        }
        if (step.moodChanged || step.index === 0) {
          // Cross-fade stems over about a beat from the bar line.
          for (const layer of MUSIC_LAYERS) layers[layer].gain.setTargetAtTime(MOOD_MIX[step.mood][layer], step.time, scheduler.stepSeconds * 1.5)
          barMood = step.mood
        }
        songBar = bar
        for (const note of composeStep(session, step.mood, bar, step.stepInBar, place)) kit.play(note, step.time, scheduler.stepSeconds, layers[note.layer], bright, place)
      }
    },
  }
}

export type Synth = ReturnType<typeof createSynth>
