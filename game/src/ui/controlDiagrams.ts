/**
 * Keyboard and touch drawings for the pause menu's Controls page, in the same style as the
 * controller drawing (ui/padDiagram.ts): original inline SVG with an orange line from each
 * label to what it names (Stu, 2026-11-29: "Can we do a similar thing for the keyboard and
 * maybe the touch as well?"). Keep the labels in step with player/input.ts and pauseGuide.ts.
 */

import type { KeyBindings } from '../player/keyBindings'
import { codeSwaps, swapKeyText } from './keyLabels'

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')

type Point = [number, number]
interface Label {
  /** Where the label's text starts (start/end anchored by `align`). */
  x: number
  y: number
  align: 'start' | 'middle' | 'end'
  name: string
  does: string
  /** Where the line leaves the label, then every target it points at. */
  from: Point
  to: Point[]
}

function label(l: Label): string {
  const lines = l.to.map(([x, y]) => `<line class="pd-line" x1="${l.from[0]}" y1="${l.from[1]}" x2="${x}" y2="${y}" />`).join('')
  const dots = l.to.map(([x, y]) => `<circle class="pd-dot" cx="${x}" cy="${y}" r="3" />`).join('')
  const does = l.does.split('\n').map((line, i) => `<tspan x="${l.x}" dy="${i ? 13 : 0}">${esc(line)}</tspan>`).join('')
  return `<g class="pd-callout">${lines}${dots}
    <text x="${l.x}" y="${l.y}" text-anchor="${l.align}"><tspan class="pd-name">${esc(l.name)}</tspan></text>
    <text class="pd-does" x="${l.x}" y="${l.y + 15}" text-anchor="${l.align}">${does}</text></g>`
}

// ---------- Keyboard ----------

const U = 36 // one key unit, px in the drawing
const GAP = 4
const KB_X = 30
const KB_Y = 112
/** Label rows under the keyboard. */
const R1 = 386
const R2 = 438

/** Rows of [code, cap label, width in units]. A width-only entry ('' code) is a spacer. */
const ROWS: [string, string, number][][] = [
  [['Escape', 'Esc', 1], ['', '', 0.5], ['F1', '', 1], ['F2', '', 1], ['F3', '', 1], ['F4', '', 1], ['', '', 0.4], ['F5', '', 1], ['F6', '', 1], ['F7', '', 1], ['F8', '', 1]],
  [['Backquote', '`', 1], ['Digit1', '1', 1], ['Digit2', '2', 1], ['Digit3', '3', 1], ['Digit4', '4', 1], ['Digit5', '5', 1], ['Digit6', '6', 1], ['Digit7', '7', 1], ['Digit8', '8', 1], ['Digit9', '9', 1], ['Digit0', '0', 1], ['Minus', '-', 1], ['Equal', '=', 1], ['Backspace', '⌫', 2]],
  [['Tab', 'Tab', 1.5], ['KeyQ', 'Q', 1], ['KeyW', 'W', 1], ['KeyE', 'E', 1], ['KeyR', 'R', 1], ['KeyT', 'T', 1], ['KeyY', 'Y', 1], ['KeyU', 'U', 1], ['KeyI', 'I', 1], ['KeyO', 'O', 1], ['KeyP', 'P', 1], ['BracketLeft', '[', 1], ['BracketRight', ']', 1], ['Backslash', '\\', 1.5]],
  [['CapsLock', 'Caps', 1.75], ['KeyA', 'A', 1], ['KeyS', 'S', 1], ['KeyD', 'D', 1], ['KeyF', 'F', 1], ['KeyG', 'G', 1], ['KeyH', 'H', 1], ['KeyJ', 'J', 1], ['KeyK', 'K', 1], ['KeyL', 'L', 1], ['Semicolon', ';', 1], ['Quote', "'", 1], ['Enter', 'Enter', 2.25]],
  [['ShiftLeft', 'Shift', 2.25], ['KeyZ', 'Z', 1], ['KeyX', 'X', 1], ['KeyC', 'C', 1], ['KeyV', 'V', 1], ['KeyB', 'B', 1], ['KeyN', 'N', 1], ['KeyM', 'M', 1], ['Comma', ',', 1], ['Period', '.', 1], ['Slash', '/', 1], ['ShiftRight', 'Shift', 2.75]],
  [['ControlLeft', 'Ctrl', 1.5], ['MetaLeft', '', 1.25], ['AltLeft', 'Alt', 1.25], ['Space', 'Space', 6.25], ['AltRight', 'Alt', 1.25], ['MetaRight', '', 1.25], ['ControlRight', 'Ctrl', 1.5]],
]

