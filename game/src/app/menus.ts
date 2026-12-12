import { LAYOUTS, type ParkSite } from '../world/park'
import type { Run } from '../world/resort'
import { escapeHtml } from './format'
import type { TrailSelection } from '../ui/trailMap'
import { key } from '../ui/prompts'

const DIFFICULTY_LABEL: Record<string, string> = {
  novice: 'Green',
  easy: 'Green',
  intermediate: 'Blue',
  advanced: 'Black',
  expert: 'Double black',
  freeride: 'Freeride',
}

/** List headings: the runs come sorted by difficulty, so each grade is a section to jump to. */
const GRADE_HEADING: Record<string, string> = {
  novice: 'Green runs',
  easy: 'Green runs',
  intermediate: 'Blue runs',
  advanced: 'Black runs',
  expert: 'Double black runs',
  freeride: 'Freeride',
}

/**
 * One button per run, coloured by difficulty, in a section per grade. Moving
 * onto a row (pointer or focus) shows it on the map; choosing it goes there.
 * The `data-nav-*` attributes are for app/menuNavigation.ts.
 */
export function buildRunMenu(list: HTMLElement, runs: Run[], onPick: (run: Run) => void, onHighlight?: (run: Run) => void): void {
  for (const old of list.querySelectorAll('.runs-group')) old.remove()
  list.dataset.nav = 'list'
  let group: HTMLElement | null = null
  let heading = ''
  for (const run of runs) {
    const title = GRADE_HEADING[run.difficulty ?? ''] ?? 'Other runs'
    if (!group || title !== heading) {
      heading = title
      group = document.createElement('div')
      group.className = 'runs-group'
      group.dataset.navGroup = ''
      group.innerHTML = `<h3>${title}</h3>`
      list.append(group)
    }
    const button = document.createElement('button')
    button.type = 'button'
    button.className = `run ${run.difficulty ?? 'unknown'}`
    button.dataset.runName = run.name
    button.dataset.navRow = ''
    button.innerHTML = `<span class="symbol"></span><span class="run-copy"><strong>${escapeHtml(run.name)}</strong><small>${DIFFICULTY_LABEL[run.difficulty ?? ''] ?? 'Ungraded'}</small></span>`
    button.addEventListener('click', () => {
      onHighlight?.(run)
      onPick(run)
    })
    button.addEventListener('pointerenter', () => onHighlight?.(run))
    button.addEventListener('focus', () => onHighlight?.(run))
    group.append(button)
  }
}

/** Mark the row the runs menu opens on: the named run, else the first run. */
export function markRunStart(list: HTMLElement, runName: string | undefined): void {
  for (const old of list.querySelectorAll('[data-nav-start]')) old.removeAttribute('data-nav-start')
  const rows = [...list.querySelectorAll<HTMLElement>('.runs-group .run')]
  ;(rows.find((row) => row.dataset.runName === runName) ?? rows[0])?.setAttribute('data-nav-start', '')
}

/** One line on each park layout, for the menus. */
export const LAYOUT_INFO: Record<string, string> = {
  jumps: 'Small to large jumps in a clean line',
  big: 'Bigger jumps with longer landings and side choices',
  jib: 'Boxes and rails for slides and presses',
  mixed: 'Rollers, jumps, boxes, and rails',
  rollers: 'Rhythm bumps and a step-down',
  progression: 'Small jumps and a wide box before a rail',
  lanes: 'Each station offers a left, centre or right feature',
  claimJumper: "Drop in off Rookie's Trail: Mega and Big tables for doubles, Pro gaps, a long rail with a side hit, and the school bus",
  prospector: 'Rails, boxes, a quarter-pipe step-over and jump lines, two or three choices at every station',
  aerial: 'Rollers into a row of tables for big, clean air',
  okanagan: 'Rollers, rails and a row of jump choices beside the T-Bar',
  nuggets: 'Small rollers, boxes and a rail by the Magic Carpet',
}

