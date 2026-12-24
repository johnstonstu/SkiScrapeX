import type { MenuCommand } from '../player/gamepad'

/**
 * Menu focus for the D-pad, the left stick and the arrow keys.
 *
 * By default a press moves to the nearest control in that direction. A long
 * list can ask for more predictable steps with a few attributes:
 *
 * - `data-nav="list"` on the container: up and down go row to row.
 * - `data-nav-row` on each row's main button. Other controls after it (a
 *   park's layout buttons, say) belong to that row: right steps into them,
 *   left or up comes back, and up and down from a row skip over them.
 * - `data-nav-group` on a section of rows: LB and RB (Page Up and Page Down)
 *   jump to the first row of the previous or next section.
 * - `data-nav-start` on the control to focus when the menu opens.
 */
const focusable = (panel: HTMLElement) => [...panel.querySelectorAll<HTMLElement>(
  'button:not(:disabled), input:not(:disabled), select:not(:disabled), summary, a[href]',
)].filter((node) => node.tabIndex >= 0 && node.getClientRects().length > 0)

type Direction = 'up' | 'down' | 'left' | 'right'

/** The nearest of `choices` from `current` in a direction, or null. */
function nearest(current: HTMLElement, choices: readonly HTMLElement[], command: Direction): HTMLElement | null {
  const horizontal = command === 'left' || command === 'right'
  const sign = command === 'left' || command === 'up' ? -1 : 1
  const rect = current.getBoundingClientRect()
  let next: HTMLElement | null = null
  let best = Infinity
  for (const item of choices) {
    if (item === current) continue
    const other = item.getBoundingClientRect()
    const x = other.left + other.width / 2 - rect.left - rect.width / 2
    const y = other.top + other.height / 2 - rect.top - rect.height / 2
    const forward = (horizontal ? x : y) * sign
    if (forward < 3) continue
    const across = Math.abs(horizontal ? y : x)
    const score = forward + across * 3 + (across > forward ? 50 : 0)
    if (score >= best) continue
    next = item
    best = score
  }
  return next
}

/** Where a press goes from a control inside a `data-nav="list"`; undefined leaves it to the default. */
function listStep(list: HTMLElement, current: HTMLElement, choices: readonly HTMLElement[], command: Direction): HTMLElement | null | undefined {
  const items = choices.filter((item) => list.contains(item))
  const rows = items.filter((item) => item.hasAttribute('data-nav-row'))
  const at = items.indexOf(current)
  if (at < 0 || !rows.length) return undefined
  const isRow = current.hasAttribute('data-nav-row')
  let owner: HTMLElement | null = null
  for (let i = at; i >= 0 && !owner; i--) if (items[i].hasAttribute('data-nav-row')) owner = items[i]
  const sides: HTMLElement[] = []
  if (owner) for (let i = items.indexOf(owner) + 1; i < items.length && !items[i].hasAttribute('data-nav-row'); i++) sides.push(items[i])
  const ownerAt = owner ? rows.indexOf(owner) : -1
  const outside = () => nearest(current, choices.filter((item) => !list.contains(item)), command)
  if (command === 'up' || command === 'down') {
    if (!isRow) {
      const within = nearest(current, sides, command)
      if (within) return within
      if (command === 'up') return owner ?? outside()
    }
    const next = rows[ownerAt + (command === 'up' ? -1 : 1)]
    return next ?? outside()
  }
  if (isRow) return command === 'right' && sides.length ? nearest(current, sides, command) ?? sides[0] : outside()
  return nearest(current, sides, command) ?? (command === 'left' ? owner : null)
}

