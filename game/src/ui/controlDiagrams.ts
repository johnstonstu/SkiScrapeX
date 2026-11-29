/**
 * Keyboard and touch drawings for the pause menu's Controls page, in the same style as the
 * controller drawing (ui/padDiagram.ts): original inline SVG with an orange line from each
 * label to what it names (Stu, 2026-11-29: "Can we do a similar thing for the keyboard and
 * maybe the touch as well?"). Keep the labels in step with player/input.ts and pauseGuide.ts.
 */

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

export function keyboardDiagram(): string {
  const keys = keyboardLayout()
  const c = (code: string): Point => {
    const k = keys.get(code)!
    return [k.x + k.w / 2, k.y + U / 2]
  }
  const top = (code: string): Point => [c(code)[0], keys.get(code)!.y + 3]
  const under = (code: string): Point => [c(code)[0], keys.get(code)!.y + U - 3]
  const caps = [...keys.entries()].map(([code, k]) => {
    const group = KEY_GROUP[code]
    return `<rect class="kb-key${group ? ` kb-used kb-${group}` : ''}" x="${k.x}" y="${k.y}" width="${k.w}" height="${U}" rx="6" />` +
      (k.cap ? `<text class="kb-cap${group ? ' kb-cap-used' : ''}" x="${k.x + k.w / 2}" y="${k.y + U / 2 + 4}">${esc(k.cap)}</text>` : '')
  }).join('')
  const labels: Label[] = [
    // Above the keyboard: keys in the top rows.
    { x: 8, y: 22, align: 'start', name: 'Esc', does: 'Pause', from: [24, 50], to: [top('Escape')] },
    { x: 104, y: 22, align: 'start', name: 'R', does: 'Restart the run', from: [150, 50], to: [top('KeyR')] },
    { x: 246, y: 22, align: 'start', name: 'T · O · G · H', does: 'Runs & parks · rider · settings · challenges', from: [290, 50], to: [top('KeyT'), top('KeyO')] },
    { x: 556, y: 22, align: 'start', name: 'P · [ ]', does: 'Music player · songs', from: [576, 50], to: [top('KeyP'), top('BracketRight')] },
    // Below the keyboard, two rows of labels, each line rising from the label to its keys.
    { x: 8, y: R1, align: 'start', name: 'Shift', does: 'Left-hand grab', from: [30, R1 - 14], to: [under('ShiftLeft')] },
    { x: 160, y: R1, align: 'start', name: 'C · M · B', does: 'Camera · map · marker', from: [200, R1 - 14], to: [under('KeyC'), under('KeyB'), under('KeyM')] },
    { x: 380, y: R1, align: 'start', name: 'J · K', does: 'Left-hand · right-hand grab', from: [396, R1 - 14], to: [under('KeyJ'), under('KeyK')] },
    { x: 574, y: R1, align: 'start', name: 'Enter', does: 'Skip a lift ride', from: [590, R1 - 14], to: [under('Enter')] },
    { x: 8, y: R2, align: 'start', name: 'W A S D', does: 'Steer · W tuck · S brake\nIn the air: spin and flip', from: [130, R2 - 14], to: [under('KeyA'), under('KeyS'), under('KeyD')] },
    { x: 270, y: R2, align: 'start', name: 'Space', does: 'Crouch, release to jump', from: [c('Space')[0], R2 - 14], to: [under('Space')] },
    { x: 574, y: R2, align: 'start', name: '↑ ↓ ← →', does: 'Same as W A S D', from: [c('ArrowDown')[0], R2 - 14], to: [under('ArrowDown')] },
  ]
  return `<svg class="pad-diagram kb-diagram" viewBox="0 0 760 476" role="img" aria-label="Keyboard layout: ${labels.map((l) => `${l.name}, ${l.does.replace('\n', ' ')}`).join('; ')}">
  <rect class="kb-body" x="${KB_X - 12}" y="${KB_Y - 18}" width="${15 * (U + GAP) + 6 + 3 * (U + GAP) + 20}" height="${6 * (U + GAP) + 18}" rx="14" />
  ${caps}
  ${labels.map(label).join('')}
</svg>`
}

// ---------- Touch ----------

export function touchDiagram(): string {
  // A phone on its side, the game's touch layer drawn where hud.css puts it (steer zone: the
  // left 62% below the top quarter). Drawn in phone units, then scaled to leave room for labels.
  const K = 0.88
  const TX = 4
  const TY = 34
  const t = (x: number, y: number): Point => [Math.round(x * K + TX), Math.round(y * K + TY)]
  const right = (y: number, name: string, does: string, at: Point): Label => ({ x: 590, y, align: 'start', name, does, from: [584, y - 4], to: [at] })
  const labels: Label[] = [
    { x: 18, y: 20, align: 'start', name: 'Left of the screen', does: 'Press anywhere for a stick: steer · ↑ tuck · ↓ brake · in the air, spin and flip', from: [120, 46], to: [t(248, 228)] },
    right(78, 'Pause', 'Menus, runs and parks,\nmusic player', t(580, 80)),
    right(150, '⚑', 'Tap: back to your marker\nHold: drop a marker', t(605, 156)),
    right(222, 'Grab', 'Hold in the air;\nthe stick picks the grab', t(580, 212)),
    right(292, 'Jump', 'Hold to crouch,\nlet go to jump', t(608, 262)),
  ]
  return `<svg class="pad-diagram touch-diagram" viewBox="0 0 760 340" role="img" aria-label="Touch layout: ${labels.map((l) => `${l.name}, ${l.does.replace(/\n/g, ' ')}`).join('; ')}">
  <g transform="translate(${TX} ${TY}) scale(${K})">
  <rect class="ph-body" x="160" y="52" width="480" height="270" rx="34" />
  <rect class="ph-screen" x="178" y="66" width="444" height="242" rx="18" />
  <path class="ph-slope" d="M178,190 C280,170 400,210 622,160 L622,290 Q622,308 604,308 L196,308 Q178,308 178,290 Z" />
  <rect class="ph-zone" x="178" y="126" width="275" height="182" rx="0" />
  <circle class="ph-base" cx="248" cy="228" r="34" />
  <circle class="ph-thumb" cx="258" cy="220" r="15" />
  <rect class="ph-btn" x="548" y="72" width="64" height="16" rx="8" />
  <circle class="ph-hold" cx="594" cy="156" r="10" /><text class="ph-flag" x="594" y="160">⚑</text>
  <circle class="ph-hold" cx="562" cy="214" r="17" /><text class="ph-word" x="562" y="217">GRAB</text>
  <circle class="ph-hold" cx="590" cy="268" r="21" /><text class="ph-word" x="590" y="271">JUMP</text>
  </g>
  ${labels.map(label).join('')}
</svg>`
}
