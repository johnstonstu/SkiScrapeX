/** Title screen, challenge list and results card. Plain DOM; main.ts supplies the data and callbacks. */
import { escapeHtml, formatTime } from '../app/format'
import { UNLOCKS, medalCounts, type Progress } from '../app/progress'
import { MEDALS, type Medal, type MedalTargets } from '../world/challenges'
import { formatStoke, rankOf } from '../app/stoke'
import { goalShare, goalTarget, type Goal } from '../app/ticket'
import { padKey } from './prompts'

/** Run difficulty symbol, coloured by the existing `.easy .symbol` style rules. */
const symbol = (kind: string) =>
  kind === 'event' ? '<span class="dif event"><span class="event-symbol">🏁</span></span>' : `<span class="dif ${kind}"><span class="symbol${kind === 'park' ? ' park-symbol' : ''}"></span></span>`

const MEDAL_LABEL: Record<Medal, string> = { gold: 'Gold', silver: 'Silver', bronze: 'Bronze' }

export const medalBadge = (medal: Medal | null | undefined) =>
  medal ? `<span class="medal ${medal}" title="${MEDAL_LABEL[medal]}"></span>` : '<span class="medal none"></span>'

function button(label: string, onClick: () => void, className = ''): HTMLButtonElement {
  const element = document.createElement('button')
  element.type = 'button'
  element.className = className
  element.innerHTML = label
  element.addEventListener('click', onClick)
  return element
}

export interface Summary {
  progress: Progress
  skied: number
  runCount: number
  nuggetCount: number
}

function summaryHtml({ progress, skied, runCount, nuggetCount }: Summary): string {
  const counts = medalCounts(progress)
  const tile = (value: string, label: string) => `<span class="stat"><b>${value}</b><small>${label}</small></span>`
  const stoke = progress.stoke ?? 0
  const rank = rankOf(stoke)
  const bar = `<span class="rank-bar" role="progressbar" aria-label="Progress to the next rank" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(rank.share * 100)}"><span style="width:${Math.round(rank.share * 100)}%"></span></span>`
  return (
    `<span class="stat rank"><b>${escapeHtml(rank.rank.name)}</b>${bar}<small>${formatStoke(stoke)} Stoke${rank.next ? ` · ${formatStoke(rank.next.at - stoke)} to ${escapeHtml(rank.next.name)}` : ''}</small></span>` +
    tile(`${medalBadge('gold')}${counts.gold} ${medalBadge('silver')}${counts.silver} ${medalBadge('bronze')}${counts.bronze}`, 'Medals') +
    tile(`${skied}<em>/${runCount}</em>`, 'Runs skied') +
    tile(`${progress.nuggets.length}<em>/${nuggetCount}</em>`, 'Gold nuggets')
  )
}

/** How far along a goal is, in its own words: "312/600 m", "74/90 km/h". Empty for one-shot goals. */
function goalAmount(goal: Goal): string {
  const target = goalTarget(goal.spec)
  if (target <= 1) return ''
  const unit = goal.spec.kind === 'speed' ? ' km/h' : goal.spec.kind === 'combo' ? ' pts' : ' m'
  return `${Math.floor(goal.amount).toLocaleString()}/${target.toLocaleString()}${unit}`
}

/** Somewhere a ticket goal can be gone to from the menu: what the confirm asks, and what Go does. */
export interface GoalTrip {
  ask: string
  go: () => void
}

/**
 * The day ticket: the three goals with their progress, then the Run of the Day.
 * `trips`, by goal key: a goal with somewhere to go is a button that opens a confirm (`renderTicket` wires it).
 */
