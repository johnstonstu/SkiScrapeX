import { readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CROWD_TAKE, pickTake, RIDER_TAKE, TAKE_FILES } from '../src/player/sfx/takes'

describe('recorded voice takes', () => {
  it('never picks the take a slot played last', () => {
    let seed = 7
    const random = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296
    for (const count of [2, 3, 4]) {
      let last: number | undefined
      for (let i = 0; i < 200; i++) {
        const pick = pickTake(count, last, random)
        expect(pick).toBeGreaterThanOrEqual(0)
        expect(pick).toBeLessThan(count)
        expect(pick).not.toBe(last)
        last = pick
      }
    }
    expect(pickTake(1, 0, random)).toBe(0)
  })

  it('reaches every take of a slot', () => {
    let seed = 3
    const random = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296
    const seen = new Set<number>()
    let last: number | undefined
    for (let i = 0; i < 100; i++) seen.add((last = pickTake(4, last, random)))
    expect(seen.size).toBe(4)
  })

  it('maps shouts and rider sounds only to slots that exist', () => {
    for (const slot of [...Object.values(CROWD_TAKE), ...Object.values(RIDER_TAKE)]) expect(TAKE_FILES[slot]).toBeDefined()
  })

  it('has a file on disk for every listed take, and no stray files', () => {
    const listed = Object.values(TAKE_FILES).flat().map((name) => `${name}.mp3`).sort()
    const onDisk = readdirSync('public/audio/voices').filter((name) => name.endsWith('.mp3')).sort()
    expect(onDisk).toEqual(listed)
  })
})
