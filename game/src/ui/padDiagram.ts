/**
 * The controller drawing on the pause menu's Controls page (Stu, 2026-11-29: "a rendering
 * of the controller ... like how a real game menu would look, with arrows pointing towards
 * the buttons"). An original, generic twin-grip pad in the usual layout (offset sticks,
 * four face buttons, bumpers and triggers), drawn as inline SVG so it stays sharp and
 * follows the menu's colours. Each callout names the button (Xbox names, or PlayStation
 * names under `body.pad-ps`) and what it does on the snow.
 */

import { usesTrickStick, type AirScheme } from '../app/airScheme'
type Side = 'left' | 'right'
interface Callout {
  /** Where the line ends on the pad. */
  at: [number, number]
  /** Label row height (y) in its column. */
  y: number
  side: Side | 'below'
  /** Below the pad: the label's x (the line drops straight down from the button). */
  x?: number
  /** Button name: Xbox style, then PlayStation style. */
  name: [string, string]
  does: string
}

/** What each button does while riding. Keep in step with player/gamepad.ts and pauseGuide.ts. */
export const PAD_CALLOUTS: Callout[] = [
  { side: 'left', y: 34, at: [262, 64], name: ['LT', 'L2'], does: 'Left-hand grab' },
  { side: 'left', y: 84, at: [258, 96], name: ['LB', 'L1'], does: 'Camera' },
  { side: 'left', y: 150, at: [292, 168], name: ['Left stick', 'Left stick'], does: 'Steer · ↑ tuck · ↓ brake\nSpin and flip at takeoff' },
  { side: 'left', y: 222, at: [318, 224], name: ['D-pad', 'D-pad'], does: '↑ marker · ↓ map\n← → skip songs' },
  { side: 'below', x: 352, y: 292, at: [362, 150], name: ['View', 'Share'], does: 'Runs & parks' },
  { side: 'right', y: 34, at: [498, 64], name: ['RT', 'R2'], does: 'Right-hand grab' },
  { side: 'right', y: 84, at: [502, 96], name: ['RB', 'R1'], does: 'Slow down and stop' },
  { side: 'right', y: 140, at: [523, 162], name: ['B', '○'], does: 'Skip a lift ride · back' },
  { side: 'right', y: 196, at: [499, 195], name: ['A', '×'], does: 'Crouch, release to jump' },
  { side: 'right', y: 250, at: [440, 226], name: ['Right stick', 'Right stick'], does: 'Click unassigned' },
  { side: 'below', x: 410, y: 292, at: [400, 150], name: ['Start', 'Options'], does: 'Pause' },
]

const LEFT_X = 214
const RIGHT_X = 546

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')

function callout(c: Callout): string {
  const [bx, by] = c.at
  if (c.side === 'below') {
    // Straight down from the button between the D-pad and the right stick, then a short tick to the label.
    const left = (c.x ?? bx) < bx
    const x = c.x ?? bx
    const anchor = left ? 'end' : 'start'
    const name = c.name[0] === c.name[1] ? esc(c.name[0]) : `<tspan class="pd-xbox">${esc(c.name[0])}</tspan><tspan class="pd-ps">${esc(c.name[1])}</tspan>`
    return `<g class="pd-callout">
    <polyline class="pd-line" points="${bx},${by} ${bx},${c.y - 4} ${x},${c.y - 4}" />
    <circle class="pd-dot" cx="${bx}" cy="${by}" r="3" />
    <text x="${x + (left ? -4 : 4)}" y="${c.y}" text-anchor="${anchor}"><tspan class="pd-name">${name}</tspan></text>
    <text class="pd-does" x="${x + (left ? -4 : 4)}" y="${c.y + 15}" text-anchor="${anchor}">${esc(c.does)}</text>
  </g>`
  }
  const x = c.side === 'left' ? LEFT_X : RIGHT_X
  const anchor = c.side === 'left' ? 'end' : 'start'
  // An elbow: level out of the label, then straight to the button.
  const elbow = c.side === 'left' ? x + 10 : x - 10
  const name = c.name[0] === c.name[1]
    ? `<tspan class="pd-name">${esc(c.name[0])}</tspan>`
    : `<tspan class="pd-name pd-xbox">${esc(c.name[0])}</tspan><tspan class="pd-name pd-ps">${esc(c.name[1])}</tspan>`
  return `<g class="pd-callout">
    <polyline class="pd-line" points="${x + (c.side === 'left' ? 6 : -6)},${c.y - 4} ${elbow},${c.y - 4} ${bx},${by}" />
    <circle class="pd-dot" cx="${bx}" cy="${by}" r="3" />
    <text x="${x}" y="${c.y - 8}" text-anchor="${anchor}">${name}</text>
    <text class="pd-does" x="${x}" y="${c.y + 8}" text-anchor="${anchor}">${c.does.split('\n').map((line, i) => `<tspan x="${x}" dy="${i ? 13 : 0}">${esc(line)}</tspan>`).join('')}</text>
  </g>`
}

