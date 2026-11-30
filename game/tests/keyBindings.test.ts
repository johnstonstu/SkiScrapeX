import { describe, expect, it } from 'vitest'
import { bindKey, cleanBindings, createKeyMap, keyName, keysFor, unbindKey } from '../src/player/keyBindings'

describe('key remapping', () => {
  it('with no remaps, every key does what it always did', () => {
    const map = createKeyMap({})
    // Second default keys arrive as the first (A is read as left either way).
    const expected: Record<string, string> = { ArrowLeft: 'ArrowLeft', KeyA: 'ArrowLeft', KeyW: 'ArrowUp', ShiftLeft: 'KeyJ', Space: 'Space', Escape: 'Escape', KeyT: 'KeyT', Digit3: 'Digit3' }
    for (const [code, read] of Object.entries(expected)) expect(map(code)).toBe(read)
  })

  it('sends a bound key as the control it was bound to and drops the key it replaced', () => {
    const bindings = bindKey({}, 'steerLeft', 1, 'KeyQ')
    expect(keysFor(bindings, 'steerLeft')).toEqual(['ArrowLeft', 'KeyQ'])
    const map = createKeyMap(bindings)
    expect(map('KeyQ')).toBe('ArrowLeft')
    expect(map('KeyA')).toBeNull()
    expect(map('ArrowLeft')).toBe('ArrowLeft')
    expect(map('KeyD')).toBe('ArrowRight')
  })

  it('moves a key off the control that had it, so one key never does two things', () => {
    const bindings = bindKey({}, 'jump', 1, 'KeyA')
    expect(keysFor(bindings, 'jump')).toEqual(['Space', 'KeyA'])
    expect(keysFor(bindings, 'steerLeft')).toEqual(['ArrowLeft'])
    const map = createKeyMap(bindings)
    expect(map('KeyA')).toBe('Space')
  })

  it('takes a menu key away from its menu when a ride control uses it', () => {
    const map = createKeyMap(bindKey({}, 'grabRight', 0, 'KeyT'))
    expect(map('KeyT')).toBe('KeyK')
    expect(map('KeyK')).toBeNull()
  })

  it('never binds the keys that open menus or go back', () => {
    expect(bindKey({}, 'jump', 0, 'Escape')).toEqual({})
    expect(bindKey({}, 'jump', 0, 'Enter')).toEqual({})
  })

  it('clears a slot and forgets bindings that are back to the defaults', () => {
    const cleared = unbindKey({}, 'tuck', 1)
    expect(keysFor(cleared, 'tuck')).toEqual(['ArrowUp'])
    expect(createKeyMap(cleared)('KeyW')).toBeNull()
    expect(bindKey(cleared, 'tuck', 1, 'KeyW')).toEqual({})
  })

  it('keeps only sensible bindings from a save', () => {
    expect(cleanBindings(null)).toEqual({})
    expect(cleanBindings([1, 2])).toEqual({})
    expect(cleanBindings({ jump: ['KeyF', 3, 'Escape', 'KeyF'], fly: ['KeyZ'], tuck: 'KeyW' })).toEqual({ jump: ['KeyF'] })
  })

  it('names keys the way they are printed', () => {
    expect(keyName('KeyQ')).toBe('Q')
    expect(keyName('ArrowLeft')).toBe('←')
    expect(keyName('ShiftLeft')).toBe('L Shift')
    expect(keyName('Digit4')).toBe('4')
  })
})
