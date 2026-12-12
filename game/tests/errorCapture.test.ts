import { describe, expect, it } from 'vitest'
import { createErrorLog, describeError, errorPlace, errorReport, fromOwnScript, hiddenBrowserError } from '../src/app/errorCapture'

describe('error capture (#56)', () => {
  it('describes errors, strings and odd rejected values', () => {
    const error = new TypeError('x is undefined')
    error.stack = 'TypeError: x is undefined\n    at tick (main.ts:10:5)\n    at step (frameLoop.ts:22:7)'
    expect(describeError(error)).toEqual({ message: 'TypeError: x is undefined', stack: 'at tick (main.ts:10:5)\nat step (frameLoop.ts:22:7)' })
    // Firefox stacks have no message line.
    const firefox = new Error('boom')
    firefox.stack = 'tick@main.ts:10:5\nstep@frameLoop.ts:22:7'
    expect(describeError(firefox)).toEqual({ message: 'boom', stack: 'tick@main.ts:10:5\nstep@frameLoop.ts:22:7' })
    expect(describeError('plain')).toEqual({ message: 'plain', stack: '' })
    expect(describeError({ code: 3 })).toEqual({ message: '{"code":3}', stack: '' })
    expect(describeError(undefined).message).toBe('undefined')
  })

  it('counts a repeated error once per message and place', () => {
    const log = createErrorLog()
    expect(log.add('boom', 'at a (x.ts:1)', 10).isNew).toBe(true)
    for (let frame = 0; frame < 120; frame++) expect(log.add('boom', 'at a (x.ts:1)', 20 + frame).isNew).toBe(false)
    expect(log.add('boom', 'at b (y.ts:2)', 500).isNew).toBe(true)
    expect(log.entries).toHaveLength(2)
    expect(log.entries[0]).toMatchObject({ count: 121, first: 10, last: 139 })
    expect(log.total).toBe(122)
  })

  it('keeps the first errors and the latest when there are too many', () => {
    const log = createErrorLog(6)
    for (let n = 0; n < 20; n++) log.add(`error ${n}`, '', n)
    expect(log.entries.map((entry) => entry.message)).toEqual(['error 0', 'error 1', 'error 2', 'error 17', 'error 18', 'error 19'])
  })

  it('ignores errors from browser extensions', () => {
    const origin = 'https://example.github.io'
    expect(fromOwnScript('https://example.github.io/SkiScrapeX/assets/index.js', origin)).toBe(true)
    expect(fromOwnScript('', origin)).toBe(true)
    expect(fromOwnScript(undefined, origin)).toBe(true)
    expect(fromOwnScript('chrome-extension://abc/content.js', origin)).toBe(false)
    expect(fromOwnScript('moz-extension://abc/content.js', origin)).toBe(false)
    expect(fromOwnScript('https://cdn.example.com/other.js', origin)).toBe(false)
  })

  it('writes a report a player can paste', () => {
    const log = createErrorLog()
    log.add('Frame: TypeError: x is undefined', 'at tick (main.ts:10:5)', 4200)
    log.add('Frame: TypeError: x is undefined', 'at tick (main.ts:10:5)', 9100)
    const report = errorReport(log.entries, { version: '0.9.79', at: '2026-11-30T12:00:00.000Z', page: '/SkiScrapeX/', agent: 'Firefox', screen: '1280x720 @1x' })
    expect(report).toContain('SkiScrapeX 0.9.79 error report')
    expect(report).toContain('[4.2 s (x2, last 9.1 s)] Frame: TypeError: x is undefined')
    expect(report).toContain('    at tick (main.ts:10:5)')
    expect(errorReport([], { version: '1', at: '', page: '', agent: '', screen: '' })).toContain('No errors recorded.')
  })

  it('skips the bare "Script error." browsers give for scripts they hide, but nothing with detail', () => {
    expect(hiddenBrowserError('Script error.', null)).toBe(true)
    expect(hiddenBrowserError('Script error', undefined)).toBe(true)
    expect(hiddenBrowserError('Script error.', new Error('Script error.'))).toBe(false)
    expect(hiddenBrowserError('TypeError: x is undefined', null)).toBe(false)
    expect(hiddenBrowserError(undefined, null)).toBe(false)
  })

  it('names the file and line of an error event without a stack', () => {
    expect(errorPlace('https://example.github.io/SkiScrapeX/assets/index-abc.js?v=1', 12, 5)).toBe('index-abc.js:12:5')
    expect(errorPlace('https://example.github.io/SkiScrapeX/assets/index-abc.js', 12)).toBe('index-abc.js:12')
    expect(errorPlace('', 0, 0)).toBe('')
  })
})