/** Keys that do something, by group (the colour on the cap). */
const KEY_GROUP: Record<string, string> = {
  KeyW: 'move', KeyA: 'move', KeyS: 'move', KeyD: 'move', ArrowUp: 'move', ArrowDown: 'move', ArrowLeft: 'move', ArrowRight: 'move',
  Space: 'jump', KeyJ: 'grab', ShiftLeft: 'grab', ShiftRight: 'grab', KeyK: 'grab',
  Escape: 'menu', KeyT: 'menu', KeyO: 'menu', KeyG: 'menu', KeyH: 'menu', KeyR: 'menu', Enter: 'menu',
  KeyC: 'view', KeyM: 'view', KeyB: 'view', KeyP: 'music', BracketLeft: 'music', BracketRight: 'music',
}

function keyboardLayout() {
  const keys = new Map<string, { x: number; y: number; w: number; cap: string }>()
  ROWS.forEach((row, r) => {
    let x = KB_X
    const y = KB_Y + r * (U + GAP) - (r === 0 ? 6 : 0)
    for (const [code, cap, units] of row) {
      const w = units * U + (units - 1) * GAP
      if (code) keys.set(code, { x, y, w, cap })
      x += w + GAP
    }
  })
  // The arrow keys, right of the main block, level with the bottom two rows.
  const ax = KB_X + 15 * (U + GAP) + 6
  const bottom = KB_Y + 5 * (U + GAP)
  keys.set('ArrowUp', { x: ax + U + GAP, y: bottom - U - GAP, w: U, cap: '↑' })
  keys.set('ArrowLeft', { x: ax, y: bottom, w: U, cap: '←' })
  keys.set('ArrowDown', { x: ax + U + GAP, y: bottom, w: U, cap: '↓' })
  keys.set('ArrowRight', { x: ax + 2 * (U + GAP), y: bottom, w: U, cap: '→' })
  return keys
}

/**
 * The keyboard drawing. With keys remapped in Settings, the caps light up where the controls
 * now are and each label's name and lines follow them (the labels stay where they are).
 */
