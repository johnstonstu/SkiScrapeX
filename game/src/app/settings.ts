import { KEYS, readJson, writeJson } from './storage'
import { CONTROLS, RESERVED, SLOTS, bindKey, cleanBindings, keyName, keysFor, unbindKey, type ControlId, type KeyBindings } from '../player/keyBindings'
import { aboutHtml } from '../ui/about'
import type { ForestDetail } from '../render/scenery/forestView'
import type { DetailOptions } from '../render/terrain/terrainView'
import type { WeatherId } from '../render/weather'
import { ASSIST_DEFAULTS, isAirCamera, isPaceAssist, type AirCamera, type PaceAssist } from './assists'

export type QualityLevel = 'low' | 'medium' | 'high'

export interface Settings {
  /** `auto` is low on touch devices and high elsewhere. Applies on reload. */
  quality: 'auto' | QualityLevel
  /** `auto` is off on the Low profile and on otherwise. */
  shadows: 'auto' | 'on' | 'off'
  /** 0.6 near to 1.4 far: scales how far trees and detail reach. */
  viewDistance: number
  /** 0.5 to 1.5: how quickly keys and sticks reach full edge. */
  steering: number
  invertPitch: boolean
  /** Experimental, controller only: steer + body, the right stick is the rider's weight (player/twoStick.ts, sim/legs.ts). Off by default. */
  twoStick: boolean
  /** Touch screens: which thumb has the Jump and grab buttons. */
  touchHand: 'right' | 'left'
  /** Touch screens: size of the on-screen buttons. */
  touchSize: 'small' | 'standard' | 'large'
  /** Touch screens: short buzzes on landings, rails and crashes (Android; iPhones have no web vibration). */
  vibrate: boolean
  /** Remapped keyboard controls; a control left out keeps its default keys (player/keyBindings.ts). */
  keys: KeyBindings
  /** Menu and screen text size. */
  textSize: 'standard' | 'large' | 'larger'
  /** 0 to 1. */
  volume: number
  /**
   * Music on or off. It is always the reactive synth to start with; the radio
   * songs (`public/audio/music/`) are only on the music player, for the session.
   */
  music: boolean
  /** Synced lyrics on screen while a song with lyrics plays. */
  lyrics: boolean
  /** Which songs the radio plays when it is picked on the music player. */
  radioMix: 'all' | 'vocal' | 'instrumental'
  /** 0 to 1, on top of the Sound button. */
  musicVolume: number
  /** The rider's own grunts, breaths and shouts. */
  riderVoice: boolean
  /** Follow-camera field of view, degrees. */
  fov: number
  cameraShake: boolean
  controllerRumble: boolean
  /** Steady looks down the hill; tight turns with the skis. */
  cameraStyle: 'steady' | 'tight'
  /** How high the follow camera rides: low is close behind the rider, high looks further down onto the snow ahead. */
  cameraHeight: 'low' | 'standard' | 'high'
  /** Day conditions: snow density, fog and light. */
  weather: WeatherId
  landingRing: boolean
  /**
   * Parks: how much the speed into a jump is eased toward its sweet spot, on the run-in and at the lip
   * (app/parkPace.ts). Was half of "Landing assist" until 2026-12-06.
   */
  paceAssist: PaceAssist
  /** Spins and flips come round to a landable stop just before touchdown (`SkiEnv.assist`). The other half of the old "Landing assist". */
  spinAssist: boolean
  /** The follow camera in the air: follow the line of travel, or hold the heading it had at the takeoff. */
  airCamera: AirCamera
  /** Other skiers on the hill. */
  npcs: boolean
  /** Race events: steering toward the next gate is pulled onto the racing line. */
  raceAssist: boolean
  /** Screen while skiing. Auto is minimal on touch screens and full elsewhere. */
  hud: 'auto' | 'minimal' | 'full'
}