/** The pad drawing with every callout, as an SVG string. */
export function padDiagram(layout: AirScheme = 'classic', body = false): string {
  const labels = PAD_CALLOUTS.map((item) => {
    if (body && item.name[0] === 'Left stick') return { ...item, does: 'Steer · ↑ tuck · ↓ brake\nSpin in the air' }
    if (body && item.name[0] === 'Right stick') return { ...item, does: 'Lean and flip' }
    if (layout === 'bumper' && item.name[0] === 'LB') return { ...item, does: 'Crouch, release to jump' }
    if (layout === 'left' && item.name[0] === 'Left stick') return { ...item, does: 'Steer · ↑ tuck · ↓ brake\nSet trick at pop · air pose\nChoose grab with ↑ or ↓' }
    if (usesTrickStick(layout) && item.name[0] === 'Left stick') return { ...item, does: 'Steer · ↑ tuck · ↓ brake\nAir posture and grab choice' }
    if (usesTrickStick(layout) && item.name[0] === 'Right stick') return { ...item, does: 'Trick at takeoff' }
    if (layout === 'hold' && item.name[0] === 'Right stick') return { ...item, does: 'Choose grab with ↑ or ↓' }
    if (layout === 'bumper' && item.name[0] === 'B') return { ...item, y: 155 }
    return item
  })
  if (layout === 'bumper') labels.push({ side: 'right', y: 119, at: [499, 140], name: ['Y', '△'], does: 'Camera' })
  const face = (cx: number, cy: number, xbox: string, ps: string, cls: string) =>
    `<circle class="pd-face ${cls}" cx="${cx}" cy="${cy}" r="11" /><text class="pd-glyph pd-xbox" x="${cx}" y="${cy + 4}">${xbox}</text><text class="pd-glyph pd-ps" x="${cx}" y="${cy + 4}">${ps}</text>`
  return `<svg class="pad-diagram" viewBox="0 0 760 330" role="img" aria-label="Controller layout: ${labels.map((c) => `${c.name[0]}, ${c.does}`).join('; ')}">
  <g class="pd-pad">
    <rect class="pd-trigger" x="240" y="52" width="48" height="26" rx="10" />
    <rect class="pd-trigger" x="472" y="52" width="48" height="26" rx="10" />
    <rect class="pd-bumper" x="232" y="88" width="72" height="16" rx="8" />
    <rect class="pd-bumper" x="456" y="88" width="72" height="16" rx="8" />
    <path class="pd-body" d="M262,104 C300,96 460,96 498,104 C540,112 566,150 578,208 C592,276 566,306 536,304 C510,302 494,272 474,252 L286,252 C266,272 250,302 224,304 C194,306 168,276 182,208 C194,150 220,112 262,104 Z" />
    <circle class="pd-well" cx="292" cy="168" r="27" />
    <circle class="pd-stick" cx="292" cy="168" r="19" />
    <circle class="pd-well" cx="440" cy="226" r="27" />
    <circle class="pd-stick" cx="440" cy="226" r="19" />
    <path class="pd-dpad" d="M310,212 h16 v-16 h12 v16 h16 v12 h-16 v16 h-12 v-16 h-16 Z" transform="translate(-14 4)" />
    <rect class="pd-small" x="352" y="144" width="20" height="11" rx="5.5" />
    <rect class="pd-small" x="390" y="144" width="20" height="11" rx="5.5" />
    <circle class="pd-home" cx="381" cy="122" r="9" />
    ${face(488, 140, 'Y', '△', 'pd-y')}
    ${face(464, 166, 'X', '□', 'pd-x')}
    ${face(512, 166, 'B', '○', 'pd-b')}
    ${face(488, 192, 'A', '×', 'pd-a')}
  </g>
  ${labels.map(callout).join('')}
</svg>`
}