export function ticketHtml(ticket: { goals: readonly Goal[]; daily: Goal | null }, stoke: number, trips: ReadonlyMap<string, GoalTrip> = new Map()): string {
  const row = (goal: Goal, daily = false) => {
    const trip = trips.get(goal.key)
    const body =
      `<span class="goal-text">${escapeHtml(goal.text)}</span>` +
      `<span class="goal-amount">${goalAmount(goal)}</span><span class="goal-stoke">+${goal.stoke}</span>` +
      `<span class="goal-bar"><span style="width:${Math.round(goalShare(goal) * 100)}%"></span></span>`
    if (!trip) return `<li class="${daily ? 'daily' : ''}">${body}</li>`
    return (
      `<li class="can-go${daily ? ' daily' : ''}"><button type="button" class="goal-pick" data-goal="${escapeHtml(goal.key)}" aria-expanded="false">${body}</button>` +
      `<div class="goal-confirm" hidden><span>${escapeHtml(trip.ask)}</span>` +
      '<button type="button" class="primary goal-yes">Go</button><button type="button" class="goal-no">Not now</button></div></li>'
    )
  }
  const rank = rankOf(stoke)
  return (
    `<h3>Day ticket <small>${escapeHtml(rank.rank.name)} · ${formatStoke(stoke)} Stoke</small></h3>` +
    `<ul class="goals">${ticket.goals.map((goal) => row(goal)).join('')}${ticket.daily ? row(ticket.daily, true) : '<li class="daily done"><span class="goal-text">Run of the Day done. A new one tomorrow.</span></li>'}</ul>`
  )
}

/**
 * Draw the day ticket into `host` (Stu, 2026-12-02): pick a goal that has somewhere to go, its
 * challenge or the top of its run, and it asks before taking you there. `after`: markup under the list.
 */
export function renderTicket(
  host: HTMLElement,
  ticket: { goals: readonly Goal[]; daily: Goal | null },
  stoke: number,
  tripOf: (goal: Goal) => GoalTrip | null = () => null,
  after = '',
): void {
  const trips = new Map<string, GoalTrip>()
  for (const goal of [...ticket.goals, ...(ticket.daily ? [ticket.daily] : [])]) {
    const trip = tripOf(goal)
    if (trip) trips.set(goal.key, trip)
  }
  host.innerHTML = ticketHtml(ticket, stoke, trips) + after
  const picks = [...host.querySelectorAll<HTMLButtonElement>('.goal-pick')]
  const shut = (pick: HTMLButtonElement) => {
    pick.setAttribute('aria-expanded', 'false')
    ;(pick.nextElementSibling as HTMLElement).hidden = true
  }
  for (const pick of picks) {
    const confirm = pick.nextElementSibling as HTMLElement
    const trip = trips.get(pick.dataset.goal ?? '')
    if (!trip) continue
    pick.addEventListener('click', () => {
      const opening = confirm.hidden
      for (const other of picks) shut(other)
      if (!opening) return
      pick.setAttribute('aria-expanded', 'true')
      confirm.hidden = false
      confirm.querySelector<HTMLButtonElement>('.goal-yes')!.focus()
    })
    confirm.querySelector('.goal-yes')!.addEventListener('click', trip.go)
    confirm.querySelector('.goal-no')!.addEventListener('click', () => {
      shut(pick)
      pick.focus()
    })
  }
}

/** A title menu entry: a big label with a short line under it. */
const menuItem = (label: string, detail: string) => `<span><span class="mi-label">${label}</span><small>${detail}</small></span>`