export const DEFAULT_SETTINGS: Settings = {
  quality: 'auto',
  shadows: 'auto',
  viewDistance: 1,
  steering: 1,
  invertPitch: false,
  twoStick: false,
  touchHand: 'right',
  touchSize: 'standard',
  vibrate: true,
  keys: {},
  textSize: 'standard',
  volume: 0.8,
  music: true,
  lyrics: true,
  radioMix: 'vocal',
  musicVolume: 0.6,
  riderVoice: true,
  fov: 58,
  cameraShake: true,
  controllerRumble: true,
  cameraStyle: 'steady',
  cameraHeight: 'standard',
  weather: 'snow',
  landingRing: true,
  paceAssist: ASSIST_DEFAULTS.paceAssist,
  spinAssist: ASSIST_DEFAULTS.spinAssist,
  airCamera: ASSIST_DEFAULTS.airCamera,
  npcs: true,
  raceAssist: true,
  hud: 'auto',
}

export function readSettings(): Settings {
  const saved = readJson<Partial<Settings>>(KEYS.settings, {})
  const settings = { ...DEFAULT_SETTINGS, ...saved }
  // The former combined switch disabled both camera shake and pad vibration.
  if (saved.controllerRumble === undefined && saved.cameraShake === false) settings.controllerRumble = false
  // Saves from before 0.8.7 stored shadows as a boolean: on becomes auto.
  const stored = settings.shadows as unknown
  if (stored === true) settings.shadows = 'auto'
  if (stored === false) settings.shadows = 'off'
  // Saves before 0.9.71 kept a music source; the music now always starts on the synth.
  delete (settings as { musicSource?: unknown }).musicSource
  if (typeof settings.lyrics !== 'boolean') settings.lyrics = DEFAULT_SETTINGS.lyrics
  if (!['all', 'vocal', 'instrumental'].includes(settings.radioMix)) settings.radioMix = DEFAULT_SETTINGS.radioMix
  if (!['low', 'standard', 'high'].includes(settings.cameraHeight)) settings.cameraHeight = DEFAULT_SETTINGS.cameraHeight
  if (typeof settings.musicVolume !== 'number' || !Number.isFinite(settings.musicVolume)) settings.musicVolume = DEFAULT_SETTINGS.musicVolume
  if (!['auto', 'minimal', 'full'].includes(settings.hud)) settings.hud = DEFAULT_SETTINGS.hud
  if (!['right', 'left'].includes(settings.touchHand)) settings.touchHand = DEFAULT_SETTINGS.touchHand
  if (!['small', 'standard', 'large'].includes(settings.touchSize)) settings.touchSize = DEFAULT_SETTINGS.touchSize
  if (typeof settings.vibrate !== 'boolean') settings.vibrate = DEFAULT_SETTINGS.vibrate
  if (!settings.weather || !['clear', 'snow', 'storm', 'flat'].includes(settings.weather)) settings.weather = 'snow'
  settings.keys = cleanBindings(settings.keys)
  // Saves before 0.9.86 had one "Landing assist": off turned off both the speed help and the spin finishing.
  const loose0 = settings as unknown as Record<string, unknown>
  if (loose0.landingAssist === false) {
    settings.paceAssist = 'off'
    settings.spinAssist = false
  }
  delete loose0.landingAssist
  if (!isPaceAssist(settings.paceAssist)) settings.paceAssist = DEFAULT_SETTINGS.paceAssist
  if (!isAirCamera(settings.airCamera)) settings.airCamera = DEFAULT_SETTINGS.airCamera
  if (!['standard', 'large', 'larger'].includes(settings.textSize)) settings.textSize = DEFAULT_SETTINGS.textSize
  // A damaged or hand-edited save: anything of the wrong type goes back to its default.
  const defaults = DEFAULT_SETTINGS as unknown as Record<string, unknown>
  const loose = settings as unknown as Record<string, unknown>
  for (const key of Object.keys(DEFAULT_SETTINGS)) {
    const want = typeof defaults[key]
    if (typeof loose[key] !== want || (want === 'number' && !Number.isFinite(loose[key]))) loose[key] = defaults[key]
  }
  for (const [key, min, max] of [['viewDistance', 0.6, 1.4], ['steering', 0.5, 1.5], ['volume', 0, 1], ['musicVolume', 0, 1], ['fov', 48, 75]] as const) {
    settings[key] = Math.min(max, Math.max(min, settings[key]))
  }
  return settings
}

