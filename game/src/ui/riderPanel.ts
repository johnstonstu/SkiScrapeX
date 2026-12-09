import { SKI_GRAPHICS, type SkiGraphic } from '../render/rider/skierView'
import { KEYS, readJson, writeJson } from '../app/storage'
import { createRiderPreview } from './riderPreview'
import { showsHair, type GloveStyle, type Headwear, type JacketStyle, type PantsStyle } from '../render/rider/riderSkin'
import { DEFAULT_HAIR, HAIR_COLOURS } from '../render/rider/skierModel'
import { GARMENT_PRINTS, PRINT_LABELS, type GarmentPrint } from '../render/rider/garmentPrints'
import { RIDERS, rideOf, riderOf, setRide, wearRider, type Ride, type RiderLook } from '../app/riders'
import { escapeHtml } from '../app/format'
import { colourName, gearWords, headwearColourLabel, rideIcon, ridingLine } from './gearWords'
import { padKey } from './prompts'

/** Rider customization: colours, kit and ski model. */
export type SkiModel = 'allMountain' | 'park' | 'powder' | 'snowboard' | 'straight'

export interface Outfit {
  jacket: string
  pants: string
  helmet: string
  skis: string
  /** Neck gaiter colour. */
  gaiter: string
  model: SkiModel
  jacketStyle: JacketStyle
  pantsStyle: PantsStyle
  gloves: GloveStyle
  headwear: Headwear
  jacketAccent: string
  skiGraphic: SkiGraphic
  skiAccent: string
  backpack: boolean
  /** Printed jacket fabric; plain when unset. */
  print?: GarmentPrint
  /** Hair colour under soft hats; dark brown when unset. */
  hair?: string
}

/** `board`: a snowboard, whose grabs the sim names for a board (an Indy, a Stalefish). */
export const SKI_MODELS: Record<SkiModel, { label: string; note: string; sidecutRadius: number; floatScale: number; board?: boolean }> = {
  allMountain: { label: 'All-mountain', note: '14 m sidecut, quick to carve', sidecutRadius: 14, floatScale: 1 },
  park: { label: 'Park twin', note: '18 m sidecut, loose and playful', sidecutRadius: 18, floatScale: 1.05 },
  powder: { label: 'Powder', note: '22 m sidecut, floats in deep snow', sidecutRadius: 22, floatScale: 1.45 },
  snowboard: { label: 'Snowboard', note: '8 m sidecut, quick edge to edge, surfs powder', sidecutRadius: 8, floatScale: 1.35, board: true },
  // The Shoot the Chute skis: Eric Pehota was clocked at 151 km/h on 225 cm Atomics.
  straight: { label: '225 straights', note: '40 m sidecut, built to point down the Chute', sidecutRadius: 40, floatScale: 1.1 },
}

/** Ski models that are rewards, by unlock id. */
const REWARD_MODELS: Partial<Record<SkiModel, string>> = { straight: 'model:straight' }

/** Reward kits: a whole look in one press, made from the parts every rider has plus the reward colours. */
export const KITS: { unlock: string; label: string; look: Partial<Outfit> }[] = [
  { unlock: 'kit:parkrat', label: 'Park Rat', look: { jacket: '#7b3fbf', jacketAccent: '#1b1f24', pants: '#8a6243', helmet: '#1b1f24', gaiter: '#f2b705', jacketStyle: 'parkrat', pantsStyle: 'baggy', gloves: 'pipe', headwear: 'beanie', backpack: false } },
  { unlock: 'kit:race', label: 'Ski Club race', look: { jacket: '#d42a2f', jacketAccent: '#f2f5f8', pants: '#d42a2f', helmet: '#f2f5f8', gaiter: '#1b1f24', jacketStyle: 'racer', pantsStyle: 'race', gloves: 'glove', headwear: 'helmet', backpack: false } },
  { unlock: 'kit:patrol', label: 'Patrol', look: { jacket: '#d42a2f', jacketAccent: '#f2f5f8', pants: '#1b1f24', helmet: '#d42a2f', gaiter: '#1b1f24', jacketStyle: 'shell', pantsStyle: 'slim', gloves: 'glove', headwear: 'helmet', backpack: true } },
  // Trevor Petersen raced Shoot the Chute in a Stanfield's one-piece.
  { unlock: 'kit:stanfields', label: "Stanfield's", look: { jacket: '#e8e0cf', jacketAccent: '#e8e0cf', pants: '#e8e0cf', helmet: '#d42a2f', gaiter: '#e8e0cf', jacketStyle: 'hoodie', pantsStyle: 'slim', gloves: 'mitt', headwear: 'beanie', backpack: false } },
  { unlock: 'kit:goldrush', label: 'Gold Rush', look: { jacket: '#d4a72c', jacketAccent: '#1b1f24', pants: '#1b1f24', helmet: '#d4a72c', gaiter: '#d4a72c', skis: '#d4a72c', skiAccent: '#1b1f24', jacketStyle: 'puffer', pantsStyle: 'baggy', gloves: 'mitt', headwear: 'helmet', backpack: false } },
]