export function renderTitle(
  panel: HTMLElement,
  summary: Summary | null,
  ready: boolean,
  actions: { play: () => void; learn: () => void; challenges: () => void; park?: () => void; rider: () => void; settings: () => void },
  learnFirst = false,
): void {
  panel.innerHTML =
    '<div class="title-card"><p class="title-eyebrow eyebrow">Apex Mountain Resort · Penticton, BC</p>' +
    '<h1>Ski<b>Scrape</b>x</h1>' +
    `<p class="title-status">${ready ? '' : 'Loading the mountain…'}</p>` +
    (ready ? '' : '<div class="title-progress" role="progressbar" aria-label="Loading" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span></span></div>') +
    `<nav class="title-buttons" aria-label="Main menu"></nav>` +
    `<div class="title-summary">${summary ? summaryHtml(summary) : ''}</div></div>` +
    '<p class="title-hint" aria-hidden="true"><span class="for-keys"><kbd>↑</kbd> <kbd>↓</kbd> or <kbd>Tab</kbd> choose</span><span class="for-keys"><kbd>Enter</kbd> select</span>' +
    '<span class="for-pad"><kbd data-btn="dpad"></kbd> choose</span><span class="for-pad"><kbd data-btn="a"></kbd> select</span></p>'
  const buttons = panel.querySelector('.title-buttons')!
  const returning = Boolean(summary && summary.progress.totals.runs > 0)
  // Free ski always leads: the first run off the chair teaches the controls as you go (app/hints.ts).
  // Until the tutorial has been done it sits second with a line of its own; afterwards it is a small entry at the end.
  const play = button(menuItem(returning ? 'Continue' : 'Free ski', 'Ride the Quickdraw chair up and ski anywhere on the mountain'), actions.play, 'primary')
  const learn = button(
    learnFirst ? menuItem('Learn to ski', 'A short lesson by the Magic Carpet') : '<span><span class="mi-label">Tutorial</span></span>',
    actions.learn,
    learnFirst ? '' : 'link',
  )
  // Park mode (Stu, 2026-12-02): drop in at the top of a park, score the line, go again.
  const park = actions.park ? button(menuItem('Park', 'Drop in at the top of Claim Jumper or any park and chase a score'), actions.park) : null
  const challenges = button(menuItem('Challenges', 'Apex events, slalom, park scores and nuggets'), actions.challenges)
  const rider = button(menuItem('Rider', 'Outfit, skis or snowboard'), actions.rider)
  const settings = button(menuItem('Settings', 'Graphics, camera, sound and assists'), actions.settings)
  play.disabled = challenges.disabled = learn.disabled = !ready
  if (park) park.disabled = !ready
  const modes = park ? [park, challenges] : [challenges]
  if (learnFirst) buttons.append(play, learn, ...modes, rider, settings)
  else buttons.append(play, ...modes, rider, settings, learn)
  if (ready) play.focus()
}

/** Loading message and, when `done` (0 to 1) is given, the progress bar under it. */
export function setTitleStatus(panel: HTMLElement, text: string, done?: number): void {
  const status = panel.querySelector('.title-status')
  if (status) status.textContent = text
  const bar = panel.querySelector<HTMLElement>('.title-progress')
  if (bar && done !== undefined) {
    const percent = Math.round(Math.min(1, Math.max(0, done)) * 100)
    bar.setAttribute('aria-valuenow', String(percent))
    bar.querySelector<HTMLElement>('span')!.style.width = `${percent}%`
  }
}

export interface ChallengeRow {
  id: string
  name: string
  /** Difficulty class for the run symbol, or 'park'. */
  symbol: string
  detail?: string
  /** Events: a line of history and the rules. */
  story?: string
  rules?: string
  /** undefined while the pace bot is still working. */
  targets: MedalTargets | null | undefined
  score: boolean
  /** A short pitch or unnamed cut: listed after the main rows and never suggested. */
  minor?: boolean
  start: () => void
}

/** One part of the mountain (world/areas.ts) with everything to do there. */
export interface AreaData {
  id: string
  name: string
  blurb: string
  rows: ChallengeRow[]
  runs: { name: string; symbol: string; skied: boolean }[]
  /** Every run here has been skied. */
  explored: boolean
  /** Stoke for that. */
  bonus: number
}

export interface ChallengeData {
  summary: Summary
  ticket: { goals: readonly Goal[]; daily: Goal | null }
  events: ChallengeRow[]
  areas: AreaData[]
  /** Nuggets still to find, by the run each is beside. */
  nuggetsLeft?: { near: string; count: number }[]
  unlocked: Set<string>
}

function targetText(row: ChallengeRow): string {
  if (row.targets === undefined) return 'setting times…'
  if (row.targets === null) return ''
  const value = (v: number) => (row.score ? `${v.toLocaleString()} pts` : formatTime(v))
  return `Gold ${value(row.targets.gold)}`
}