export function createMenuNavigation() {
  let panel: HTMLElement | null = null
  const arrows: Record<string, Direction> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }
  const pages: Record<string, 'prevGroup' | 'nextGroup'> = { PageUp: 'prevGroup', PageDown: 'nextGroup' }
  window.addEventListener('keydown', (event) => {
    // Arrow keys move through menus like the D-pad (sliders keep their own arrow handling).
    const arrow = arrows[event.key] ?? pages[event.key]
    if (panel && arrow && !(event.target instanceof HTMLInputElement)) {
      event.preventDefault()
      api.move(arrow)
      return
    }
    if (!panel || event.key !== 'Tab') return
    const choices = focusable(panel)
    const first = choices[0], last = choices.at(-1)
    if (!first || !last) return
    const active = document.activeElement
    if (!panel.contains(active) || active === (event.shiftKey ? first : last)) {
      event.preventDefault()
      ;(event.shiftKey ? last : first).focus()
    }
  })

  // The mouse picks what Enter and the pad act on: pointing at a title or pause item focuses it,
  // so the menu shows one marker, not one for the focus and another for the pointer.
  window.addEventListener('pointerover', (event) => {
    if (event.pointerType !== 'mouse' || !(event.target instanceof Element)) return
    const item = event.target.closest<HTMLButtonElement>('.title-buttons button, .pause-actions > button')
    if (item && !item.disabled && document.activeElement !== item) item.focus({ preventScroll: true })
  })

  /** The control a menu opens on: its marked start, else its first control below the heading. */
  const start = (within: HTMLElement) => {
    const choices = focusable(within)
    return choices.find((choice) => choice.matches('[data-nav-start]'))
      ?? choices.find((choice) => choice.matches('#btn-resume, .primary'))
      ?? choices.find((choice) => !choice.closest('header'))
      ?? choices[0]
  }

  const api = {
    sync(next: HTMLElement | null) {
      if (next === panel) return
      panel = next
      if (!panel || panel.contains(document.activeElement)) return
      start(panel)?.focus()
    },
    /** Put the focus where this menu starts (called as a side panel opens). */
    focusStart(within: HTMLElement) {
      start(within)?.focus()
    },
    move(command: Exclude<MenuCommand, 'back'>) {
      if (!panel) return
      const choices = focusable(panel)
      const current = choices.find((item) => item === document.activeElement)
      if (command === 'prevGroup' || command === 'nextGroup') {
        const groups = [...panel.querySelectorAll<HTMLElement>('[data-nav-group]')].filter((group) => group.getClientRects().length > 0)
        if (!groups.length) return
        const at = current ? groups.findIndex((group) => group.contains(current)) : -1
        const group = groups[Math.max(0, Math.min(groups.length - 1, at < 0 ? 0 : at + (command === 'nextGroup' ? 1 : -1)))]
        const row = choices.find((item) => group.contains(item) && item.hasAttribute('data-nav-row')) ?? choices.find((item) => group.contains(item))
        if (!row || row === current) return
        row.focus({ preventScroll: true })
        // Bring the section's heading into view with its first row.
        group.scrollIntoView({ block: 'start' })
        return
      }
      if (!current) {
        start(panel)?.focus()
        return
      }
      if (command === 'accept') {
        if (current instanceof HTMLInputElement && current.type === 'range') return
        current.click()
        if (!panel.hidden && !current.isConnected && !panel.contains(document.activeElement)) {
          const updated = focusable(panel)
          updated[Math.min(choices.indexOf(current), updated.length - 1)]?.focus()
        }
        return
      }
      const horizontal = command === 'left' || command === 'right'
      if (horizontal && current instanceof HTMLInputElement && current.type === 'range') {
        if (command === 'right') current.stepUp()
        else current.stepDown()
        current.dispatchEvent(new Event('input', { bubbles: true }))
        return
      }
      const list = current.closest<HTMLElement>('[data-nav="list"]')
      const step = list ? listStep(list, current, choices, command) : undefined
      const next = step === undefined ? nearest(current, choices, command) : step
      if (!next) return
      next.focus()
      next.scrollIntoView({ block: 'nearest' })
    },
  }
  return api
}