export type SkiModelSpec = (typeof SKI_MODELS)[SkiModel]

/** Reward colours, shown locked until earned. */
export const REWARD_COLOURS: { colour: string; unlock: string; label: string }[] = [
  { colour: '#d4a72c', unlock: 'colour:gold', label: 'Gold' },
  { colour: '#b8c2cc', unlock: 'colour:chrome', label: 'Chrome' },
  { colour: '#ff4f14', unlock: 'colour:apex', label: 'Apex orange' },
  { colour: '#d7ff3a', unlock: 'colour:hivis', label: 'Hi-vis' },
  { colour: '#ffb3d1', unlock: 'colour:powder', label: 'Powder pink' },
]
const REWARD_GRAPHICS: Record<string, string> = { topo: 'graphic:topo', nugget: 'graphic:nugget' }

export const PALETTE = ['#d42a2f', '#f2b705', '#2f7fe0', '#2e9e4a', '#7b3fbf', '#ff7a2a', '#1b1f24', '#f2f5f8', '#27313f', '#8a6243', '#e85d9b', '#3fc7c7']

export const DEFAULT_OUTFIT: Outfit = { jacket: '#d42a2f', pants: '#27313f', helmet: '#f2f5f8', skis: '#f2b705', gaiter: '#59606b', model: 'allMountain', jacketStyle: 'shell', pantsStyle: 'baggy', gloves: 'mitt', headwear: 'helmet', jacketAccent: '#8f1c20', skiGraphic: 'stripes', skiAccent: '#1b1f24', backpack: false, print: 'none' }

export function readOutfit(): Outfit {
  // Saves from before 0.9.20 have `fit` (baggy or slim) instead of garment styles.
  const saved = readJson<Partial<Outfit> & { fit?: 'baggy' | 'slim' }>(KEYS.outfit, {})
  const outfit: Outfit & { fit?: string } = { ...DEFAULT_OUTFIT, ...saved }
  if (!saved.pantsStyle && saved.fit === 'slim') outfit.pantsStyle = 'slim'
  if (outfit.print && !GARMENT_PRINTS.includes(outfit.print)) outfit.print = 'none'
  delete outfit.fit
  return outfit
}

export function writeOutfit(outfit: Outfit): void {
  writeJson(KEYS.outfit, outfit)
}

const RIDES: { id: Ride; label: string; note: string }[] = [
  { id: 'skis', label: 'Skis', note: 'Two edges and a pair of poles' },
  { id: 'snowboard', label: 'Snowboard', note: 'One board, standing sideways' },
]

type ColourKey = 'jacket' | 'jacketAccent' | 'pants' | 'helmet' | 'gaiter' | 'skis' | 'skiAccent' | 'hair'

/**
 * Builds the style panel; calls `onChange` with the new outfit after every pick.
 *
 * Top to bottom: skis or snowboard first (the one choice that changes how the
 * game plays), whole looks, then one section per part of the rider with its
 * style and its colours together. Sections are `data-nav-group`s, so LB and RB
 * jump between them, and the chips above the list do the same for a finger.
 */
