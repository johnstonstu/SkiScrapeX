/**
 * The pick before dropping in: skis or snowboard, and who is riding. It sits
 * on the title screen between Free ski and the chair, with the rider standing
 * over the mountain. One press of Drop in (it has the focus) keeps last
 * time's choice. Plain DOM; styles in ui/dropIn.css.
 */
import { RIDERS, rideOf, riderOf, setRide, wearRider, type Ride, type RiderLook } from '../app/riders'
import { escapeHtml } from '../app/format'
import type { Outfit, SkiModel } from './riderPanel'
import { createRiderPreview } from './riderPreview'
import { rideIcon } from './gearWords'

export interface DropInActions {
  /** The outfit changed: redraw the rider, save it. */
  onChange: (outfit: Outfit) => void
  /** Drop in pressed. */
  go: () => void
  /** Back to the title menu. */
  back: () => void
  /** Open the full Rider & gear panel. */
  customise: () => void
}

/** Another use of the pick: Park mode's get-ready screen, between choosing a park and dropping in. */
export interface DropInMode {
  /** The small line over the heading, and the heading. */
  eyebrow: string
  title: string
  /** Markup under the rider pick (Park mode: the park's tricks, `parkTipsHtml`). */
  tips?: string
  /** An element shown under the tips (test builds: the air controls picker). */
  extra?: HTMLElement
  go: () => void
  back: () => void
}

const FREE_SKI = { eyebrow: 'Free ski · Top of Quickdraw', title: 'Who is riding?' }

const RIDES: { id: Ride; label: string; note: string }[] = [
  { id: 'skis', label: 'Skis', note: 'Two edges and a pair of poles' },
  { id: 'snowboard', label: 'Snowboard', note: 'One board, standing sideways' },
]

export function createDropIn(host: HTMLElement, outfit: Outfit, actions: DropInActions) {
  const root = document.createElement('div')
  root.className = 'dropin'
  root.innerHTML =
    '<div class="dropin-stage" aria-hidden="true"></div>' +
    '<div class="dropin-card">' +
    '<p class="eyebrow"></p>' +
    '<h2></h2>' +
    '<div class="dropin-rides" role="group" aria-label="Skis or snowboard"></div>' +
    '<div class="dropin-riders" role="group" aria-label="Rider"></div>' +
    '<p class="dropin-line" aria-live="polite"></p>' +
    '<div class="dropin-tips" hidden></div>' +
    '<div class="dropin-actions"><button type="button" class="primary go"><span>Drop in</span></button>' +
    '<button type="button" class="link custom">Rider &amp; gear</button><button type="button" class="link back">Back</button></div>' +
    '</div>'
  const stage = root.querySelector<HTMLElement>('.dropin-stage')!
  const rides = root.querySelector<HTMLElement>('.dropin-rides')!
  const riders = root.querySelector<HTMLElement>('.dropin-riders')!
  const line = root.querySelector<HTMLElement>('.dropin-line')!
  const tips = root.querySelector<HTMLElement>('.dropin-tips')!
  const go = root.querySelector<HTMLButtonElement>('.go')!
  /** Set while the pick is up for something other than Free ski. */
  let mode: DropInMode | null = null
  const back = () => (mode ?? actions).back()
  go.addEventListener('click', () => (mode ?? actions).go())
  root.querySelector('.custom')!.addEventListener('click', actions.customise)
  root.querySelector('.back')!.addEventListener('click', back)

  let preview: ReturnType<typeof createRiderPreview> | null = null
  /** The ski model to return to after trying the snowboard. */
  let lastSkis: SkiModel = outfit.model === 'snowboard' ? 'allMountain' : outfit.model
  /** The player's own look (made in Rider & gear), kept so picking a starter rider does not lose it. */
  let own: RiderLook | null = null

  const changed = () => {
    actions.onChange(outfit)
    preview?.setOutfit(outfit)
    render()
  }

  const render = () => {
    const focused = document.activeElement instanceof HTMLElement && root.contains(document.activeElement) ? document.activeElement.dataset.pick : undefined
    if (outfit.model !== 'snowboard') lastSkis = outfit.model
    const current = riderOf(outfit)
    if (!current) {
      const { model: _model, ...look } = outfit
      own = look
    }
    rides.innerHTML = ''
    for (const ride of RIDES) {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'dropin-ride'
      button.dataset.pick = `ride:${ride.id}`
      button.setAttribute('aria-pressed', String(rideOf(outfit) === ride.id))
      button.innerHTML = `${rideIcon(ride.id)}<strong>${ride.label}</strong><small>${ride.note}</small>`
      button.addEventListener('click', () => {
        setRide(outfit, ride.id, lastSkis)
        changed()
      })
      rides.append(button)
    }
    riders.innerHTML = ''
    const chip = (id: string, name: string, look: RiderLook, pressed: boolean, pick: () => void) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'dropin-rider'
      button.dataset.pick = `rider:${id}`
      button.setAttribute('aria-pressed', String(pressed))
      button.innerHTML =
        `<span class="dropin-swatch" style="--jacket:${look.jacket};--pants:${look.pants};--helmet:${look.helmet}"></span>` + `<span>${escapeHtml(name)}</span>`
      button.addEventListener('click', pick)
      riders.append(button)
    }
    for (const rider of RIDERS) {
      chip(rider.id, rider.name, rider.look, current === rider, () => {
        wearRider(outfit, rider.look)
        changed()
      })
    }
    if (own) {
      const mine = own
      chip('own', 'Your own', mine, !current, () => {
        wearRider(outfit, mine)
        changed()
      })
    }
    line.textContent = current ? current.line : 'Your own look, from Rider & gear'
    if (focused) root.querySelector<HTMLElement>(`[data-pick="${focused}"]`)?.focus()
  }

  return {
    get open() {
      return root.isConnected && host.classList.contains('picking')
    },
    /** `next`: what the pick is for, when it is not Free ski (Park mode's get-ready screen). */
    show(next: DropInMode | null = null) {
      mode = next
      root.classList.toggle('for-park', Boolean(next))
      root.querySelector('.eyebrow')!.textContent = (next ?? FREE_SKI).eyebrow
      root.querySelector('h2')!.textContent = (next ?? FREE_SKI).title
      tips.innerHTML = next?.tips ?? ''
      if (next?.extra) tips.append(next.extra)
      tips.hidden = !next?.tips && !next?.extra
      host.append(root)
      host.classList.add('picking')
      render()
      preview ??= createRiderPreview(stage, { full: true })
      preview.setOutfit(outfit)
      preview.start()
      go.focus()
    },
    /** Back pressed (Esc, B): to the title menu, or to wherever this use of the pick came from. */
    back,
    hide() {
      mode = null
      host.classList.remove('picking')
      preview?.stop()
      root.remove()
    },
    /** The outfit was changed somewhere else (Rider & gear). */
    refresh() {
      if (!root.isConnected) return
      preview?.setOutfit(outfit)
      preview?.resize()
      render()
    },
  }
}

export type DropIn = ReturnType<typeof createDropIn>