/** Touch button size setting as a scale on the layout. */
export const TOUCH_SCALE: Record<Settings['touchSize'], number> = { small: 0.85, standard: 1, large: 1.18 }

/** A touch screen is here (the touch settings only show there). */
function touchScreen(): boolean {
  return typeof matchMedia === 'function' && (matchMedia('(pointer: coarse)').matches || matchMedia('(any-pointer: coarse)').matches || new URLSearchParams(location.search).has('touch'))
}

/** Root font size for the text size setting: menus and the screen are sized in rem. */
export const TEXT_SCALE: Record<Settings['textSize'], number> = { standard: 1, large: 1.15, larger: 1.3 }

/** Whether the minimal in-run screen is used: speed and pause only, everything else when it matters. */
export function minimalHud(settings: Pick<Settings, 'hud'>, touch: boolean): boolean {
  return settings.hud === 'minimal' || (settings.hud === 'auto' && touch)
}

/** Whether shadows draw, from the setting and the graphics profile. */
export function shadowsOn(settings: Settings, quality: QualityProfile): boolean {
  return settings.shadows === 'on' || (settings.shadows === 'auto' && quality.shadows)
}

/** What is written instead of the live settings (a link's values for one visit are not saved: app/assists.ts). */
let saveFilter: ((settings: Settings, changed?: keyof Settings) => Settings) | null = null
export function filterSettingsSaves(filter: (settings: Settings, changed?: keyof Settings) => Settings): void {
  saveFilter = filter
}

/** Save the settings. `changed`: the one the player just changed by hand, if any. */
export function writeSettings(settings: Settings, changed?: keyof Settings): void {
  writeJson(KEYS.settings, saveFilter ? saveFilter(settings, changed) : settings)
}

/** Everything a quality level decides at start-up. */
export interface QualityProfile {
  level: QualityLevel
  /** Other skiers on the hill. */
  npcCount: number
  pixelRatioMax: number
  antialias: boolean
  shadowMapSize: number
  /** Orthographic shadow box half-extent in metres (High reaches farther). */
  shadowRange: number
  /** Shadows when the setting is Auto. Off on Low: the shadow pass is the biggest single cost on phones. */
  shadows: boolean
  /** Close-up snow detail in the terrain shader (fine relief, worn patches, wandering edges). */
  snowDetail: boolean
  forest: ForestDetail
  apronForestDensity: number
  apronForestReach: number
  terrain: Partial<DetailOptions>
  sprayParticles: number
  snowflakes: number
  trackResolution: number
  /** Powder clouds (landings, crashes, deep turns). Each is a large transparent quad, so this is a fill-rate budget. */
  powderClouds: number
  /** Speed streaks at the edges of the view at high speed; 0 is off. */
  speedStreaks: number
  /** Deformable snow around the player: radius and vertex spacing in metres, or null (trenches only in the physics). */
  snowPatch: { radius: number; spacing: number } | null
  /** Village props: High full; Medium thinned cars/decks; Low hut only. */
  villageDetail: 'full' | 'mid' | 'lite'
  /** Canvas / map anisotropy (clamped to the renderer max at boot). */
  anisotropy: number
  /** Main crop forest plant density (apron has its own fields). */
  forestDensity: number
}