/**
 * The challenge to try next in an area: the first main row with no medal, then
 * the first without gold. Null when the area is all gold.
 */
export function nextUp(rows: readonly ChallengeRow[], medals: Record<string, Medal>): ChallengeRow | null {
  const open = rows.filter((row) => !row.minor && row.targets !== null)
  return open.find((row) => !medals[row.id]) ?? open.find((row) => medals[row.id] !== 'gold') ?? null
}

/** What the next medal on a row asks for: "Bronze 1:42.0", "Gold 12,000 pts". */
function nextMedalText(row: ChallengeRow, medal: Medal | undefined): string {
  const target: Medal = medal === 'silver' ? 'gold' : medal === 'bronze' ? 'silver' : 'bronze'
  if (!row.targets) return `Go for ${MEDAL_LABEL[target].toLowerCase()}`
  const value = row.targets[target]
  return `${MEDAL_LABEL[target]} ${row.score ? `${value.toLocaleString()} pts` : formatTime(value)}`
}

/** Phones in either orientation: the same breakpoints as menus.css. */
const SMALL_SCREEN = '(max-width: 760px), (max-height: 520px)'

export function renderChallenges(panel: HTMLElement, data: ChallengeData, progress: Progress, close: () => void, tripOf: (goal: Goal) => GoalTrip | null = () => null): void {
  panel.innerHTML =
    '<header><div><h2>Challenges</h2>' +
    '<p class="menu-lead for-keys">Apex events, then every park, slalom and timed run by area.</p>' +
    '<p class="menu-lead for-touch">Apex events, then every park, slalom and timed run by area. Tap an area to open it.</p>' +
    `<p class="menu-lead prompt-row for-pad"><span>${padKey('dpad')} Choose</span><span>${padKey('a')} Start or open</span><span>${padKey('lb')}${padKey('rb')} Jump an area</span></p></div>` +
    '<button type="button" class="close" aria-label="Close"><kbd class="for-keys">Esc</kbd><kbd class="for-pad" data-btn="b"></kbd><span>Back</span></button></header>' +
    `<div class="title-summary">${summaryHtml(data.summary)}</div>`
  panel.querySelector('.close')!.addEventListener('click', close)
  const ticket = document.createElement('section')
  ticket.className = 'challenge-group ticket'
  renderTicket(ticket, data.ticket, progress.stoke ?? 0, tripOf, '<p class="note">Goals count anywhere on the mountain, in free ski and in challenges. Finish one and another is dealt. Pick one with somewhere to go and it will take you there.</p>')
  panel.append(ticket)
  const rowButton = (row: ChallengeRow) => {
    const best = progress.bests[row.id]
    const bestText = best === undefined ? '' : row.score ? `${best.toLocaleString()} pts` : formatTime(best)
    const item = button(
      `${medalBadge(progress.medals[row.id])}${symbol(row.symbol)}` +
        `<span class="name">${escapeHtml(row.name)}${row.detail ? ` <small>${escapeHtml(row.detail)}</small>` : ''}</span>` +
        `<span class="best">${bestText}</span><span class="target">${targetText(row)}</span>`,
      row.start,
      'challenge',
    )
    item.disabled = row.targets === null
    item.setAttribute('data-nav-row', '')
    return item
  }
  // One list for the D-pad: up and down go row to row, LB and RB jump between the events and the areas.
  const list = document.createElement('div')
  list.dataset.nav = 'list'
  panel.append(list)
  if (data.events.length) {
    const block = document.createElement('section')
    block.className = 'challenge-group'
    block.setAttribute('data-nav-group', '')
    block.innerHTML = '<h3>Apex events</h3><p class="note">Races from Apex history. The course, gates and crowd appear only while you race it.</p>'
    for (const row of data.events) {
      block.append(rowButton(row))
      if (row.story || row.rules) {
        // Collapsed on small screens so the list of events fits; open elsewhere.
        const about = document.createElement('details')
        about.className = 'event-about'
        about.open = !matchMedia(SMALL_SCREEN).matches
        about.innerHTML = `<summary>About this event</summary><p>${row.story ? escapeHtml(row.story) : ''}${row.rules ? ` <strong>${escapeHtml(row.rules)}</strong>` : ''}</p>`
        block.append(about)
      }
    }
    list.append(block)
  }

  // The mountain by area. The first area with something left to do starts open.
  const mountain = document.createElement('section')
  mountain.className = 'challenge-group areas'
  mountain.innerHTML = '<h3>The mountain</h3><p class="note">Every park, slalom and timed run, by where it is on the hill. A run counts as skied once you have covered half of it.</p>'
  let opened = false
  for (const area of data.areas) {
    const medals = area.rows.filter((row) => progress.medals[row.id]).length
    const golds = area.rows.filter((row) => progress.medals[row.id] === 'gold').length
    const skied = area.runs.filter((run) => run.skied).length
    const next = nextUp(area.rows, progress.medals)
    const card = document.createElement('details')
    card.className = `area${area.explored && !next ? ' complete' : ''}`
    card.dataset.area = area.id
    card.setAttribute('data-nav-group', '')
    const done = area.rows.length + area.runs.length ? (medals + skied) / (area.rows.length + area.runs.length) : 0
    card.innerHTML =
      `<summary data-nav-row><span class="area-name">${escapeHtml(area.name)}<small>${escapeHtml(area.blurb)}</small></span>` +
      `<span class="area-count">${medalBadge(golds === area.rows.length && golds > 0 ? 'gold' : medals ? 'bronze' : null)}${medals}<em>/${area.rows.length}</em><small>medals</small></span>` +
      `<span class="area-count">${skied}<em>/${area.runs.length}</em><small>runs</small></span>` +
      `<span class="area-bar"><span style="width:${Math.round(done * 100)}%"></span></span></summary>`
    const body = document.createElement('div')
    body.className = 'area-body'
    if (next) {
      const suggest = button(
        `<span class="next-label">Next up</span>${symbol(next.symbol)}<span class="name">${escapeHtml(next.name)}${next.detail ? ` <small>${escapeHtml(next.detail)}</small>` : ''}</span>` +
          `<span class="target">${escapeHtml(nextMedalText(next, progress.medals[next.id]))}</span>`,
        next.start,
        'challenge next-up',
      )
      suggest.setAttribute('data-nav-row', '')
      body.append(suggest)
    }
    const main = area.rows.filter((row) => !row.minor)
    const minor = area.rows.filter((row) => row.minor)
    // Timed runs, then slalom, then parks, each under a small heading when the area has more than one kind.
    const kinds: [string, string][] = [['time:', 'Timed runs'], ['slalom:', 'Slalom'], ['park:', 'Park score attack']]
    const mixed = kinds.filter(([prefix]) => main.some((row) => row.id.startsWith(prefix))).length > 1
    for (const [prefix, title] of kinds) {
      const rows = main.filter((row) => row.id.startsWith(prefix))
      if (!rows.length) continue
      if (mixed) body.insertAdjacentHTML('beforeend', `<h4 class="area-sub">${title}</h4>`)
      for (const row of rows) body.append(rowButton(row))
    }
    if (minor.length) {
      const more = document.createElement('details')
      more.className = 'area-minor'
      more.innerHTML = `<summary data-nav-row>Short pitches and cuts <small>${minor.filter((row) => progress.medals[row.id]).length}/${minor.length}</small></summary>`
      for (const row of minor) more.append(rowButton(row))
      body.append(more)
    }
    const runs = document.createElement('div')
    runs.className = 'area-runs'
    runs.innerHTML =
      `<p class="area-reward${area.explored ? ' done' : ''}">${area.explored ? `Every run skied · +${area.bonus} Stoke paid` : `Ski every run here for +${area.bonus} Stoke`} <small>${skied}/${area.runs.length}</small></p>` +
      `<ul class="checklist">${area.runs.map((run) => `<li class="${run.skied ? 'done' : ''}">${symbol(run.symbol)}${escapeHtml(run.name)}</li>`).join('')}</ul>`
    body.append(runs)
    card.append(body)
    if (!opened && (next || !area.explored)) card.open = opened = true
    mountain.append(card)
  }
  list.append(mountain)
  // The menu still opens on the first challenge, not on the ticket above it.
  list.querySelector('[data-nav-row]')?.setAttribute('data-nav-start', '')

  const explorer = document.createElement('section')
  explorer.className = 'challenge-group'
  explorer.innerHTML =
    `<h3>Gold nuggets <small>${progress.nuggets.length}/${data.summary.nuggetCount}</small></h3><p class="note">Hidden just off the edges of the runs, in the trees and margins. Ski into one to pick it up.</p>` +
    (data.nuggetsLeft?.length
      ? `<p class="note nugget-hints">Still out there, beside: ${data.nuggetsLeft.map((hint) => `${escapeHtml(hint.near)}${hint.count > 1 ? ` (${hint.count})` : ''}`).join(', ')}.</p>`
      : progress.nuggets.length ? '<p class="note nugget-hints">You have found every nugget.</p>' : '') +
    `<h3>Rewards</h3><ul class="rewards">${UNLOCKS.map(
      (unlock) => `<li class="${data.unlocked.has(unlock.id) ? 'done' : ''}"><strong>${unlock.label}</strong> ${data.unlocked.has(unlock.id) ? 'unlocked in Rider' : unlock.hint}</li>`,
    ).join('')}</ul>`
  panel.append(explorer)
}

