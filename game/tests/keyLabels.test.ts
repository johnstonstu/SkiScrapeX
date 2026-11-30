import { describe, expect, it } from 'vitest'
import { bindKey, unbindKey } from '../src/player/keyBindings'
import { capSwaps, codeSwaps, swapKeyText } from '../src/ui/keyLabels'
import { keyboardDiagram } from '../src/ui/controlDiagrams'

describe('key labels follow remapped keys', () => {
  it('changes nothing with the default keys', () => {
    expect(capSwaps({})).toBeNull()
    expect(swapKeyText('Space + A / D', {})).toBe('Space + A / D')
    expect(keyboardDiagram({})).toBe(keyboardDiagram())
  })

  it('names the new key in the slot the default had', () => {
    const jumpOnF = bindKey({}, 'jump', 0, 'KeyF')
    expect(swapKeyText('Hold Space to jump', jumpOnF)).toBe('Hold F to jump')
    const leftOnQ = bindKey({}, 'steerLeft', 1, 'KeyQ')
    expect(swapKeyText('A / D · ← / →', leftOnQ)).toBe('Q / D · ← / →')
    expect(codeSwaps(leftOnQ).get('KeyA')).toBe('KeyQ')
  })

  it('says unbound when a control has no key left', () => {
    let markerOff = unbindKey({}, 'marker', 0)
    markerOff = unbindKey(markerOff, 'marker', 0)
    expect(swapKeyText('Hold B · tap B', markerOff)).toBe('Hold unbound · tap unbound')
  })

  it('leaves words and menu keys alone', () => {
    const tOnJump = bindKey({}, 'jump', 0, 'KeyT')
    expect(swapKeyText('Esc · T · O · G · H', tOnJump)).toBe('Esc · T · O · G · H')
    expect(swapKeyText('Restart or skip lift', tOnJump)).toBe('Restart or skip lift')
  })

  it('draws the remapped key lit and labelled', () => {
    const jumpOnF = bindKey({}, 'jump', 0, 'KeyF')
    const svg = keyboardDiagram(jumpOnF)
    expect(svg).toContain('<tspan class="pd-name">F</tspan>')
    expect(svg).not.toContain('<tspan class="pd-name">Space</tspan>')
    // Space is no longer a jump key; F is.
    expect(svg).toMatch(/kb-key kb-used kb-jump" x="\d+" y="\d+" width="36"/)
    expect(keyboardDiagram()).toMatch(/kb-key kb-used kb-jump" x="\d+" y="\d+" width="2\d\d"/)
  })
})
