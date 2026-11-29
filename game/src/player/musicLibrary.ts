import { createMusicSession } from './musicScore'
import type { MusicTrack } from './musicTracks'

/** What plays: the reactive synth (the default), or the radio's bundled songs. */
export type MusicSource = 'procedural' | 'radio'

/** Which songs the radio plays: everything, the sing-along songs, or the instrumentals. */
export type RadioMix = 'all' | 'vocal' | 'instrumental'

export const RADIO_MIXES: { id: RadioMix; label: string }[] = [
  { id: 'vocal', label: 'Sing-along' },
  { id: 'all', label: 'Shuffle all' },
  { id: 'instrumental', label: 'Instrumental' },
]

/** Named procedural songs: fixed seeds for the synth, so they can be picked from the list. */
export const SYNTH_SONGS: { title: string; seed: number }[] = [
  { title: 'Corduroy', seed: 12 },
  { title: 'Tree Well', seed: 7 },
  { title: 'Bluebird', seed: 10 },
  { title: 'Night Groom', seed: 30 },
  { title: 'Cat Track', seed: 41 },
  { title: 'Graupel', seed: 58 },
  { title: 'Alpenglow', seed: 63 },
  { title: 'Last Lift', seed: 77 },
]

/** One entry of the player's song list. */
export interface LibraryEntry {
  /** A bundled file, or `synth:<seed>`. */
  id: string
  title: string
  artist: string
  lyrics: boolean
}

/** Every song the game has: the named synth songs (the reactive music), then the bundled files. */
export function libraryOf(tracks: MusicTrack[]): LibraryEntry[] {
  return [
    ...SYNTH_SONGS.map((s) => ({ id: `synth:${s.seed}`, title: s.title, artist: `Reactive synth · ${createMusicSession(s.seed).name}`, lyrics: false })),
    ...tracks.map((t) => ({ id: t.file, title: t.title, artist: t.artist, lyrics: Boolean(t.lyrics) })),
  ]
}

/** The radio's playlist for a mix. */
export function songsFor(tracks: MusicTrack[], mix: RadioMix): MusicTrack[] {
  if (mix === 'vocal') return tracks.filter((t) => t.lyrics)
  if (mix === 'instrumental') return tracks.filter((t) => !t.lyrics)
  return tracks
}