export interface ResultData {
  title: string
  /** Seconds (timed) or points (score). */
  value: number
  score: boolean
  medal: Medal | null
  targets: MedalTargets | null
  previous?: number
  improved: boolean
  /** Attempt ended early (off course). */
  failed?: string
  /** One line on how to score more next time. */
  advice?: string
  lines: [string, string][]
}

export function renderResults(
  panel: HTMLElement,
  result: ResultData,
  actions: { retry?: () => void; next: () => void; nextLabel: string; challenges?: () => void },
): void {
  const value = (v: number) => (result.score ? `${Math.round(v).toLocaleString()} pts` : formatTime(v))
  let compare = ''
  if (result.failed) compare = result.failed
  else if (result.improved && result.previous !== undefined) compare = `New best! (was ${value(result.previous)})`
  else if (result.improved) compare = 'First finish'
  else if (result.previous !== undefined) compare = `Best ${value(result.previous)}`
  let next = ''
  if (!result.failed && result.targets) {
    // The next medal up: bronze from nothing, then silver, then gold.
    const target: Medal | undefined = result.medal ? MEDALS[MEDALS.indexOf(result.medal) - 1] : 'bronze'
    if (target) next = `${MEDAL_LABEL[target]} needs ${value(result.targets[target])}`
  }
  panel.innerHTML =
    `<h2>${escapeHtml(result.title)}</h2>` +
    `<p class="result-main">${!result.failed && result.medal ? medalBadge(result.medal) : ''}<strong>${result.failed ? 'Did not finish' : value(result.value)}</strong></p>` +
    `<p class="result-compare ${result.improved ? 'improved' : ''}">${escapeHtml(compare)}</p>` +
    (next ? `<p class="result-next">${escapeHtml(next)}</p>` : '') +
    (result.advice ? `<p class="result-advice">${escapeHtml(result.advice)}</p>` : '') +
    `<dl>${result.lines.map(([k, v]) => `<dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd>`).join('')}</dl>` +
    '<div class="result-buttons"></div>'
  const row = panel.querySelector('.result-buttons')!
  if (actions.retry) row.append(button('Retry <kbd>R</kbd>', actions.retry))
  row.append(button(actions.nextLabel, actions.next, 'primary'))
  if (actions.challenges) row.append(button('Challenges', actions.challenges))
  ;(row.querySelector('.primary') as HTMLButtonElement | null)?.focus()
}
