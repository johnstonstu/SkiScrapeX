import { describe, expect, it } from 'vitest'
import { forInput, key, padFamily, padKey } from '../src/ui/prompts'

describe('button prompts', () => {
  it('writes a keyboard cap and a controller cap for the same action', () => {
    const html = key('Esc', 'b')
    expect(html).toContain('<kbd class="for-keys">Esc</kbd>')
    expect(html).toContain('<kbd class="for-pad" data-btn="b"></kbd>')
  })

  it('leaves a keyboard-only action without a controller cap', () => {
    expect(key('R')).toBe('<kbd class="for-keys">R</kbd>')
    expect(padKey('start')).toBe('<kbd class="for-pad" data-btn="start"></kbd>')
  })

  it('wraps one wording per input', () => {
    expect(forInput({ keys: 'Click', touch: 'Tap' })).toBe('<span class="for-keys">Click</span><span class="for-touch">Tap</span>')
  })

  it('names PlayStation pads from the id browsers report', () => {
    expect(padFamily('054c-0ce6-DualSense Wireless Controller')).toBe('ps')
    expect(padFamily('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)')).toBe('ps')
    expect(padFamily('Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)')).toBe('xbox')
    expect(padFamily('045e-028e-Microsoft X-Box 360 pad')).toBe('xbox')
    expect(padFamily('')).toBe('xbox')
  })
})