/** Park list above the runs: go to a park, or swap its layout. */
export function buildParkMenu(
  list: HTMLElement,
  sites: ParkSite[],
  onPark: (site: ParkSite) => void,
  setLayout: (site: ParkSite, layout: string) => void,
  onDemo?: () => void,
  onHighlight?: (site: ParkSite) => void,
): void {
  list.querySelector('.parks')?.remove()
  const section = document.createElement('div')
  section.className = 'parks'
  section.dataset.navGroup = ''
  list.dataset.nav = 'list'
  const layoutLabel = (id: string) => LAYOUTS.find((layout) => layout.id === id)?.label ?? id
  const render = () => {
    section.innerHTML = '<h3>Terrain parks</h3><p class="park-intro">Pick a park to ski it. Layout changes its features.</p>'
    if (onDemo) {
      const demo = document.createElement('button')
      demo.type = 'button'
      demo.className = 'run park-go'
      demo.dataset.navRow = ''
      demo.innerHTML = '<span class="symbol park-symbol"></span><span class="run-copy"><strong>Demo park</strong><small>Every feature · 2.6 km · off the map</small></span>'
      demo.addEventListener('click', onDemo)
      section.append(demo)
    }
    for (const site of sites) {
      const row = document.createElement('div')
      row.className = 'park'
      row.dataset.parkId = site.id
      const go = document.createElement('button')
      go.type = 'button'
      go.className = 'run park-go'
      go.dataset.navRow = ''
      go.innerHTML = `<span class="symbol park-symbol"></span><span class="run-copy"><strong>${escapeHtml(site.name)}</strong><small>Ski this park</small></span>`
      go.addEventListener('click', () => {
        onHighlight?.(site)
        onPark(site)
      })
      go.addEventListener('pointerenter', () => onHighlight?.(site))
      go.addEventListener('focus', () => onHighlight?.(site))
      // The layouts stay folded away until asked for, so the list is one row per park.
      const toggle = document.createElement('button')
      toggle.type = 'button'
      toggle.className = 'park-layout'
      toggle.setAttribute('aria-expanded', 'false')
      const showLayout = () => (toggle.innerHTML = `<small>Layout</small><span>${escapeHtml(layoutLabel(site.layout))}</span><i aria-hidden="true"></i>`)
      showLayout()
      const head = document.createElement('div')
      head.className = 'park-head'
      head.append(go, toggle)
      const layouts = document.createElement('div')
      layouts.className = 'layouts'
      layouts.hidden = true
      const description = document.createElement('p')
      description.className = 'layout-description'
      description.hidden = true
      description.textContent = LAYOUT_INFO[site.layout] ?? ''
      toggle.addEventListener('click', () => {
        const open = layouts.hidden
        layouts.hidden = description.hidden = !open
        toggle.setAttribute('aria-expanded', String(open))
        if (open) description.scrollIntoView({ block: 'nearest' })
      })
      for (const layout of LAYOUTS) {
        const chip = document.createElement('button')
        chip.type = 'button'
        chip.textContent = layout.label
        chip.title = LAYOUT_INFO[layout.id] ?? ''
        chip.setAttribute('aria-pressed', String(site.layout === layout.id))
        chip.addEventListener('click', () => {
          if (site.layout === layout.id) return
          setLayout(site, layout.id)
          for (const button of layouts.querySelectorAll('button')) button.setAttribute('aria-pressed', String(button === chip))
          description.textContent = LAYOUT_INFO[layout.id] ?? ''
          showLayout()
        })
        layouts.append(chip)
      }
      row.append(head, layouts, description)
      section.append(row)
    }
  }
  render()
  list.prepend(section)
}

/** Fill the trail detail card for the current map or list selection. */
export function renderTrailDetail(
  detail: HTMLElement,
  selection: TrailSelection,
  actions: {
    skiRun?: (run: Run) => void
    skiPark?: (site: ParkSite) => void
    lengthOf?: (run: Run) => number
  },
): void {
  if (!selection) {
    detail.hidden = true
    detail.innerHTML = ''
    return
  }
  detail.hidden = false
  if (selection.kind === 'run') {
    const run = selection.run
    const metres = actions.lengthOf?.(run)
    detail.innerHTML =
      `<div class="trail-detail-copy"><span class="symbol ${escapeHtml(run.difficulty ?? '')}"></span>` +
      `<div><strong>${escapeHtml(run.name)}</strong>` +
      `<p>${DIFFICULTY_LABEL[run.difficulty ?? ''] ?? 'Ungraded'}${metres ? ` · ${Math.round(metres)} m` : ''}</p></div></div>` +
      `<button type="button" class="trail-go" tabindex="-1">Ski this run ${key('Enter', 'a')}</button>`
    detail.querySelector('button')!.addEventListener('click', () => actions.skiRun?.(run))
    return
  }
  const site = selection.site
  detail.innerHTML =
    `<div class="trail-detail-copy"><span class="symbol park-symbol"></span>` +
    `<div><strong>${escapeHtml(site.name)}</strong><p>Terrain park</p></div></div>` +
    `<button type="button" class="trail-go" tabindex="-1">Ski this park ${key('Enter', 'a')}</button>`
  detail.querySelector('button')!.addEventListener('click', () => actions.skiPark?.(site))
}

export function syncTrailListSelection(list: HTMLElement, selection: TrailSelection): void {
  for (const button of list.querySelectorAll<HTMLElement>('.run')) {
    const runName = button.dataset.runName
    const park = button.closest<HTMLElement>('.park')
    const pressed =
      (selection?.kind === 'run' && runName === selection.run.name) ||
      (selection?.kind === 'park' && park?.dataset.parkId === selection.site.id && button.classList.contains('park-go'))
    button.setAttribute('aria-pressed', String(Boolean(pressed)))
    if (pressed) button.scrollIntoView({ block: 'nearest' })
  }
}