export const QUALITY: Record<QualityLevel, QualityProfile> = {
  low: {
    level: 'low',
    npcCount: 4,
    pixelRatioMax: 1.5,
    antialias: false,
    shadowMapSize: 1024,
    shadowRange: 110,
    shadows: false,
    snowDetail: false,
    forest: { near: 150, mid: 600, midShare: 0.45, farShare: 0.1, compact: true, leanStandIns: true },
    apronForestDensity: 0.6,
    apronForestReach: 900,
    terrain: { near: 90, far: 150, cache: 24, coarseStride: 2 },
    sprayParticles: 900,
    snowflakes: 1600,
    trackResolution: 256,
    powderClouds: 48,
    speedStreaks: 120,
    snowPatch: null,
    villageDetail: 'lite',
    anisotropy: 2,
    forestDensity: 0.7,
  },
  medium: {
    level: 'medium',
    npcCount: 7,
    pixelRatioMax: 1.75,
    antialias: true,
    shadowMapSize: 2048,
    shadowRange: 110,
    shadows: true,
    snowDetail: true,
    forest: { near: 200, mid: 750, midShare: 0.55, farShare: 0.15, fullNear: 60, leanFrom: 260 },
    apronForestDensity: 0.8,
    apronForestReach: 1100,
    terrain: { near: 110, far: 180, cache: 36, coarseStride: 1 },
    sprayParticles: 1400,
    snowflakes: 2800,
    trackResolution: 512,
    powderClouds: 96,
    speedStreaks: 220,
    snowPatch: { radius: 8, spacing: 0.12 },
    villageDetail: 'mid',
    anisotropy: 4,
    forestDensity: 0.8,
  },
  high: {
    level: 'high',
    npcCount: 10,
    pixelRatioMax: 2,
    antialias: true,
    shadowMapSize: 2048,
    shadowRange: 160,
    shadows: true,
    snowDetail: true,
    forest: { near: 260, mid: 900, midShare: 0.7, farShare: 0.22, fullNear: 90, leanFrom: 340 },
    apronForestDensity: 1,
    apronForestReach: 1800,
    terrain: { near: 160, far: 250, cache: 56 },
    sprayParticles: 2048,
    snowflakes: 4200,
    trackResolution: 512,
    powderClouds: 160,
    speedStreaks: 360,
    snowPatch: { radius: 12, spacing: 0.1 },
    villageDetail: 'full',
    anisotropy: 8,
    forestDensity: 0.85,
  },
}

/**
 * The profile for this session. Auto starts from the level the hardware
 * suggests (see app/hardware.ts; High on desktops and Low on touch when it is
 * unknown) and never goes above `cap`, a limit learned on this machine after
 * a GPU reset or slow frames. A level picked by hand is used as it is.
 */
export function resolveQuality(settings: Settings, touch: boolean, hardware: QualityLevel | null = null, cap: QualityLevel | null = null): QualityProfile {
  if (settings.quality !== 'auto') return QUALITY[settings.quality]
  let level: QualityLevel = hardware ?? (touch ? 'low' : 'high')
  if (cap && LEVELS.indexOf(cap) < LEVELS.indexOf(level)) level = cap
  return QUALITY[level]
}

const LEVELS: QualityLevel[] = ['low', 'medium', 'high']

/** One level lighter than `level` (Low stays Low). */
export function lighterQuality(level: QualityLevel): QualityLevel {
  return LEVELS[Math.max(0, LEVELS.indexOf(level) - 1)]
}

/** Forest reach scaled by the view distance setting (the base profile is left untouched). */
export function scaledForest(base: ForestDetail, viewDistance: number): ForestDetail {
  return {
    compact: base.compact,
    leanStandIns: base.leanStandIns,
    near: base.near * Math.min(1.2, viewDistance),
    mid: base.mid * viewDistance,
    midShare: Math.min(1, base.midShare * viewDistance),
    farShare: Math.min(1, base.farShare * viewDistance),
    fullNear: base.fullNear === undefined ? undefined : base.fullNear * Math.min(1.2, viewDistance),
    leanFrom: base.leanFrom === undefined ? undefined : base.leanFrom * viewDistance,
  }
}

type Changed = (settings: Settings, key: keyof Settings) => void

