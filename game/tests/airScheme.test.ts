import { describe, expect, it } from 'vitest'
import { AIR_SCHEMES, airPickerOn, linkAirScheme, readAirScheme, writeAirScheme } from '../src/app/airScheme'

const store = () => {
  const data = new Map<string, string>()
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) }
}
const q = (s: string) => new URLSearchParams(s)

describe('air control schemes (test builds)', () => {
  it('a link names one by id or letter, and anything else is ignored', () => {
    expect(linkAirScheme(q('air=hold'))).toBe('hold')
    expect(linkAirScheme(q('air=C'))).toBe('trick')
    expect(linkAirScheme(q('air=a'))).toBe('classic')
    expect(linkAirScheme(q('air=nope'))).toBeUndefined()
    expect(linkAirScheme(q(''))).toBeUndefined()
  })
  it('the live game always rides the current one unless a link names another', () => {
    const s = store()
    writeAirScheme('trick', s)
    expect(readAirScheme(q(''), false, s)).toBe('classic')
    expect(readAirScheme(q('air=hold'), false, s)).toBe('hold')
    expect(airPickerOn(q(''), false)).toBe(false)
    expect(airPickerOn(q('air=hold'), false)).toBe(true)
  })
  it('a test build remembers the pick, and a link wins over it', () => {
    const s = store()
    expect(readAirScheme(q(''), true, s)).toBe('classic')
    writeAirScheme('hold', s)
    expect(readAirScheme(q(''), true, s)).toBe('hold')
    expect(readAirScheme(q('air=c'), true, s)).toBe('trick')
    expect(airPickerOn(q(''), true)).toBe(true)
  })
  it('every scheme says how to ride it', () => {
    expect(AIR_SCHEMES.map((x) => x.id)).toEqual(['classic', 'hold', 'trick'])
    for (const scheme of AIR_SCHEMES) expect(scheme.how.length).toBeGreaterThan(1)
  })
})