export function createStylePanel(
  panel: HTMLElement,
  outfit: Outfit,
  onChange: (outfit: Outfit) => void,
  unlocked: () => Set<string> = () => new Set(),
  hint: (id: string) => string = () => '',
): { refresh(): void; setVisible(on: boolean): void } {
  let preview: ReturnType<typeof createRiderPreview> | null = null
  let controls: HTMLElement | null = null
  let caption: HTMLElement | null = null
  /** The ski model to return to after trying the snowboard. */
  let lastSkis: SkiModel = outfit.model === 'snowboard' ? 'allMountain' : outfit.model
  /** The player's own look, kept so trying a starter rider or a kit does not lose it. */
  let own: RiderLook | null = null

  const ensurePreview = () => {
    if (preview) return preview
    const stage = panel.querySelector<HTMLElement>('.rider-stage')
    if (!stage) return null
    preview = createRiderPreview(stage, { turn: true })
    preview.setOutfit(outfit)
    return preview
  }

  const ensureShell = () => {
    if (controls) return
    panel.innerHTML =
      '<header><div><h2>Rider &amp; gear</h2><p class="menu-lead for-not-pad">Pick skis or a snowboard, then dress the rider.</p>' +
      `<p class="menu-lead prompt-row for-pad"><span>${padKey('dpad')} Choose</span><span>${padKey('a')} Pick</span><span>${padKey('lb')}${padKey('rb')} Jump a section</span></p></div>` +
      '<button type="button" class="close" aria-label="Close"><kbd class="for-keys">Esc</kbd><kbd class="for-pad" data-btn="b"></kbd><span>Back</span></button></header>' +
      '<div class="menu-layout rider-layout"><div class="rider-stage"><p class="rider-caption" aria-live="polite"></p><p class="rider-turn-tip" aria-hidden="true">Drag to turn</p></div>' +
      '<div class="style-controls menu-side"></div></div>'
    panel.querySelector('.close')!.addEventListener('click', () => {
      panel.hidden = true
      preview?.stop()
    })
    controls = panel.querySelector('.style-controls')
    caption = panel.querySelector('.rider-caption')
  }

  const render = () => {
    ensureShell()
    const earned = unlocked()
    const host = controls!
    // Rebuilding empties the list, which would throw the scroll back to the top and drop the focus: keep both.
    const scrollTop = host.scrollTop
    const focused = document.activeElement instanceof HTMLElement && host.contains(document.activeElement) ? document.activeElement.dataset.pick : undefined
    const ride = rideOf(outfit)
    if (outfit.model !== 'snowboard') lastSkis = outfit.model
    const current = riderOf(outfit)
    if (!current) {
      const { model: _model, ...look } = outfit
      own = look
    }
    const words = gearWords(ride)
    host.innerHTML = ''
    const pick = (change: () => void) => () => {
      change()
      onChange(outfit)
      render()
    }

    const tabs = document.createElement('nav')
    tabs.className = 'style-tabs chips'
    tabs.setAttribute('aria-label', 'Sections')
    host.append(tabs)
    const section = (id: string, title: string, tab = title) => {
      const block = document.createElement('section')
      block.className = 'style-section'
      block.dataset.section = id
      block.setAttribute('data-nav-group', '')
      block.innerHTML = `<h3>${title}</h3>`
      host.append(block)
      const jump = document.createElement('button')
      jump.type = 'button'
      jump.textContent = tab
      jump.dataset.pick = `tab:${id}`
      jump.addEventListener('click', () => block.scrollIntoView({ block: 'start', behavior: 'smooth' }))
      tabs.append(jump)
      return block
    }
    const row = (into: HTMLElement, title: string, className: string) => {
      const el = document.createElement('div')
      el.className = `style-row ${className}`
      el.setAttribute('role', 'group')
      el.setAttribute('aria-label', title)
      el.innerHTML = `<span>${title}</span>`
      into.append(el)
      return el
    }
    const note = (into: HTMLElement, text: string) => {
      const p = document.createElement('p')
      p.className = 'style-note'
      p.textContent = text
      into.append(p)
    }
    const swatchRow = (into: HTMLElement, key: ColourKey, title: string, colours: string[] = [...PALETTE, ...REWARD_COLOURS.map((r) => r.colour)]) => {
      const el = row(into, title, '')
      const swatches = document.createElement('div')
      swatches.className = 'swatches'
      for (const colour of colours) {
        const reward = REWARD_COLOURS.find((r) => r.colour === colour)
        const name = reward?.label ?? colourName(colour)
        const swatch = document.createElement('button')
        swatch.type = 'button'
        swatch.style.background = colour
        swatch.dataset.pick = `${key}:${colour}`
        if (reward && !earned.has(reward.unlock)) {
          swatch.disabled = true
          swatch.classList.add('locked')
          swatch.title = `${reward.label}: ${hint(reward.unlock)}`
          swatches.append(swatch)
          continue
        }
        if (reward) swatch.classList.add('reward')
        swatch.title = name
        swatch.setAttribute('aria-label', `${title}: ${name}`)
        swatch.setAttribute('aria-pressed', String((outfit[key] ?? (key === 'hair' ? DEFAULT_HAIR : undefined)) === colour))
        swatch.addEventListener('click', pick(() => (outfit[key] = colour)))
        swatches.append(swatch)
      }
      el.append(swatches)
    }
    const optionRow = (into: HTMLElement, title: string, key: keyof Outfit, options: [string, string][], rewards: Record<string, string> = {}) => {
      const el = row(into, title, 'models segmented')
      for (const [value, label] of options) {
        const button = document.createElement('button')
        button.type = 'button'
        button.className = 'model'
        button.dataset.pick = `${key}:${value}`
        button.setAttribute('aria-pressed', String(String(outfit[key] ?? 'none') === value))
        button.innerHTML = `<strong>${label}</strong>`
        const reward = rewards[value]
        if (reward && !earned.has(reward)) {
          button.disabled = true
          button.classList.add('locked')
          button.innerHTML = `<strong>${label}</strong><small>${hint(reward)}</small>`
        } else {
          button.addEventListener('click', pick(() => ((outfit as unknown as Record<string, string | boolean>)[key] = value === 'true' ? true : value === 'false' ? false : value)))
        }
        el.append(button)
      }
    }

    // ---- Skis or snowboard -------------------------------------------------
    const rideBlock = section('ride', 'Skis or snowboard', 'Ride')
    const rides = document.createElement('div')
    rides.className = 'ride-cards'
    rides.setAttribute('role', 'group')
    rides.setAttribute('aria-label', 'Skis or snowboard')
    for (const option of RIDES) {
      const on = ride === option.id
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'ride-card'
      button.dataset.pick = `ride:${option.id}`
      if (option.id === 'skis') button.setAttribute('data-nav-start', '')
      button.setAttribute('aria-pressed', String(on))
      button.innerHTML = `${rideIcon(option.id)}<strong>${option.label}</strong><small>${option.note}</small><em class="ride-on">${on ? 'Riding' : 'Switch'}</em>`
      button.addEventListener('click', pick(() => setRide(outfit, option.id, lastSkis)))
      rides.append(button)
    }
    rideBlock.append(rides)
    if (ride === 'skis') {
      const models = row(rideBlock, 'Ski shape', 'models')
      for (const [id, model] of Object.entries(SKI_MODELS) as [SkiModel, SkiModelSpec][]) {
        if (id === 'snowboard') continue
        const button = document.createElement('button')
        button.type = 'button'
        button.className = 'model'
        button.dataset.pick = `model:${id}`
        button.setAttribute('aria-pressed', String(outfit.model === id))
        button.innerHTML = `<strong>${model.label}</strong><small>${model.note}</small>`
        const reward = REWARD_MODELS[id]
        if (reward && !earned.has(reward)) {
          button.disabled = true
          button.classList.add('locked')
          button.innerHTML = `<strong>${model.label}</strong><small>${hint(reward)}</small>`
        } else button.addEventListener('click', pick(() => (outfit.model = id)))
        models.append(button)
      }
    } else note(rideBlock, `One board shape for now: ${SKI_MODELS.snowboard.note}.`)

    // ---- Whole looks -------------------------------------------------------
    const looks = section('looks', 'Whole looks', 'Looks')
    const riders = row(looks, 'Riders', 'rider-chips')
    const chip = (id: string, name: string, look: RiderLook, pressed: boolean) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'dropin-rider'
      button.dataset.pick = `rider:${id}`
      button.setAttribute('aria-pressed', String(pressed))
      button.innerHTML = `<span class="dropin-swatch" style="--jacket:${look.jacket};--pants:${look.pants};--helmet:${look.helmet}"></span><span>${escapeHtml(name)}</span>`
      button.addEventListener('click', pick(() => wearRider(outfit, look)))
      riders.append(button)
    }
    for (const rider of RIDERS) chip(rider.id, rider.name, rider.look, current === rider)
    if (own) chip('own', 'Your own', own, !current)
    const kits = row(looks, 'Reward kits', 'models segmented')
    for (const kit of KITS) {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'model'
      button.dataset.pick = `kit:${kit.unlock}`
      const open = earned.has(kit.unlock)
      button.innerHTML = `<strong>${kit.label}</strong>${open ? '' : `<small>${hint(kit.unlock)}</small>`}`
      button.disabled = !open
      button.classList.toggle('locked', !open)
      button.addEventListener('click', pick(() => Object.assign(outfit, { print: 'none' }, kit.look)))
      kits.append(button)
    }

    // ---- Skis or the board -------------------------------------------------
    const gear = section('gear', words.section, ride === 'snowboard' ? 'Board' : 'Skis')
    optionRow(gear, words.graphic, 'skiGraphic', SKI_GRAPHICS.map((g) => [g, g[0].toUpperCase() + g.slice(1)] as [string, string]), REWARD_GRAPHICS)
    if (outfit.skiGraphic === 'sunset') note(gear, 'Sunset is painted art and keeps its own colours. The colours below show on the other graphics.')
    swatchRow(gear, 'skis', words.colour)
    swatchRow(gear, 'skiAccent', words.accent)

    // ---- Clothes -----------------------------------------------------------
    const jacket = section('jacket', 'Jacket')
    optionRow(jacket, 'Cut', 'jacketStyle', [['shell', 'Shell'], ['parkrat', 'Park rat'], ['racer', 'Racer'], ['hoodie', 'Hoodie'], ['puffer', 'Puffer'], ['anorak', 'Anorak'], ['onepiece', 'One-piece']])
    swatchRow(jacket, 'jacket', 'Jacket colour')
    swatchRow(jacket, 'jacketAccent', 'Panel colour')
    optionRow(jacket, 'Print', 'print', GARMENT_PRINTS.map((p) => [p, PRINT_LABELS[p]] as [string, string]))

    const pants = section('pants', 'Pants')
    optionRow(pants, 'Cut', 'pantsStyle', [['baggy', 'Baggy'], ['slim', 'Slim'], ['race', 'Race'], ['bib', 'Bib']])
    swatchRow(pants, 'pants', 'Pants colour')
    if (outfit.jacketStyle === 'onepiece') note(pants, 'The one-piece covers the legs in the jacket colour. These show again with any other jacket.')

    const head = section('head', 'Head and hands', 'Head')
    optionRow(head, 'Headwear', 'headwear', [['helmet', 'Helmet'], ['visor', 'Visor helmet'], ['beanie', 'Beanie'], ['pom', 'Pom beanie'], ['bucket', 'Bucket hat'], ['cap', 'Cap']])
    swatchRow(head, 'helmet', headwearColourLabel(outfit.headwear))
    swatchRow(head, 'gaiter', 'Neck gaiter colour')
    if (showsHair(outfit.headwear)) swatchRow(head, 'hair', 'Hair colour', HAIR_COLOURS)
    optionRow(head, 'Gloves', 'gloves', [['mitt', 'Mitts'], ['glove', 'Gloves'], ['pipe', 'Pipe gloves']])

    const extras = section('extras', 'Extras')
    optionRow(extras, 'Pack', 'backpack', [['false', 'None'], ['true', 'Backpack']])

    host.scrollTop = scrollTop
    if (focused) host.querySelector<HTMLElement>(`[data-pick="${focused}"]`)?.focus({ preventScroll: true })
    panel.dataset.ride = ride
    if (caption) caption.innerHTML = `${rideIcon(ride)}<span><small>Riding</small><strong>${ridingLine(ride, SKI_MODELS[outfit.model].label)}</strong></span>`

    if (!panel.hidden) {
      const live = ensurePreview()
      live?.setOutfit(outfit)
      live?.start()
      live?.resize()
    } else preview?.setOutfit(outfit)
  }

  render()
  return {
    refresh: render,
    setVisible(on: boolean) {
      if (on) {
        const live = ensurePreview()
        live?.setOutfit(outfit)
        live?.start()
        live?.resize()
      } else preview?.stop()
    },
  }
}