export function keyboardDiagram(bindings: KeyBindings = {}): string {
  const keys = keyboardLayout()
  const swaps = codeSwaps(bindings)
  const groups: Record<string, string> = { ...KEY_GROUP }
  for (const code of swaps.keys()) delete groups[code]
  for (const [from, to] of swaps) if (to && KEY_GROUP[from]) groups[to] = KEY_GROUP[from]
  /** Where a default key's job is now: its own code, the key it moved to, or nowhere. */
  const moved = (code: string): string | null => (swaps.has(code) ? swaps.get(code)! : code)
  const c = (code: string): Point => {
    const k = keys.get(code)!
    return [k.x + k.w / 2, k.y + U / 2]
  }
  const top = (code: string): Point => [c(code)[0], keys.get(code)!.y + 3]
  const under = (code: string): Point => [c(code)[0], keys.get(code)!.y + U - 3]
  const caps = [...keys.entries()].map(([code, k]) => {
    const group = groups[code]
    return `<rect class="kb-key${group ? ` kb-used kb-${group}` : ''}" x="${k.x}" y="${k.y}" width="${k.w}" height="${U}" rx="6" />` +
      (k.cap ? `<text class="kb-cap${group ? ' kb-cap-used' : ''}" x="${k.x + k.w / 2}" y="${k.y + U / 2 + 4}">${esc(k.cap)}</text>` : '')
  }).join('')
  /** Points at each key, after any remap; a job moved off the drawn keys (the number pad, say) gets no line. */
  const at = (side: (code: string) => Point, codes: string[]): Point[] =>
    [...new Set(codes.map(moved))].filter((code): code is string => code !== null && keys.has(code)).map(side)
  const name = (text: string) => swapKeyText(text, bindings)
  const labels: Label[] = [
    // Above the keyboard: keys in the top rows.
    { x: 8, y: 22, align: 'start', name: 'Esc', does: 'Pause', from: [24, 50], to: [top('Escape')] },
    { x: 104, y: 22, align: 'start', name: name('R'), does: 'Restart the run', from: [150, 50], to: at(top, ['KeyR']) },
    { x: 246, y: 22, align: 'start', name: 'T · O · G · H', does: 'Runs & parks · rider · settings · challenges', from: [290, 50], to: [top('KeyT'), top('KeyO')] },
    { x: 556, y: 22, align: 'start', name: 'P · [ ]', does: 'Music player · songs', from: [576, 50], to: [top('KeyP'), top('BracketRight')] },
    // Below the keyboard, two rows of labels, each line rising from the label to its keys.
    { x: 8, y: R1, align: 'start', name: name('Shift'), does: 'Left-hand grab', from: [30, R1 - 14], to: at(under, ['ShiftLeft']) },
    { x: 160, y: R1, align: 'start', name: name('C · M · B'), does: 'Camera · map · marker', from: [200, R1 - 14], to: at(under, ['KeyC', 'KeyB', 'KeyM']) },
    { x: 380, y: R1, align: 'start', name: name('J · K'), does: 'Left-hand · right-hand grab', from: [396, R1 - 14], to: at(under, ['KeyJ', 'KeyK']) },
    { x: 574, y: R1, align: 'start', name: 'Enter', does: 'Skip a lift ride', from: [590, R1 - 14], to: [under('Enter')] },
    { x: 8, y: R2, align: 'start', name: name('W A S D'), does: `Steer · ${name('W')} tuck · ${name('S')} brake\nIn the air: spin and flip`, from: [130, R2 - 14], to: at(under, ['KeyA', 'KeyS', 'KeyD', ...(swaps.has('KeyW') ? ['KeyW'] : [])]) },
    { x: 270, y: R2, align: 'start', name: name('Space'), does: 'Crouch, release to jump', from: [c('Space')[0], R2 - 14], to: at(under, ['Space']) },
    { x: 574, y: R2, align: 'start', name: name('↑ ↓ ← →'), does: `Same as ${name('W A S D')}`, from: [c('ArrowDown')[0], R2 - 14], to: at(under, ['ArrowDown', ...['ArrowUp', 'ArrowLeft', 'ArrowRight'].filter((code) => swaps.has(code))]) },
  ]
  return `<svg class="pad-diagram kb-diagram" viewBox="0 0 760 476" role="img" aria-label="Keyboard layout: ${labels.map((l) => `${l.name}, ${l.does.replace('\n', ' ')}`).join('; ')}">
  <rect class="kb-body" x="${KB_X - 12}" y="${KB_Y - 18}" width="${15 * (U + GAP) + 6 + 3 * (U + GAP) + 20}" height="${6 * (U + GAP) + 18}" rx="14" />
  ${caps}
  ${labels.map(label).join('')}
</svg>`
}

// ---------- Touch ----------

/** The touch layout's parts, in phone units (see touchDiagram), with what each does. */
const TOUCH_PARTS: { n: number; at: Point; name: string; does: string }[] = [
  { n: 1, at: [248, 238], name: 'Steering side', does: 'Press anywhere for a stick that follows your thumb: steer, up to tuck, down to brake. In the air it spins and flips.' },
  { n: 2, at: [596, 268], name: 'Jump', does: 'Hold to crouch, let go to jump. Slide your thumb straight onto a grab. On a lift it is Skip.' },
  { n: 3, at: [575, 230], name: 'Grabs, in the air', does: 'L left hand, R right hand, the gap between them both. Add up or down on the stick for a different grab.' },
  { n: 4, at: [585, 82], name: 'Pause and ⚑', does: 'Pause has menus and runs. Tap ⚑ to go back to your marker, hold it to drop one.' },
]

