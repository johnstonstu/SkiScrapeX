/**
 * Park mode (Stu, 2026-12-02): a main menu entry beside Free ski and Challenges.
 * Pick a park, drop in at the top, and the run ends a little past the last
 * feature with the score, the best tricks and this device's leaderboard. One
 * press goes again from the top.
 */
import { AIR_SCHEMES, type AirScheme } from '../app/airScheme'
import { escapeHtml } from '../app/format'
import type { BoardEntry } from '../app/parkBoard'
import type { TrickHighlight } from '../app/tricks'
import { MEDALS, type Medal, type MedalTargets } from '../world/challenges'
import { medalBadge, type ResultData } from './goalsPanels'
import { forInput, padKey, type PadButton } from './prompts'

export interface ParkPick {
  id: string
  name: string
  /** The layout's name ('' when the park is in its own layout) and one line on it. */
  layout: string
  info: string
  featured: boolean
  best?: number
  medal?: Medal | null
  board: readonly BoardEntry[]
  start: () => void
}

function button(label: string, onClick: () => void, className = ''): HTMLButtonElement {
  const element = document.createElement('button')
  element.type = 'button'
  element.className = className
  element.innerHTML = label
  element.addEventListener('click', onClick)
  return element
}

const points = (value: number) => `${Math.round(value).toLocaleString()} pts`
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`
const day = (at: number) => new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

/** A leaderboard as a list: place, score, gear and best trick, with the run just ridden marked. */
export function boardHtml(board: readonly BoardEntry[], mine?: number, limit = board.length): string {
  if (!board.length) return '<p class="park-board-empty">No runs yet. Yours will be the first.</p>'
  return (
    '<ol class="park-board">' +
    board
      .slice(0, limit)
      .map(
        (entry, i) =>
          `<li class="${entry.at === mine ? 'mine' : ''}"><span class="place">${i + 1}</span>` +
          `<span class="score">${Math.round(entry.score).toLocaleString()}</span>` +
          `<span class="who">${entry.gear === 'board' ? 'Board' : 'Skis'}${entry.best ? ` · ${escapeHtml(entry.best)}` : ''}</span>` +
          `<span class="when">${entry.at === mine ? 'Now' : day(entry.at)}</span></li>`,
      )
      .join('') +
    '</ol>'
  )
}

export function renderParkPicker(panel: HTMLElement, parks: readonly ParkPick[], close: () => void): void {
  panel.innerHTML =
    '<header><div><h2>Park</h2>' +
    '<p class="menu-lead">Drop in at the top and score the line. The run ends just past the last feature.</p>' +
    `<p class="menu-lead prompt-row for-pad"><span>${padKey('dpad')} Choose</span><span>${padKey('a')} Drop in</span><span>${padKey('view')} Restart from the top</span></p>` +
    '<p class="menu-lead for-keys"><kbd>R</kbd> restarts from the top at any time.</p></div>' +
    '<button type="button" class="close" aria-label="Close"><kbd class="for-keys">Esc</kbd><kbd class="for-pad" data-btn="b"></kbd><span>Back</span></button></header>'
  panel.querySelector('.close')!.addEventListener('click', close)
  const list = document.createElement('div')
  list.dataset.nav = 'list'
  const group = document.createElement('section')
  group.className = 'challenge-group park-picks'
  group.setAttribute('data-nav-group', '')
  for (const park of parks) {
    const item = button(
      `${medalBadge(park.medal)}<span class="dif park"><span class="symbol park-symbol"></span></span>` +
        `<span class="name">${escapeHtml(park.name)}${park.featured ? '<em class="park-featured">Featured</em>' : ''} <small>${park.layout ? `${escapeHtml(park.layout)} · ` : ''}${escapeHtml(park.info)}</small></span>` +
        `<span class="best">${park.best === undefined ? '' : points(park.best)}</span>` +
        `<span class="target">${park.board.length ? `${park.board.length} run${park.board.length === 1 ? '' : 's'}` : 'New'}</span>`,
      park.start,
      `challenge park-pick${park.featured ? ' featured' : ''}`,
    )
    item.setAttribute('data-nav-row', '')
    group.append(item)
    if (park.featured && park.board.length) {
      const top = document.createElement('div')
      top.className = 'park-pick-board'
      top.innerHTML = boardHtml(park.board, undefined, 3)
      group.append(top)
    }
  }
  list.append(group)
  panel.append(list)
}

interface ParkTip {
  name: string
  /** Key caps, controller buttons (`data-btn` names) and the touch buttons' names. */
  keys: string[]
  pad: PadButton[]
  touch: string[]
  tip: string
}

const PARK_TIPS: ParkTip[] = [
  { name: 'Pop', keys: ['Space'], pad: ['a'], touch: ['Jump'], tip: 'Hold to crouch on the run-in, let go at the lip.' },
  { name: 'Spin and flip', keys: ['A', 'D', 'W', 'S'], pad: ['stick'], touch: ['Stick'], tip: 'Set the trick at takeoff. Sideways spins, up or down flips. In flight, tuck to turn a little faster or extend to turn a little slower.' },
  { name: 'Grab', keys: ['J', 'K'], pad: ['lt', 'rt'], touch: ['L', 'R'], tip: 'Hold one in the air, one hand each. Up or down with it changes the grab.' },
  { name: 'Rails and boxes', keys: ['Space'], pad: ['a'], touch: ['Jump'], tip: 'Pop on and steer against the lean. Hold the spin direction as you pop off.' },
  { name: 'Back to the top', keys: ['R'], pad: ['view'], touch: ['Pause'], tip: 'Start the run again at any time.' },
]

/**
 * Park mode's get-ready screen (Stu, 2026-12-02): the park's tricks in a few lines, with the
 * keys, buttons or touch controls of whichever input was used last (ui/prompts.css shows one set).
 * `twoStick`: steer + body controls are on, which change the air and rails on a controller.
 */
export function parkTipsHtml(twoStick = false): string {
  const caps = (tip: ParkTip) =>
    tip.keys.map((cap) => `<kbd class="for-keys">${cap}</kbd>`).join('') +
    tip.pad.map((button) => button === 'stick' ? '<kbd class="for-pad" data-btn="stick" data-air-stick></kbd>' : padKey(button)).join('') +
    tip.touch.map((label) => `<kbd class="for-touch">${label}</kbd>`).join('')
  const tipText = (tip: ParkTip) => twoStick && tip.name === 'Spin and flip'
    ? forInput({ keys: tip.tip, touch: tip.tip, pad: 'In flight, use the left stick to spin and the right stick to flip.' })
    : tip.tip
  return (
    '<h3>Park tricks</h3><ul>' +
    PARK_TIPS.map((tip) => `<li><span class="caps">${caps(tip)}</span><span class="what"><strong>${tip.name}</strong> <span class="tip">${tipText(tip)}</span></span></li>`).join('') +
    '</ul>' +
    (twoStick ? '<p class="dropin-note for-pad">Steer + body controls are on: the right stick flips, presses and pops. Settings &gt; Controls turns them off.</p>' : '')
  )
}

export interface ParkResult {
  result: ResultData
  rank: number | null
  board: readonly BoardEntry[]
  /** This run's `at`, to mark it on the board. */
  at: number
  highlights: readonly TrickHighlight[]
  targets: MedalTargets | null
  /** Test builds: the air control scheme this run was ridden on, and how to change it for the next (app/airScheme.ts). */
  air?: { scheme: AirScheme; pick: (scheme: AirScheme) => void }
}

/**
 * The air controls picker (test builds): one button per scheme, the one in use marked, and how to
 * ride it underneath. Picking one changes the next run; the card stays up.
 */
export function airPicker(scheme: AirScheme, pick: (scheme: AirScheme) => void, heading = 'Air controls for the next run', compact = false): HTMLElement {
  const section = document.createElement('section')
  section.className = 'air-picker'
  const draw = (now: AirScheme) => {
    const info = AIR_SCHEMES.find((item) => item.id === now) ?? AIR_SCHEMES[0]
    section.innerHTML =
      `<h3>${escapeHtml(heading)} <small>test build</small></h3><div class="chips air-picks"></div>` +
      // The get-ready screen is short of room: the first line only there.
      `<div class="air-how">${(compact ? info.how.slice(0, 1) : info.how).map((line) => `<p>${escapeHtml(line)}</p>`).join('')}</div>`
    const row = section.querySelector('.air-picks')!
    for (const item of AIR_SCHEMES) {
      const choice = button(`<strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(item.short)}</small>`, () => {
        pick(item.id)
        draw(item.id)
        ;(section.querySelector('.air-picks .on') as HTMLButtonElement | null)?.focus()
      }, item.id === now ? 'on' : '')
      choice.setAttribute('aria-pressed', String(item.id === now))
      row.append(choice)
    }
  }
  draw(scheme)
  return section
}

/** What the place on the board means, in a line. */
function rankLine(rank: number | null, previous: number | undefined, improved: boolean, board: readonly BoardEntry[]): string {
  if (rank === 1 && improved && previous !== undefined) return `New park record! (was ${points(previous)})`
  if (rank === 1) return 'Top of the board'
  if (rank !== null) return `${ordinal(rank)} on the board`
  const last = board[board.length - 1]
  return last ? `Off the board: ${ordinal(board.length)} is ${points(last.score)}` : ''
}

export function renderParkResults(
  panel: HTMLElement,
  data: ParkResult,
  actions: { again: () => void; parks: () => void; menu: () => void },
): void {
  const { result } = data
  let next = ''
  if (!result.failed && data.targets) {
    const target: Medal | undefined = result.medal ? MEDALS[MEDALS.indexOf(result.medal) - 1] : 'bronze'
    if (target) next = `${target[0].toUpperCase()}${target.slice(1)} needs ${points(data.targets[target])}`
  }
  const time = result.lines.find(([label]) => label === 'Time')?.[1]
  const keep = new Set(['Perfect / clean landings', 'Rail and box distance', 'Best combo', 'Top speed'])
  panel.innerHTML =
    `<h2>${escapeHtml(result.title)}</h2>` +
    `<p class="result-main">${!result.failed && result.medal ? medalBadge(result.medal) : ''}<strong>${result.failed ? 'Did not finish' : points(result.value)}</strong></p>` +
    `<p class="result-compare ${data.rank === 1 ? 'improved' : ''}">${escapeHtml(result.failed ?? rankLine(data.rank, result.previous, result.improved, data.board))}${time && !result.failed ? ` · ${escapeHtml(time)}` : ''}</p>` +
    (next ? `<p class="result-next">${escapeHtml(next)}</p>` : '') +
    (data.highlights.length
      ? '<section class="park-highlights"><h3>Highlights</h3><ol>' +
        data.highlights
          .map(
            (trick) =>
              `<li><span class="trick-name">${escapeHtml(trick.name)}</span>` +
              `<span class="trick-note">${trick.sweet ? 'Sweet spot' : trick.grade === 'perfect' ? 'Perfect' : trick.grade === 'sketchy' ? 'Sketchy' : 'Clean'}${trick.multiplier > 1 ? ` · ×${trick.multiplier}` : ''}</span>` +
              `<span class="trick-points">+${trick.points.toLocaleString()}</span></li>`,
          )
          .join('') +
        '</ol></section>'
      : '<section class="park-highlights"><h3>Highlights</h3><p class="park-board-empty">No tricks landed this run.</p></section>') +
    `<section class="park-leaderboard"><h3>Leaderboard <small>this device</small></h3>${boardHtml(data.board, data.rank === null ? undefined : data.at, 5)}</section>` +
    (result.advice ? `<p class="result-advice">${escapeHtml(result.advice)}</p>` : '') +
    `<dl>${result.lines.filter(([label]) => keep.has(label)).map(([k, v]) => `<dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd>`).join('')}</dl>` +
    '<div class="result-buttons"></div>'
  const row = panel.querySelector('.result-buttons')!
  if (data.air) row.before(airPicker(data.air.scheme, data.air.pick))
  row.append(
    button(`Drop in again <kbd class="for-keys">R</kbd><kbd class="for-pad" data-btn="a"></kbd>`, actions.again, 'primary'),
    button('Parks <kbd class="for-keys">Esc</kbd><kbd class="for-pad" data-btn="b"></kbd>', actions.parks),
    button('Main menu', actions.menu),
  )
  ;(row.querySelector('.primary') as HTMLButtonElement | null)?.focus()
}