/** Settings panel: chip groups, sliders and toggles; calls `onChange` after every edit. */
export function createSettingsPanel(panel: HTMLElement, settings: Settings, appliedQuality: QualityLevel, onChange: Changed, autoReason = '', linked: () => readonly string[] = () => []): { showAbout(): void } {
  /** The settings list, or the credits and privacy page. */
  let view: 'settings' | 'about' = 'settings'
  /** The key slot waiting for a press, if any. */
  let listening: { id: ControlId; slot: number } | null = null
  // While a slot listens, the next key press is taken here before the game or the menus see it.
  window.addEventListener('keydown', (event) => {
    if (!listening || panel.hidden) return
    event.preventDefault()
    event.stopImmediatePropagation()
    if (event.repeat) return
    const { id, slot } = listening
    listening = null
    if (event.code === 'Backspace' || event.code === 'Delete') settings.keys = unbindKey(settings.keys, id, slot)
    else if (event.code !== 'Escape' && !RESERVED.has(event.code)) settings.keys = bindKey(settings.keys, id, slot, event.code)
    onChange(settings, 'keys')
    render()
    panel.querySelector<HTMLElement>(`[data-key-slot="${id}:${slot}"]`)?.focus()
  }, { capture: true })
  const renderAbout = () => {
    panel.innerHTML =
      '<header><div><h2>Credits and privacy</h2><p class="menu-lead">Who made the mountain, what it is built from, and what the game keeps.</p></div>' +
      '<button type="button" class="close" aria-label="Back to settings"><kbd class="for-keys">Esc</kbd><kbd class="for-pad" data-btn="b"></kbd><span>Back</span></button></header>' +
      aboutHtml()
    panel.querySelector('.close')!.addEventListener('click', () => {
      view = 'settings'
      render()
      panel.querySelector<HTMLElement>('.about-open')?.focus()
    })
    panel.querySelector<HTMLElement>('.close')?.focus()
  }
  const render = () => {
    if (view === 'about') return renderAbout()
    panel.innerHTML =
      '<header><div><h2>Settings</h2><p class="menu-lead">Graphics, camera, sound and assists.</p></div>' +
      '<button type="button" class="close" aria-label="Close"><kbd class="for-keys">Esc</kbd><kbd class="for-pad" data-btn="b"></kbd><span>Back</span></button></header>'
    panel.querySelector('.close')!.addEventListener('click', () => (panel.hidden = true))
    const heading = (title: string) => {
      const element = document.createElement('h3')
      element.className = 'settings-section'
      element.textContent = title
      panel.append(element)
    }
    const row = (title: string, note = '') => {
      const element = document.createElement('div')
      element.className = 'style-row settings-row'
      element.innerHTML = `<span>${title}${note ? ` <em>${note}</em>` : ''}</span>`
      panel.append(element)
      return element
    }
    const chips = <K extends keyof Settings>(title: string, key: K, options: [Settings[K], string][], note = '') => {
      // A value set by a test link holds for this visit only; picking one here keeps it.
      const byLink = linked().includes(key) ? 'Set by the link for this visit; pick one to keep it' : ''
      const element = row(title, [byLink, note].filter(Boolean).join('. '))
      const group = document.createElement('div')
      group.className = 'chips'
      for (const [value, label] of options) {
        const button = document.createElement('button')
        button.type = 'button'
        button.textContent = label
        button.setAttribute('aria-pressed', String(settings[key] === value))
        button.addEventListener('click', () => {
          settings[key] = value
          onChange(settings, key)
          render()
        })
        group.append(button)
      }
      element.append(group)
    }
    const slider = (title: string, key: 'viewDistance' | 'steering' | 'volume' | 'musicVolume' | 'fov', min: number, max: number, step: number, format: (v: number) => string) => {
      const element = row(title)
      const input = document.createElement('input')
      input.type = 'range'
      input.min = String(min)
      input.max = String(max)
      input.step = String(step)
      input.value = String(settings[key])
      input.setAttribute('aria-label', title)
      const value = document.createElement('output')
      value.textContent = format(settings[key])
      const fill = () => input.style.setProperty('--fill', `${((Number(input.value) - min) / (max - min)) * 100}%`)
      fill()
      input.addEventListener('input', () => {
        settings[key] = Number(input.value)
        value.textContent = format(settings[key])
        fill()
        onChange(settings, key)
      })
      const wrap = document.createElement('div')
      wrap.className = 'slider'
      wrap.append(input, value)
      element.append(wrap)
    }
    const percent = (v: number) => `${Math.round(v * 100)}%`
    const pending = (settings.quality === 'auto' ? null : settings.quality) !== null && settings.quality !== appliedQuality
    heading('Graphics')
    chips('Quality', 'quality', [['auto', 'Auto'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']], `now ${appliedQuality}${settings.quality === 'auto' && autoReason ? `, for ${autoReason}` : ''}`)
    if (pending) {
      const reload = document.createElement('button')
      reload.type = 'button'
      reload.className = 'reload'
      reload.textContent = 'Reload to apply graphics'
      reload.addEventListener('click', () => location.reload())
      panel.lastElementChild!.append(reload)
    }
    chips('Shadows', 'shadows', [['auto', 'Auto'], ['on', 'On'], ['off', 'Off']], 'Auto is off on Low graphics')
    slider('View distance', 'viewDistance', 0.6, 1.4, 0.05, percent)
    heading('Mountain')
    chips('Weather', 'weather', [
      ['clear', 'Bluebird'],
      ['snow', 'Light snow'],
      ['storm', 'Storm'],
      ['flat', 'Flat light'],
    ])
    chips('Other skiers', 'npcs', [[true, 'On'], [false, 'Off']])
    heading('Screen')
    chips('Screen while skiing', 'hud', [['auto', 'Auto'], ['minimal', 'Minimal'], ['full', 'Full']], 'Minimal shows speed and pause; the run, clock and map appear when they matter. Auto is minimal on touch screens')
    chips('Text size', 'textSize', [['standard', 'Standard'], ['large', 'Large'], ['larger', 'Larger']])
    heading('Camera')
    slider('Field of view', 'fov', 48, 75, 1, (v) => `${v}°`)
    chips('Camera follow', 'cameraStyle', [['steady', 'Steady'], ['tight', 'Tight']], 'Steady looks down the hill, tight turns with the skis')
    chips('Camera height', 'cameraHeight', [['low', 'Low'], ['standard', 'Standard'], ['high', 'High']], 'High looks further down onto the snow ahead; it lifts by itself on moguls and into jumps')
    chips('Camera in the air', 'airCamera', [['travel', 'Follow travel'], ['hold', 'Hold heading']], 'Hold keeps the heading the camera had at the takeoff until you land, instead of turning to your line of travel')
    chips('Camera shake', 'cameraShake', [[true, 'On'], [false, 'Off']])
    heading('Controls')
    chips('Controller rumble', 'controllerRumble', [[true, 'On'], [false, 'Off']], 'Feel takeoff, rail balance and landing even with camera shake off')
    slider('Steering sensitivity', 'steering', 0.5, 1.5, 0.05, percent)
    chips('Flip controls (up and down)', 'invertPitch', [[false, 'Normal'], [true, 'Inverted']])
    chips('Steer + body controls', 'twoStick', [[false, 'Off'], [true, 'On (experimental)']], 'Controller only, skis and snowboard. The left stick steers as always; the right stick is your weight: lean into a turn to tighten it, out to skid, up and down for the tips and tails, and flick it to pop. X / Square tucks. The pause menu Controls page has the rest')
    if (touchScreen()) {
      chips('Touch buttons', 'touchHand', [['right', 'Right thumb'], ['left', 'Left thumb']], 'Left thumb puts Jump and the grabs on the left and steering on the right')
      chips('Touch button size', 'touchSize', [['small', 'Small'], ['standard', 'Standard'], ['large', 'Large']])
      chips('Vibration', 'vibrate', [[true, 'On'], [false, 'Off']], 'Landings, rails and crashes, on phones that allow it')
    }
    if (!matchMedia('(pointer: coarse)').matches || matchMedia('(any-pointer: fine)').matches) keyList(row)
    heading('Sound')
    slider('Volume', 'volume', 0, 1, 0.05, percent)
    chips('Rider voice', 'riderVoice', [[true, 'On'], [false, 'Off']], 'The odd grunt, breath or shout from your rider')
    chips('Music', 'music', [[true, 'On'], [false, 'Off']], 'A synth that follows how you ski and where you are. Songs with lyrics are on the music player (P or ♪)')
    if (settings.music) {
      chips('Lyrics', 'lyrics', [[true, 'On'], [false, 'Off']], 'Sing-along lines on screen, by your head on lifts. Also on the player')
      slider('Music volume', 'musicVolume', 0, 1, 0.05, percent)
    }
    heading('Assists')
    chips('Landing marker', 'landingRing', [[true, 'On'], [false, 'Off']])
    chips('Speed into jumps', 'paceAssist', [['full', 'Full'], ['half', 'Half'], ['off', 'Off']], "Parks: eases your speed on the run-in and at the lip toward each jump's sweet spot. Off, tuck and brake decide where you land")
    chips('Spin finishing', 'spinAssist', [[true, 'On'], [false, 'Off']], 'Spins and flips come round to a stop you can land just before touchdown. Off, a spin lands where you leave it')
    chips('Racing line assist', 'raceAssist', [[true, 'On'], [false, 'Off']], 'Steer toward a gate and it helps you carve round the pole')
    const reset = document.createElement('button')
    reset.type = 'button'
    reset.className = 'reset'
    reset.textContent = 'Reset to defaults'
    reset.addEventListener('click', () => {
      for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) {
        ;(settings as unknown as Record<string, unknown>)[key] = key === 'keys' ? {} : DEFAULT_SETTINGS[key]
        onChange(settings, key)
      }
      render()
    })
    panel.append(reset)
    const about = document.createElement('button')
    about.type = 'button'
    about.className = 'about-open'
    about.textContent = 'Credits and privacy'
    about.addEventListener('click', () => {
      view = 'about'
      render()
    })
    panel.append(about)
  }
  /** Keys: two slots per control. Pick a slot, then press the key for it. */
  const keyList = (row: (title: string, note?: string) => HTMLElement) => {
    const element = row('Keys', 'Pick a slot and press a key. Backspace clears it, Esc keeps it. A key moves off any other control that had it. The controls drawing, tips and prompts show your keys')
    element.classList.add('keys-row')
    const list = document.createElement('div')
    list.className = 'key-list'
    for (const control of CONTROLS) {
      const line = document.createElement('div')
      line.className = 'key-line'
      const name = document.createElement('span')
      name.textContent = control.label
      line.append(name)
      const keys = keysFor(settings.keys, control.id)
      for (let slot = 0; slot < Math.max(SLOTS, keys.length); slot++) {
        const button = document.createElement('button')
        button.type = 'button'
        button.dataset.keySlot = `${control.id}:${slot}`
        const waiting = listening?.id === control.id && listening.slot === slot
        button.textContent = waiting ? 'Press a key…' : keys[slot] ? keyName(keys[slot]) : '·'
        button.setAttribute('aria-label', `${control.label}, key ${slot + 1}: ${keys[slot] ? keyName(keys[slot]) : 'none'}`)
        button.setAttribute('aria-pressed', String(waiting))
        button.addEventListener('click', () => {
          listening = waiting ? null : { id: control.id, slot }
          render()
          panel.querySelector<HTMLElement>(`[data-key-slot="${control.id}:${slot}"]`)?.focus()
        })
        line.append(button)
      }
      list.append(line)
    }
    const reset = document.createElement('button')
    reset.type = 'button'
    reset.className = 'key-reset'
    reset.textContent = 'Default keys'
    reset.disabled = Object.keys(settings.keys).length === 0
    reset.addEventListener('click', () => {
      settings.keys = {}
      listening = null
      onChange(settings, 'keys')
      render()
    })
    list.append(reset)
    element.append(list)
  }
  render()
  // Closing the panel leaves the credits page and any waiting key slot.
  new MutationObserver(() => {
    if (!panel.hidden || (view === 'settings' && !listening)) return
    view = 'settings'
    listening = null
    render()
  }).observe(panel, { attributes: true, attributeFilter: ['hidden'] })
  return {
    showAbout() {
      view = 'about'
      render()
    },
  }
}