const PHONE = `
  <rect class="ph-body" x="160" y="52" width="480" height="270" rx="34" />
  <rect class="ph-screen" x="178" y="66" width="444" height="242" rx="18" />
  <path class="ph-slope" d="M178,190 C280,170 400,210 622,160 L622,290 Q622,308 604,308 L196,308 Q178,308 178,290 Z" />
  <rect class="ph-zone" x="178" y="110" width="275" height="198" rx="0" />
  <circle class="ph-base" cx="248" cy="238" r="34" />
  <circle class="ph-thumb" cx="262" cy="232" r="15" />
  <circle class="ph-hold" cx="600" cy="82" r="9" />
  <circle class="ph-hold" cx="570" cy="82" r="9" /><text class="ph-flag" x="570" y="86">⚑</text>
  <circle class="ph-hold" cx="593" cy="206" r="14" /><text class="ph-word" x="593" y="209">R</text>
  <circle class="ph-hold" cx="552" cy="252" r="14" /><text class="ph-word" x="552" y="255">L</text>
  <circle class="ph-hold" cx="596" cy="268" r="19" /><text class="ph-word" x="596" y="271">JUMP</text>`

/**
 * Narrow screens (a phone held upright): the wide drawing's labels would be too small to read,
 * so the phone is drawn alone with numbers, and a list underneath says what each does.
 */
export function touchDiagramCompact(): string {
  const badges = TOUCH_PARTS.map(({ n, at: [x, y] }) => {
    const bx = n === 1 ? x + 54 : n === 4 ? x - 46 : x - 64
    const by = n === 4 ? y + 34 : y
    return `<line class="pd-line" x1="${bx}" y1="${by}" x2="${x}" y2="${y}" /><circle class="ph-badge" cx="${bx}" cy="${by}" r="12" /><text class="ph-badge-n" x="${bx}" y="${by + 4.5}">${n}</text>`
  }).join('')
  return `<svg class="pad-diagram touch-diagram touch-compact" viewBox="150 44 500 288" role="img" aria-label="Touch layout">${PHONE}${badges}</svg>
  <ol class="touch-legend">${TOUCH_PARTS.map(({ name, does }) => `<li><span><b>${esc(name)}</b> ${esc(does)}</span></li>`).join('')}</ol>`
}

export function touchDiagram(): string {
  // A phone on its side, the game's touch layer drawn where ui/touch.css puts it (steer zone: the
  // left 62% below the top row; Jump in the corner, the grabs round it, the marker beside Pause).
  // Drawn in phone units, then scaled to leave room for labels.
  const K = 0.88
  const TX = 4
  const TY = 34
  const t = (x: number, y: number): Point => [Math.round(x * K + TX), Math.round(y * K + TY)]
  const right = (y: number, name: string, does: string, at: Point[]): Label => ({ x: 590, y, align: 'start', name, does, from: [584, y - 4], to: at })
  const labels: Label[] = [
    { x: 18, y: 20, align: 'start', name: 'Steering side', does: 'Press anywhere for a stick: steer · ↑ tuck · ↓ brake · in the air, spin and flip', from: [120, 46], to: [t(248, 238)] },
    right(64, 'Pause · ⚑', 'Menus · tap ⚑: back to your marker,\nhold ⚑: drop one', [t(600, 82), t(570, 82)]),
    right(150, 'Grabs (in the air)', 'L left hand · R right hand ·\nthe gap: both · + stick picks it', [t(593, 206), t(552, 252)]),
    right(236, 'Jump', 'Hold to crouch, let go to jump ·\nslide onto a grab · Skip on lifts', [t(596, 268)]),
  ]
  return `<svg class="pad-diagram touch-diagram" viewBox="0 0 760 340" role="img" aria-label="Touch layout: ${labels.map((l) => `${l.name}, ${l.does.replace(/\n/g, ' ')}`).join('; ')}">
  <g transform="translate(${TX} ${TY}) scale(${K})">${PHONE}
  </g>
  ${labels.map(label).join('')}
</svg>`
}
