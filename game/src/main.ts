/**
 * SkiScrapex entry: renderer, scene and player setup, then the frame loop.
 *
 * Session state (stage, skier, course, challenge, lift ride, fade) lives in
 * one `GameState` (app/game/state.ts) that the systems share. Lift rides,
 * challenge flow, the HUD, graphics setup and the frame driver are in
 * app/game/; world assembly in app/apexStage.ts; menus, HUD pieces and the
 * trick feed in app/ and ui/; the ski model in sim/, world data in world/ and
 * drawing in render/. `tick` below runs one frame in a fixed order: menus,
 * music, play (sim, ride or fade), the world around the skier, then drawing.
 */
import { buildDemoPark } from './app/demoPark'
import * as THREE from 'three'
import './ui/theme.css'
import './ui/hud.css'
import './ui/menus.css'
import { PHYSICS, PRESETS, advance, beginCrash, blendState, createClock, createSkiState, createPoseHistory, renderAlpha, createPreset, createSkier, landingSpot, resetSkier, skiFrame, type SkiState, type SurfaceSample } from './sim'
import { createSkierView, type SkierPose } from './render/rider/skierView'
import { createLandingMarker } from './render/rider/landingMarker'
import { createSlopeView } from './render/terrain/slopeView'
import { SIGHT_LINE } from './render/scenery/forestView'
import { PROGRESS_RENAMES } from './world/corrections'
import { addSceneLights, createLighting, createSky, followSun } from './render/lighting'
import { applyWeather, weatherGust, weatherPreset, type WeatherPreset } from './render/weather'
import { createSkyEnvironment, driftClouds, hazeDensity, installAtmosphere, setCloudShadows, setHaze } from './render/atmosphere'
import { createControls } from './player/input'
import { CAMERA_LIFT, createCameraRig } from './player/camera'
import { createSkiAudio } from './player/audio'
import { cardSound } from './player/sfx/cards'
import { createSoundScene } from './app/soundScene'
import { createChairCrowd } from './app/game/chairCrowd'
import { createMusic } from './player/music'
import { createHaptics } from './player/haptics'
import { createGearDrops } from './player/gearDrops'
import { createSnowEffects } from './player/effects'
import { createMinimap } from './ui/minimap'
import { SKI_MODELS, createStylePanel, readOutfit, writeOutfit } from './ui/riderPanel'
import type { World } from './world/loadWorld'
import { courseForRun, headingFor, pickableRuns, pointAlong, type Course as RunCourse, type Run } from './world/resort'
import { approachAim, dropInSpawn, type ParkSite } from './world/park'
import { resolveTreeContact } from './world/treeSkiing'
import { createPerfProbe } from './app/perf'
import { $, getUi } from './app/dom'
import { formatTime } from './app/format'
import { KEYS, readJson } from './app/storage'
import { createTrickFeed } from './app/tricks'
import { buildParkMenu, buildRunMenu, renderTrailDetail, syncTrailListSelection } from './app/menus'
import { createTrailMap, type TrailSelection } from './ui/trailMap'
import { courseForGlade } from './world/glades'
import { pickLocation, shadowRangeFor } from './app/locations'
import { loadSceneryAssets, type SceneryAssets } from './render/scenery/sceneryAssets'
import type { Stage } from './app/stage'
import type { StageBuilder } from './app/locations'
import { VERSION } from './app/version'
import { createFrameWatch } from './app/adaptive'
import { classifyHardware, probeHardware } from './app/hardware'
import { setForestShadeRange, setSnowDetail } from './fx'
import { setTextureAnisotropy } from './render/textureBudget'
import { QUALITY, createSettingsPanel, lighterQuality, minimalHud, readSettings, resolveQuality, shadowsOn, writeSettings, type Settings } from './app/settings'
import { lowerAutoCap, readAutoCap } from './app/autoCap'
import { createSession } from './app/session'
import { createRaceDirector } from './app/raceDirector'
import { createRunout } from './app/runout'
import { isRaceFormat } from './world/events'
import { createCompDirector } from './app/compDirector'
import { createRaceHud } from './ui/raceHud'
import { offCourseCue } from './app/courseGuide'
import { createHudPeek } from './ui/hudPeek'
import { createScreenWake, fullscreenSupported, onFullscreenChange, toggleFullscreen } from './app/screen'
import { createGoals } from './app/goals'
import { renderChallenges, renderTitle, setTitleStatus, ticketHtml } from './ui/goalsPanels'
import { holdRiderAsset } from './render/rider/riderSkin'
import { createCoach } from './app/tutorial'
import { createNpcs } from './app/npcs'
import { createPauseGuide } from './app/pauseGuide'
import { createMenuNavigation } from './app/menuNavigation'
import { createParkHud } from './app/parkHud'
import { createParkPace } from './app/parkPace'
import { createPocketPlayer } from './ui/pocketPlayer'
import { createCinematic } from './ui/cinematic'
import { createDropIn } from './ui/dropIn'
import { createHints } from './app/hints'
import { createGameState } from './app/game/state'
import { createLiftRides } from './app/game/liftRide'
import { createChallengeFlow } from './app/game/challengeFlow'
import { createSledRide } from './app/game/sledRide'
import { createHud } from './app/game/hud'
import { startFrameLoop } from './app/game/frameLoop'
import { loadTelemetry, type Telemetry } from './telemetry'
import { createRenderer, fitToWindow, nextPaint, recompileMaterials, warmShaders, watchForGpuReset } from './app/game/graphics'
import { createMarker, dropRefusal, type SessionMarker } from './app/sessionMarker'
import { createMarkerFlag } from './render/markerFlag'
import { createMarkerHud } from './ui/markerHud'
import { createBinoculars, FOV as BINOCULAR_FOV } from './app/game/binocularsMode'
import type { DropTarget, LookGround } from './app/binoculars'
import { mountainFeatures } from './world/backcountry/loadWorld'
import type { Spawn } from './sim/slopes'
import './ui/hudMinimal.css'
import './ui/dropIn.css'

const params = new URLSearchParams(location.search)
/** The mountain this page is on: `?location=<id>`, Apex by default. Travelling is a reload (`locationUrl`). */
const mountain = pickLocation(params.get('location'))
const turnModel = (params.get('turns') ?? params.get('turn')) === 'wide' ? 'wide' : 'classic'
const perf = createPerfProbe(params.has('perf'))
const ui = getUi()
ui.version.textContent = `v${VERSION}`
ui.hudVersion.textContent = `v${VERSION}`

const controls = createControls(document.body)
/** Touch screen at start-up: picks the graphics level, fixed for the session. */
const touchDevice = controls.touch
/** Session state shared with the systems in app/game/. */
const game = createGameState(controls.touch)
const settings = readSettings()
/** Minimal in-run screen (phones by default): run name, clock and map only when they matter. */
let hudMin = minimalHud(settings, game.mobile)
/** Whether the player wants the resort map; it starts off on the minimal screen. */
let mapWanted = !hudMin
const hudPeek = createHudPeek()
let weatherLive: WeatherPreset = weatherPreset(settings.weather)
// Quality is fixed for the session (it shapes geometry and buffers); the rest applies live.
// Auto graphics start from what this machine can do, capped by what it has
// struggled with before (a GPU reset or slow frames).
const hardware = probeHardware(touchDevice)
const hardwareTier = hardware ? classifyHardware(hardware) : null
const autoCap = readAutoCap()
// `?quality=low|medium|high` tries a level for one load without saving it.
const qualityParam = params.get('quality')
const forcedQuality = qualityParam === 'low' || qualityParam === 'medium' || qualityParam === 'high' ? qualityParam : null
const quality = forcedQuality ? QUALITY[forcedQuality] : resolveQuality(settings, touchDevice, hardwareTier?.level ?? null, autoCap)
const qualityReason = forcedQuality
  ? 'set by ?quality'
  : settings.quality === 'auto'
    ? `Auto: ${hardwareTier?.reason ?? 'chip unknown'}${autoCap ? `, limited to ${autoCap} on this machine` : ''}`
    : 'chosen in Settings'
perf.graphics({ level: quality.level, reason: qualityReason, renderer: hardware?.renderer ?? '' })
setSnowDetail(quality.snowDetail)
console.info(`SkiScrapex graphics: ${quality.level} (${qualityReason})`, hardware?.renderer ?? '')
const frameWatch = createFrameWatch()
// Shared haze and colour grade: before any material compiles.
installAtmosphere()
setCloudShadows(quality.snowDetail)
const pixelRatio = Math.min(window.devicePixelRatio, quality.pixelRatioMax)
const renderer = createRenderer(ui.canvas, quality.antialias)
setTextureAnisotropy(Math.min(quality.anisotropy, renderer.capabilities.getMaxAnisotropy()))
watchForGpuReset(ui.canvas, quality, settings)
renderer.setPixelRatio(pixelRatio)
renderer.outputColorSpace = THREE.SRGBColorSpace
renderer.toneMapping = THREE.CustomToneMapping
renderer.toneMappingExposure = 1.0
renderer.shadowMap.enabled = shadowsOn(settings, quality) && !params.has('noshadows')
renderer.shadowMap.type = THREE.PCFSoftShadowMap

const lighting = createLighting()
const scene = new THREE.Scene()
if (params.has('perf')) Object.assign(window, { __scene: scene })
// `?test`: handles for the headless smoke test.
if (params.has('test')) Object.assign(window, { __game: { scene, three: THREE, renderer, get camera() { return camera }, get rider() { return skierView.object }, get skier() { return game.skier }, get challenge() { return game.challenge }, get goals() { return game.goals }, get npcs() { return game.npcs }, get snowDeform() { return game.stage.snowDeform }, get tricks() { return tricks }, get stage() { return game.stage }, get chairCrowd() { return chairCrowd }, get effects() { return effects }, get sled() { return sled }, get binoculars() { return binoculars }, openBinoculars: () => openBinoculars(), startEvent(id: string) { const next = game.goals?.eventById(id); if (next) flow.startChallenge(next); return Boolean(next) }, startRun(kind: 'time' | 'slalom', name: string) { const run = game.stage.world?.resort.runs.find((r) => r.name === name && r.kind === 'line'); const next = run && game.goals ? (kind === 'time' ? game.goals.timed(run) : game.goals.slalom(run)) : null; if (next) flow.startChallenge(next); return Boolean(next) } } })
const shadowRange = shadowRangeFor(mountain, quality.shadowRange)
const sun = addSceneLights(scene, lighting, shadowRange, mountain.shadow.far)
sun.shadow.mapSize.set(quality.shadowMapSize, quality.shadowMapSize)
const sky = createSky(lighting)
// Sky and snow light for the physically based materials (rider, metal, cars).
const skyEnvironment = createSkyEnvironment(renderer)
scene.environmentIntensity = 0.55
scene.add(sky)
const camera = new THREE.PerspectiveCamera(58, 1, 0.25, 25000)
const rig = createCameraRig(camera, ui.canvas)
// The rider GLB waits for the world data (see boot).
const releaseRiderAsset = holdRiderAsset()
const skierView = createSkierView()
skierView.object.traverse((child) => (child.castShadow = true))
scene.add(skierView.object)
const landingMarker = createLandingMarker()
/** Session marker: in memory only, so a reload starts without one. */
let sessionMarker: SessionMarker | null = null
const markerFlag = createMarkerFlag(scene)
const markerHud = createMarkerHud(document.body)
/** Binoculars on a mountain with drop-in starts (the backcountry): look, aim, drop in there. */
let lookout: { ground: LookGround; targets: DropTarget[]; summit: { x: number; y: number; z: number }; stage: Stage } | null = null
const binoculars = createBinoculars({
  camera,
  root: document.body,
  rider: skierView.object,
  sound: (kind) => sound.ui(kind),
  onClose() {
    document.body.classList.remove('binoculars')
    sound.pause(false)
    controls.clear()
    rig.snap()
  },
  onDrop(drop) {
    const at = { x: drop.x, z: drop.z, heading: drop.heading, speed: 2 }
    flow.transition(`Dropping in\n${drop.name}`, 0.8, () => {
      // R restarts from here, so a line found through the glasses can be lapped.
      game.course = { spawn: at, startLift: null, startRun: null }
      spawn(false, at)
      ui.title.textContent = drop.name
    })
  },
})
scene.add(landingMarker.object)
const sunFocus = new THREE.Vector3()
const outfit = readOutfit()
skierView.setColours(outfit)
/** Put a changed outfit on the rider, the snow effects and the ski model, and save it. */
function applyOutfit(next: typeof outfit) {
  skierView.setColours(next)
  effects.setBoard(next.model === 'snowboard')
  writeOutfit(next)
  if (game.stage) game.stage.env.ski = SKI_MODELS[next.model]
}
const stylePanel = createStylePanel(
  ui.style,
  outfit,
  (next) => {
    applyOutfit(next)
    dropIn.refresh()
  },
  () => game.goals?.unlocked() ?? new Set(),
  (id) => game.goals?.hint(id) ?? '',
)
/** Skis or snowboard and the rider, picked on the title screen before the first chair of a visit. */
const dropIn = createDropIn(ui.titleScreen, outfit, {
  onChange: (next) => {
    applyOutfit(next)
    stylePanel.refresh()
  },
  go: () => startFreeSki(),
  back: () => showTitle(),
  customise: () => openPanel(ui.style),
})
/** The pick has been shown this visit; after that Free ski goes straight to the chair. */
let riderPicked = false
/** Side panels open over the game (and the title screen). */
const sidePanels = [ui.runs, ui.style, ui.settings, ui.challenges]
const activeOverlay = () => [...sidePanels, ui.results, ui.titleScreen, ui.menu].find((panel) => !panel.hidden) ?? null
const overlaysOpen = () => Boolean(activeOverlay())
const guide = createPauseGuide(ui.menu)
const menuNavigation = createMenuNavigation()
const parkHud = createParkHud(ui.hint)
const hideOverlays = () => {
  for (const panel of [ui.menu, ui.results, ui.titleScreen, ...sidePanels]) panel.hidden = true
  stylePanel.setVisible(false)
}
const sound = createSkiAudio($<HTMLButtonElement>('#btn-sound'), { onImpact: (level) => music.duck(level), onMute: (muted) => music.setMuted(muted) })
const music = createMusic({ enabled: settings.music, source: settings.musicSource, mix: settings.radioMix, volume: settings.musicVolume, muted: sound.muted })
// Menu sounds: a tick as the focus moves, a chime on a choice. Only while a menu is up, so touch controls stay silent.
let lastPointerAt = 0
window.addEventListener('pointerdown', () => (lastPointerAt = performance.now()), { capture: true, passive: true })
document.addEventListener('click', (event) => {
  if (!overlaysOpen() || !(event.target instanceof Element)) return
  const choice = event.target.closest('button, a[href], summary, select, input[type="checkbox"]')
  if (!choice || choice.id === 'btn-sound') return
  sound.ui(/resume|close|back|cancel/i.test(choice.id + ' ' + choice.className) ? 'back' : 'select')
}, true)
document.addEventListener('input', (event) => {
  if (event.target instanceof HTMLInputElement && event.target.type === 'range') sound.ui('toggle')
}, true)
document.addEventListener('focusin', () => {
  // A click focuses too; that gets the choice chime, not the move tick.
  if (overlaysOpen() && performance.now() - lastPointerAt > 250) sound.ui('move')
})
// Read-only probe for checking the adaptive music from the console or a test browser.
;(window as unknown as { skiMusic: () => unknown }).skiMusic = () => music.status()
const pocket = createPocketPlayer(music, {
  onMix: (mix) => {
    settings.radioMix = mix
    settings.musicSource = 'radio'
    writeSettings(settings)
    applySetting('radioMix')
    applySetting('musicSource')
  },
  onLyrics: (on) => {
    settings.lyrics = on
    writeSettings(settings)
  },
  onPick: (song) => {
    if (song.id.startsWith('synth:')) {
      settings.musicSource = 'procedural'
    } else {
      settings.musicSource = 'radio'
      // Keep the playlist unless the song is not in it.
      if ((settings.radioMix === 'vocal' && !song.lyrics) || (settings.radioMix === 'instrumental' && song.lyrics)) settings.radioMix = 'all'
    }
    writeSettings(settings)
    applySetting('radioMix')
    applySetting('musicSource')
    if (song.id.startsWith('synth:')) music.playSynth(Number(song.id.slice(6)))
    else music.playFile(song.id)
  },
})
const headOnScreen = new THREE.Vector3()
const haptics = createHaptics((weak, strong, ms) => controls.rumble(weak, strong, ms))
const gearDrops = createGearDrops(scene)
const effects = createSnowEffects(scene, lighting, pixelRatio, quality)
effects.setBoard(outfit.model === 'snowboard')
const tricks = createTrickFeed(ui.trick, {
  onBank: (points) => game.goals?.onBank(points),
  onCard: (title, detail, kind) => {
    const chime = cardSound(title, detail, kind)
    if (chime) sound.ui(chime)
  },
})
/** Park run-ins: eases the speed toward each jump's sweet spot and reports where jumps land. */
const parkPace = createParkPace()
const raceHud = createRaceHud(undefined, (_text, tone) => {
  if (tone !== 'warn') sound.ui(tone)
})
/** Braking after the finish line before the result shows. */
const runout = createRunout()
const race = createRaceDirector({ hud: raceHud, show: (title, detail, kind) => tricks.show(title, detail, kind), assistOn: () => settings.raceAssist })
const comp = createCompDirector({ hud: raceHud, show: (title, detail, kind) => tricks.show(title, detail, kind), onOut: () => flow.endChallenge('Out of the line: three misses in a row') })
const inputMode = () => (controls.gamepad ? 'pad' : game.mobile ? 'touch' : 'keys')
/** Free-ski control prompts, one short line at a time. */
const hints = createHints(ui.help, inputMode)
const coach = createCoach(ui.coach, () => (controls.gamepad ? 'pad' : game.mobile ? 'touch' : 'keys'), { onExit: () => (game.tutorialLine = null), toTop: (message) => flow.transition(message, 1.1, spawn) })
// Free-ski bests by run name; renamed runs keep their best.
const bests = Object.fromEntries(
  Object.entries(readJson<Record<string, number>>(KEYS.bests, {})).map(([name, time]) => [PROGRESS_RENAMES[PROGRESS_RENAMES[name] ?? name] ?? PROGRESS_RENAMES[name] ?? name, time]),
)
/** The frame around the opening film (bars, place card, Skip); the HUD waits behind it. */
const cinematic = createCinematic(ui.cine, () => controls.push('skip'))
const lifts = createLiftRides(game, {
  ui, rig, effects, sound, haptics, coach, controls, setFreeSki: () => flow.setFreeSki(), spawn,
  onOpening: (on, lift) => {
    if (!on) cinematic.end()
    else cinematic.start(
      { eyebrow: 'Apex Mountain Resort', title: `Top of ${lift?.name ?? 'the mountain'}`, sub: lift && /quickdraw/i.test(lift.name) ? '2,180 m · Penticton, BC' : '' },
      game.mobile ? 'Skip ▸▸' : controls.gamepad ? 'Skip <kbd>B</kbd>' : 'Skip <kbd>Enter</kbd>',
    )
  },
})
const chairCrowd = createChairCrowd(game, sound, camera)
const flow = createChallengeFlow(game, { ui, controls, tricks, race, comp, runout, coach, stylePanel, bests, hideOverlays, leaveDemoPark, openChallenges, spawn, startRide: (lift) => lifts.startRide(lift), onResult: (improved, failed) => sound.ui(failed ? 'fail' : improved ? 'best' : 'finish') })
/** The snowmobile, on a location that has one (the backcountry). */
const sled = createSledRide(game, {
  root: () => apexRoot,
  spawnAt: (at) => spawn(true, at),
  thrown: (at, vx, vz, speed) => {
    spawn(true, at)
    game.skier.vx = vx
    game.skier.vz = vz
    beginCrash(game.skier, speed)
    tricks.show('Wrecked', `${Math.round(speed * 3.6)} km/h into it`, 'crash')
    sound.treeHit(speed, true)
    haptics.nearMiss(speed)
  },
  transition: (message, seconds, then) => flow.transition(message, seconds, then),
  show: (title, detail) => tricks.show(title, detail, 'bank'),
  input: () => inputMode(),
  setDriving: (on) => {
    rig.setStyle(on ? 'tight' : settings.cameraStyle)
    rig.setLead(on ? 0.75 : 0)
  },
  blocked: (x, z, radius) => Boolean(game.stage.trunks?.hit(x, z, radius) || game.stage.buildings?.hit(x, z)),
  looseDepth: (x, z) => game.stage.env.sampleSurface?.(x, z).depth ?? 0,
  gear: () => ({ kind: outfit.model === 'snowboard' ? 'snowboard' : 'skis', colour: outfit.skis }),
  press: () => controls.push('sled'),
})
const hud = createHud(game, { ui, renderer, parkHud, hudPeek, quality, qualityReason, hardware })
let setViewDistance: ((scale: number) => void) | null = null
/**
 * Playtest recorder: only in builds made with VITE_TELEMETRY=1 (the private test build).
 * In the live game `loadTelemetry` resolves to null and its code is not in the bundle.
 */
let telemetry: Telemetry | null = null
/** The run or area at a spot, once the mountain is built. */
let runNameHere: ((x: number, z: number) => string) | null = null
/** What the sim was given this frame (null in a menu), for the recorder. */
let frameInput: ReturnType<typeof controls.read> | null = null
void loadTelemetry({
  game, controls, camera, rig, ui, version: VERSION,
  overlay: () => activeOverlay(),
  runNameAt: (x, z) => runNameHere?.(x, z) ?? '',
  describe: () => ({ quality: quality.level, qualityReason, gpu: hardware?.renderer ?? '', settings: { ...settings }, rider: { ...outfit }, touch: game.mobile }),
}).then((recorder) => (telemetry = recorder))
/** Apply one setting (or all of them) without a reload. */
function applySetting(key?: keyof Settings) {
  const all = key === undefined
  if (all || key === 'steering' || key === 'invertPitch') controls.setOptions({ steering: settings.steering, invertPitch: settings.invertPitch })
  if (all || key === 'volume') sound.setVolume(settings.volume)
  if (all || key === 'music') music.setEnabled(settings.music)
  if (all || key === 'musicSource') music.setSource(settings.musicSource)
  if (all || key === 'radioMix') music.setMix(settings.radioMix)
  if (all || key === 'musicVolume') music.setVolume(settings.musicVolume)
  if (all || key === 'fov') rig.setFov(settings.fov)
  if (all || key === 'hud') {
    hudMin = minimalHud(settings, game.mobile)
    document.body.classList.toggle('hud-min', hudMin)
    if (key === 'hud') {
      mapWanted = !hudMin
      if (game.stageReady && game.stage.world) ui.mapPanel.hidden = !mapWanted
    }
  }
  if (all || key === 'cameraShake') {
    rig.setShake(settings.cameraShake ? 1 : 0)
    haptics.setEnabled(settings.cameraShake)
  }
  if (all || key === 'cameraStyle') rig.setStyle(settings.cameraStyle)
  if (all || key === 'cameraHeight') rig.setLift(CAMERA_LIFT[settings.cameraHeight] ?? 0)
  if (all || key === 'weather') {
    weatherLive = applyWeather(settings.weather, lighting, scene, sun, sky)
    scene.environment = skyEnvironment.update(lighting, weatherLive.sunIntensity)
    effects.setWeather(weatherLive.snowDensity, weatherLive.windEast, weatherLive.windSouth, lighting)
    ui.weatherCue.hidden = settings.weather !== 'flat'
    if (game.stageReady && game.stage.snow) {
      game.stage.snow.setSun(lighting.sunDirection, lighting.sunColor)
      game.stage.snow.setFog(lighting.fogDensity, lighting.fogColor)
    }
  }
  // Choosing a graphics level by hand clears the step-down after a GPU reset.
  if (key === 'quality') {
    try {
      localStorage.removeItem(KEYS.autoCap)
    } catch {
      /* ignore */
    }
  }
  if (all || key === 'viewDistance') setViewDistance?.(settings.viewDistance)
  if (all || key === 'landingAssist') if (game.stageReady) game.stage.env.assist = settings.landingAssist
  if (key === 'npcs') game.npcs?.setVisible(settings.npcs)
  if (all || key === 'shadows') syncForestShade()
  if (key === 'shadows') {
    renderer.shadowMap.enabled = shadowsOn(settings, quality)
    // Materials compile with or without shadow code; recompile them.
    recompileMaterials(scene)
  }
}
/** Canopy shade on the snow takes over where the shadow map ends (everywhere when shadows are off). */
function syncForestShade() {
  if (shadowsOn(settings, quality) && !params.has('noshadows')) setForestShadeRange(shadowRange * 0.55, shadowRange * 0.9)
  else setForestShadeRange(-1, 0)
}
/** The pocket player's screen and lyrics; on lifts the line sits by the rider's ear. */
function updatePocket() {
  let head: { x: number; y: number } | null = null
  if (game.ride && rig.mode !== 'first') {
    skierView.eye.getWorldPosition(headOnScreen).project(camera)
    const { x, y, z } = headOnScreen
    if (z < 1 && Math.abs(x) < 0.95 && Math.abs(y) < 0.95) head = { x: ((x + 1) / 2) * window.innerWidth, y: ((1 - y) / 2) * window.innerHeight }
  }
  pocket.update({ riding: Boolean(game.ride), head, hideLyrics: menuWasOpen || !ui.titleScreen.hidden, lyricsOn: settings.lyrics })
}
createSettingsPanel(ui.settings, settings, quality.level, (next, key) => {
  writeSettings(next)
  applySetting(key)
}, hardwareTier?.reason)
/** Touch or keyboard layout: body class, minimal screen on Auto, hints and the controls guide. */
function applyInputMode() {
  document.body.classList.toggle('touch', game.mobile)
  hudMin = minimalHud(settings, game.mobile)
  document.body.classList.toggle('hud-min', hudMin)
  guide.select(controls.gamepad ? 'pad' : game.mobile ? 'touch' : 'keys')
  $('#runs .menu-lead').textContent = game.mobile
    ? 'Tap a trail on the map to go there, or pick one from the list.'
    : 'Hover a trail for its name. Click to go there, or pick one from the list.'
}
applyInputMode()
controls.onTouchChange((touch) => {
  game.mobile = touch
  applyInputMode()
})
let padHelpShown = false
/** Follow the last used input without taking away access to other control guides. */
function showPadHelp() {
  if (padHelpShown === controls.gamepad) return
  padHelpShown = controls.gamepad
  document.body.classList.toggle('pad-navigation', padHelpShown)
  $('#btn-resume kbd').textContent = padHelpShown ? 'B / ○' : 'Esc'
}



applySetting()
const clock = createClock()
// Render smoothing: the rider and camera draw a blend of the last two physics steps.
clock.history = createPoseHistory()
/** `?nosmooth` draws the newest step as before, for side-by-side comparison. */
const smoothMotion = !params.has('nosmooth')
const viewState = createSkiState()
const viewAir = {} as NonNullable<SkiState['air']>
/** The skier as drawn this frame: the sim state with motion blended between steps. */
function skierForView(): SkiState {
  if (sled.riding) return game.skier
  return smoothMotion ?  blendState(clock.history!, game.skier, renderAlpha(clock), viewState, viewAir) : game.skier
}
let menuWasOpen = false
let soundScene: ReturnType<typeof createSoundScene> | null = null
let soundSceneFor: unknown = null
let soundSceneAge = 0
let titleSpin = 2.4
let titleWasShown = false
let minimap: ReturnType<typeof createMinimap> | null = null
let trailMap: ReturnType<typeof createTrailMap> | null = null
let devView: ReturnType<typeof createSlopeView> | null = null
let pitchLocked = false
let crashShown = false

const resize = () => fitToWindow(camera, renderer)
window.addEventListener('resize', resize)
for (const [id, action] of [
  ['#btn-menu', 'pause'],
  ['#btn-resume', 'pause'],
  ['#btn-reset', 'reset'],
  ['#btn-marker', 'markerBack'],
  ['#btn-camera', 'camera'],
  ['#btn-map', 'map'],
  ['#btn-info', 'debug'],
  ['#btn-runs', 'runs'],
  ['#btn-skip', 'skip'],
  ['#btn-close-runs', 'runs'],
  ['#btn-style', 'style'],
  ['#btn-settings', 'settings'],
  ['#btn-challenges', 'challenges'],
  ['#btn-title', 'title'],
  ['#btn-player', 'player'],
] as const) {
  $(id).addEventListener('click', () => controls.push(action))
}
// Runs on a narrow portrait screen: the map or the list, one at a time.
for (const tab of document.querySelectorAll<HTMLButtonElement>('.runs-view button')) {
  tab.addEventListener('click', () => {
    ui.runs.dataset.view = tab.dataset.view
    for (const other of document.querySelectorAll('.runs-view button')) other.setAttribute('aria-pressed', String(other === tab))
    trailMap?.resize()
  })
}
// Small screens keep the controls guide behind a button in the pause menu.
$('#btn-guide').addEventListener('click', () => {
  const open = ui.menu.classList.toggle('show-guide')
  $('#btn-guide').setAttribute('aria-expanded', String(open))
  if (open) $('.pause-guide').scrollIntoView({ behavior: 'smooth', block: 'start' })
})
// Fullscreen where the browser allows it (not iPhone Safari: add to the home screen there).
if (fullscreenSupported()) {
  const button = $('#btn-fullscreen')
  button.hidden = false
  button.addEventListener('click', () => void toggleFullscreen())
  onFullscreenChange((on) => button.setAttribute('aria-pressed', String(on)))
}
const screenWake = createScreenWake()
// From the pause menu: back to skiing with the player open.
$('#btn-pause-player').addEventListener('click', () => {
  controls.push('pause')
  controls.push('player')
})
resize()
boot()

function titleActions() {
  return {
    // The first Free ski of a visit stops at the pick (skis or board, and the rider); after that it goes straight in.
    play: () => (riderPicked ? startFreeSki() : dropIn.show()),
    learn: () => startTutorial(),
    challenges: () => openChallenges(),
    rider: () => openPanel(ui.style),
    settings: () => openPanel(ui.settings),
  }
}

/** From the title (or the pick) to the chair: the opening film, then skiing. */
function startFreeSki() {
  riderPicked = true
  dropIn.hide()
  ui.titleScreen.hidden = true
  lifts.arriveByChair()
}

function showTitle() {
  hideOverlays()
  dropIn.hide()
  renderTitle(ui.titleScreen, game.goals?.summary() ?? null, Boolean(game.goals), titleActions(), !coach.done)
  ui.titleScreen.hidden = false
}



async function boot() {
  // Review links (`?park`, `?ride`, `?at`) and test slopes go straight in.
  const skipTitle = ['dev', 'park', 'ride', 'at', 'perf', 'demo'].some((key) => params.has(key))
  if (skipTitle) ui.titleScreen.hidden = true
  else renderTitle(ui.titleScreen, null, false, titleActions(), !coach.done)
  const status = (message: string, done: number) => {
    // The rider GLB starts once the height grids (the bulk of the world data) are in.
    if (done >= 0.5) releaseRiderAsset()
    ui.status.textContent = message
    setTitleStatus(ui.titleScreen, message, done)
  }
  if (params.has('dev')) {
    releaseRiderAsset()
    startDev('pitch')
  } else {
    try {
      const base = `${import.meta.env.BASE_URL}${mountain.dataFolder}`
      // Hand-modelled scenery and the location's own code load alongside the world data; scenery never rejects.
      const [world, scenery, buildStage] = await Promise.all([
        mountain.loadWorld(base, status).finally(releaseRiderAsset),
        loadSceneryAssets(),
        mountain.loadStage(),
      ])
      perf.phase('loadWorld')
      // Building the stage blocks the page: paint the message first.
      status(mountain.buildingMessage, 0.85)
      await nextPaint()
      startLocation(world, buildStage, scenery)
      perf.phase('startLocation')
      setTitleStatus(ui.titleScreen, 'Preparing shaders…', 0.95)
      await warmShaders(renderer, scene, camera)
      perf.phase('shaders')
      if (!skipTitle) showTitle()
    } catch (error) {
      releaseRiderAsset()
      console.error(error)
      ui.status.textContent = `${mountain.name} data not found. Showing test slopes.`
      startDev('pitch')
      setTimeout(() => (ui.status.textContent = ''), 5000)
    }
  }
  startFrameLoop((dt, smoothedMs, rawMs) => {
    if (frameWatch.sample(rawMs, game.stageReady && !game.ride && !game.pause && ui.titleScreen.hidden && !overlaysOpen())) lightenForSlowFrames()
    tick(dt, smoothedMs)
    telemetry?.frame(rawMs, frameInput)
  })
}

function startLocation(world: World, buildStage: StageBuilder, scenery?: SceneryAssets) {
  ui.status.textContent = mountain.buildingMessage
  scene.add(apexRoot)
  const apex = buildStage(world, apexRoot, lighting, { quality, viewDistance: settings.viewDistance, ski: SKI_MODELS[outfit.model], location: mountain, phase: perf.phase, scenery })
  game.stage = apex.stage
  game.stage.env.assist = settings.landingAssist
  sled.setStage(game.stage.sled ?? null, game.stage.slope.sampleTerrain)
  game.stageReady = true
  applySetting('weather')
  setViewDistance = apex.setViewDistance
  runNameHere = apex.surface.runNameAt
  perf.phase('stage')
  game.goals = createGoals({ world, stage: game.stage, scene: apexRoot, parkSites: apex.parkSites, runNameAt: apex.surface.runNameAt, version: VERSION })
  perf.phase('goals')
  game.npcs = createNpcs(apexRoot, game.goals.routes(), game.stage.slope.sampleTerrain, { sampleSurface: game.stage.env.sampleSurface }, quality.npcCount, world.course.spawn)
  game.npcs.setVisible(settings.npcs)
  perf.phase('npcs')
  stylePanel.refresh()
  game.course = spawnOverride(world.course, world.resort.runs, apex.surface.runNameAt)
  lookout = mountain.id === 'backcountry' ? createLookout(world, game.stage) : null
  controls.setBinoculars(Boolean(lookout))
  ui.credits.innerHTML = mountain.credits(world)
  $('#pause-credits').innerHTML = ui.credits.innerHTML
  ui.mapPanel.hidden = !mapWanted
  const { grid, resort } = world
  perf.phase('credits')
  const runs = pickableRuns(resort)
  // The maps also name the glades (area runs), which are not timed runs.
  const mapRuns = [...runs, ...resort.runs.filter((run) => run.glade)]
  const skiRun = (run: Run) => {
    leaveDemoPark()
    flow.setFreeSki()
    game.course = (run.glade ? courseForGlade(run, grid.heightAt) : null) ?? courseForRun(resort, run)
    restartFromMenu()
  }
  const tripTrail = (selection: TrailSelection) => {
    if (!selection) return
    if (selection.kind === 'run') skiRun(selection.run)
    else startPark(selection.site)
  }
  minimap?.dispose()
  minimap = createMinimap(ui.map, ui.mapLocation, apex.surface.runNameAt, { width: grid.width, depth: grid.depth, resort, hillshade: world.hillshade }, {
    runs: mapRuns,
    parks: apex.parkSites,
    onTrip: tripTrail,
  })
  const selectTrail = (selection: TrailSelection) => {
    trailMap?.setSelection(selection)
    syncTrailListSelection(ui.runList, selection)
    renderTrailDetail(ui.trailDetail, selection, { skiRun, skiPark: startPark, lengthOf: (run) => trailMap?.runLength(run) ?? 0 })
  }
  trailMap?.dispose()
  trailMap = createTrailMap(ui.trailMap, { width: grid.width, depth: grid.depth, resort, hillshade: world.hillshade }, {
    runs: mapRuns,
    parks: apex.parkSites,
    onSelect: selectTrail,
    onTrip: tripTrail,
  })
  buildRunMenu(ui.runList, runs, skiRun, (run) => selectTrail({ kind: 'run', run }))
  apexStage = game.stage
  buildParkMenu(ui.runList, apex.parkSites, startPark, apex.setLayout, enterDemoPark, (site) => selectTrail({ kind: 'park', site }))
  if (params.has('demo')) queueMicrotask(enterDemoPark)
  const parkParam = params.get('park')?.toLowerCase()
  const parkStart = parkParam ? apex.parkSites.find((site) => site.name.toLowerCase().startsWith(parkParam)) : null
  if (parkStart) queueMicrotask(() => startPark(parkStart))
  perf.phase('menus')
  ui.slopes.hidden = true
  ui.status.textContent = ''
  spawn()
  perf.phase('spawn')
  // `?ride=<lift name>` starts on that lift, for review.
  const rideName = params.get('ride')?.toLowerCase()
  const rideLift = rideName ? resort.lifts.find((lift) => lift.name.toLowerCase().startsWith(rideName)) : null
  if (rideLift) lifts.startRide(rideLift)
}

function startDev(id: (typeof PRESETS)[number]['id']) {
  devView?.dispose()
  if (devView) scene.remove(devView.object)
  const slope = createPreset(id)
  devView = createSlopeView(slope)
  scene.add(devView.object)
  ui.titleScreen.hidden = true
  game.stage = { slope, world: null, trunks: null, buildings: null, snow: null, ride: null, features: () => [], env: { ski: SKI_MODELS[outfit.model], assist: settings.landingAssist }, update() {}, describe: () => '' }
  game.stageReady = true
  game.course = null
  ui.title.textContent = `Test slope · ${slope.label}`
  if (ui.status.textContent === 'Loading…') ui.status.textContent = ''
  ui.mapPanel.hidden = true
  $('#btn-runs').hidden = true
  $('#btn-map').hidden = true
  ui.slopes.hidden = false
  ui.slopes.innerHTML = ''
  PRESETS.forEach((preset, i) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = `${i + 1} ${preset.label}`
    button.setAttribute('aria-pressed', String(preset.id === id))
    button.addEventListener('click', () => startDev(preset.id))
    ui.slopes.append(button)
  })
  spawn()
}

function restartFromMenu() {
  hideOverlays()
  game.pause = null
  ui.fade.classList.remove('on')
  spawn()
}

/** Apex scenery, goals and other skiers: hidden while in the demo park. */
const apexRoot = new THREE.Group()
let apexStage: Stage | null = null
let demo: ReturnType<typeof buildDemoPark> | null = null

function enterDemoPark() {
  if (!apexStage) return
  flow.setFreeSki()
  if (!demo) {
    demo = buildDemoPark(lighting, SKI_MODELS[outfit.model], settings.landingAssist, quality.level === 'low' ? 0.55 : 0.4)
    scene.add(demo.root)
  }
  demo.stage.env.ski = SKI_MODELS[outfit.model]
  demo.stage.env.assist = settings.landingAssist
  apexRoot.visible = false
  demo.root.visible = true
  game.stage = demo.stage
  ui.mapPanel.hidden = true
  game.course = {
    spawn: { ...demo.spawn },
    startLift: null,
    startRun: { id: 'demo-park', name: 'Demo park', difficulty: 'park', groomed: true, kind: 'line', parts: [] },
  }
  restartFromMenu()
}

/** Back to Apex from the demo park (no-op when already there). */
function leaveDemoPark() {
  if (!demo?.root.visible || !apexStage) return
  demo.root.visible = false
  apexRoot.visible = true
  game.stage = apexStage
  ui.mapPanel.hidden = !mapWanted
}

function startPark(site: ParkSite) {
  leaveDemoPark()
  flow.setFreeSki()
  game.course = {
    // Dropped in at the top of the park, straight down the main line and already rolling.
    spawn: dropInSpawn(site),
    startLift: null,
    startRun: { id: site.id, name: site.name, difficulty: 'park', groomed: true, kind: 'line', parts: [site.line] },
  }
  restartFromMenu()
}

/** `keepCamera`: coming off a lift, ease the camera from its arrival shot instead of cutting. */
function spawn(keepCamera = false, at?: Spawn) {
  game.stage.env.turnModel = turnModel
  // Judged comps score every air off their features, even a short straight one.
  game.stage.env.judgedAirs = game.challenge.kind === 'event' && !isRaceFormat(game.challenge.course.def.format)
  game.ride = null
  sled.end()
  ui.ride.hidden = true
  cinematic.end()
  if (game.course) game.stage.slope.spawn = game.course.spawn
  // A marker return starts there once; the slope keeps its own start for the next restart.
  const home = game.stage.slope.spawn
  if (at) game.stage.slope.spawn = at
  if (game.skier) resetSkier(game.skier, game.stage.slope)
  else game.skier = createSkier(game.stage.slope)
  game.stage.slope.spawn = home
  clock.accumulator = 0
  game.session = createSession(game.challenge)
  runout.cancel()
  race.begin(game.challenge, game.session)
  comp.begin(game.challenge)
  game.goals?.resetGates()
  hudPeek.poke(performance.now())
  tricks.resetTotal()
  game.goals?.lapReset()
  parkPace.reset()
  // Races are timed, not judged: no trick cards or combos on the course.
  tricks.setMuted(game.challenge.kind === 'event' && isRaceFormat(game.challenge.course.def.format))
  effects.clear()
  game.stage.snowDeform?.stamper.reset()
  sound.reset()
  haptics.reset()
  gearDrops.clear()
  game.skier.missingSkis = false
  game.skier.missingPoles = false
  if (!keepCamera) {
    // A lift's held shot (arrival or boarding) must not outlive the ride: starting an event from a chair left the camera behind.
    rig.releaseShot()
    rig.snap()
  }
  if (game.challenge.kind !== 'free') {
    const best = game.goals?.progress.bests[game.challenge.id]
    const score = game.challenge.kind === 'park' || (game.challenge.kind === 'event' && ['moguls', 'aerials'].includes(game.challenge.course.def.format))
    ui.title.textContent =
      game.challenge.kind === 'park'
        ? `${game.challenge.site.name} · score attack`
        : game.challenge.kind === 'slalom'
          ? `${game.challenge.run.name} · slalom · gate 1/${game.challenge.gates.length}`
          : game.challenge.kind === 'event'
            ? flow.eventTitle(game.challenge, 0)
            : `${game.challenge.run.name} · timed run`
    ui.best.textContent = best === undefined ? '–' : score ? `${best.toLocaleString()}` : formatTime(best)
  } else if (game.course?.startRun) {
    const best = bests[game.course.startRun.name]
    ui.title.textContent = `${game.course.startRun.name}${game.course.startLift ? ` · from ${game.course.startLift.name}` : ''}`
    ui.best.textContent = best ? formatTime(best) : '–'
  }
}

function startTutorial() {
  leaveDemoPark()
  const bunny = game.goals?.tutorial()
  if (!bunny) return
  flow.setFreeSki()
  game.course = bunny.course
  game.tutorialLine = bunny.line
  hideOverlays()
  game.pause = null
  ui.fade.classList.remove('on')
  spawn()
  coach.start()
}



function openPanel(panel: HTMLElement) {
  for (const other of sidePanels) other.hidden = other !== panel
  panel.hidden = false
  stylePanel.setVisible(panel === ui.style)
  if (panel === ui.runs) trailMap?.resize()
  panel.querySelector<HTMLButtonElement>('header button, header .close, #btn-close-runs')?.focus()
}

function closeSidePanels() {
  for (const panel of sidePanels) panel.hidden = true
  stylePanel.setVisible(false)
}

function openChallenges() {
  if (!game.goals) return
  renderChallenges(ui.challenges, game.goals.challengeData(flow.startChallenge), game.goals.progress, () => (ui.challenges.hidden = true))
  openPanel(ui.challenges)
}















function handleActions() {
  for (const action of controls.takeActions()) {
    if (binoculars.open) {
      // While the glasses are up: Esc / V / Start put them away, Enter drops in, the rest waits.
      if (action === 'pause' || action === 'binoculars' || action === 'runs') binoculars.hide()
      else if (action === 'skip') binoculars.confirm()
      else if (action === 'debug') ui.debug.hidden = !ui.debug.hidden
      continue
    }
    // From the pause menu on the backcountry, Runs & parks is the binoculars: close the menu and raise them.
    const onLookout = Boolean(lookout && game.stage === lookout.stage)
    if ((action === 'binoculars' || action === 'runs') && onLookout && !ui.menu.hidden && !sidePanels.some((panel) => !panel.hidden)) {
      ui.menu.hidden = true
      openBinoculars()
      continue
    }
    if (action === 'binoculars' || (action === 'runs' && lookout && binocularsAllowed())) {
      openBinoculars()
      continue
    }
    if (action === 'pause') {
      const side = sidePanels.find((panel) => !panel.hidden)
      if (side) {
        closeSidePanels()
        if (!ui.menu.hidden) $('#btn-resume').focus()
        continue
      }
      if (!ui.titleScreen.hidden) {
        // Esc on the pick goes back to the title menu.
        if (dropIn.open) showTitle()
        continue
      }
      if (!ui.results.hidden) {
        flow.dismissResults()
        continue
      }
      const closing = !ui.menu.hidden
      ui.menu.hidden = closing
      if (!closing) {
        $('#pause-location').textContent = ui.title.textContent
        const ticket = game.goals?.ticket()
        $('#pause-ticket').hidden = !ticket
        if (ticket && game.goals) $('#pause-ticket').innerHTML = ticketHtml(ticket, game.goals.progress.stoke ?? 0)
        ui.menu.classList.remove('show-guide')
        $('#btn-guide').setAttribute('aria-expanded', 'false')
        $('#btn-marker').hidden = sessionMarker?.stage !== game.stage
        $('#btn-map').hidden = !game.stage.world
        $('#btn-map').setAttribute('aria-pressed', String(!ui.mapPanel.hidden))
        $('#btn-challenges').hidden = !game.goals
        $('#btn-title').hidden = !apexStage
        $('#btn-runs').innerHTML = lookout && game.stage === lookout.stage ? 'Binoculars <kbd>V</kbd>' : 'Runs &amp; parks <kbd>T</kbd>'
        guide.select(controls.gamepad ? 'pad' : game.mobile ? 'touch' : 'keys')
        $('#btn-resume').focus()
      }
    } else if (action === 'title') {
      if (!game.stage.world && apexStage?.world) {
        leaveDemoPark()
        flow.setFreeSki()
        game.course = apexStage.world.course
        spawn()
      }
      if (game.stage.world) showTitle()
    } else if (action === 'reset') {
      if (!ui.titleScreen.hidden) continue
      ui.menu.hidden = ui.results.hidden = true
      closeSidePanels()
      game.pause = null
      ui.fade.classList.remove('on')
      spawn()
    } else if (action === 'markerSet') {
      dropMarker()
    } else if (action === 'markerBack') {
      backToMarker()
    } else if (action === 'camera') {
      const next = rig.mode === 'follow' ? 'first' : rig.mode === 'first' ? 'orbit' : 'follow'
      rig.setMode(next, game.skier)
      skierView.setFirstPerson(next === 'first')
      document.body.classList.toggle('first-person', next === 'first')
      $('#camera-label').textContent = `Camera · ${next === 'first' ? 'First person' : next === 'orbit' ? 'Orbit' : 'Follow'}`
    } else if (action === 'player') {
      pocket.toggle()
      $('#btn-player').setAttribute('aria-pressed', String(pocket.open))
    } else if (action === 'prevTrack') {
      music.prev()
    } else if (action === 'nextTrack') {
      music.next()
    } else if (action === 'debug') {
      ui.debug.hidden = !ui.debug.hidden
      $('#btn-info').setAttribute('aria-pressed', String(!ui.debug.hidden))
    } else if (action === 'map' && game.stage.world) {
      mapWanted = ui.mapPanel.hidden
      ui.mapPanel.hidden = !mapWanted
      $('#btn-map').setAttribute('aria-pressed', String(!ui.mapPanel.hidden))
    } else if (action === 'runs' || action === 'style' || action === 'settings' || action === 'challenges') {
      if ((action === 'runs' || action === 'challenges') && !apexStage) continue
      const panel = { runs: ui.runs, style: ui.style, settings: ui.settings, challenges: ui.challenges }[action]
      if (panel.hidden) {
        if (action === 'challenges') openChallenges()
        else openPanel(panel)
      } else {
        closeSidePanels()
        if (!ui.menu.hidden) $('#btn-resume').focus()
      }
    } else if (action === 'sled' && ui.titleScreen.hidden && !overlaysOpen()) {
      sled.press()
    } else if (action === 'skip' && sled.riding && !overlaysOpen()) {
      sled.toggleAuto()
    } else if (action === 'skip' && game.ride && !overlaysOpen()) lifts.skipRide()
    else if (action.startsWith('slope') && !game.stage.world) {
      const preset = PRESETS[Number(action.slice(5)) - 1]
      if (preset) startDev(preset.id)
    }
  }
}

/**
 * One frame. The order is fixed: menus and actions, music, then either the
 * menu backdrop or play (the sim or a lift ride or a fade), the world around
 * the skier, and last everything drawn (views, camera, effects, HUD).
 */
function tick(dt: number, frameMs: number) {
  const menuOpen = syncMenus()
  frameInput = null
  updateMusic(dt, menuOpen)
  if (menuOpen) {
    markerHud.update(0)
    drawMenuBackdrop(dt)
    renderer.render(scene, camera)
    return
  }
  if (binoculars.open) {
    drawBinoculars(dt)
    return
  }
  if (titleWasShown) {
    titleWasShown = false
    rig.snap()
  }
  game.elapsed += dt
  const input = readPlayInput()
  frameInput = input
  const { steps, pose } = stepPlay(dt, input)
  stepWorld(dt)
  present(dt, frameMs, input, pose, steps)
}

/** Gamepad menu navigation, queued actions, and what changes when a menu opens or closes. Returns whether a menu is open. */
function syncMenus(): boolean {
  const overlay = activeOverlay()
  menuNavigation.sync(overlay)
  for (const command of controls.pollGamepad(Boolean(overlay) || binoculars.open)) {
    if (binoculars.open) {
      if (command === 'accept') binoculars.confirm()
      else if (command === 'back') binoculars.hide()
    } else if (command === 'back') controls.push('pause')
    else menuNavigation.move(command)
  }
  handleActions()
  const nextOverlay = activeOverlay()
  menuNavigation.sync(nextOverlay)
  showPadHelp()
  const menuOpen = Boolean(nextOverlay)
  // Keep the screen on while skiing; menus and the title let it sleep.
  screenWake.set(!menuOpen)
  if (menuOpen !== menuWasOpen) {
    controls.clear()
    game.skier.jumpHeld = false
    game.skier.popCharge = 0
    game.skier.windup = 0
    menuWasOpen = menuOpen
    sound.pause(menuOpen)
    sound.ui(menuOpen ? 'open' : 'close')
    document.body.classList.toggle('paused', menuOpen)
    $('#btn-menu').setAttribute('aria-expanded', String(menuOpen))
    if (!menuOpen) ui.canvas.focus()
  }
  return menuOpen
}

function updateMusic(dt: number, menuOpen: boolean) {
  music.update({
    dt,
    menu: menuOpen,
    riding: Boolean(game.ride),
    speed: game.skier.speed,
    slopeDeg: (game.skier.pitch * 180) / Math.PI,
    airborne: !game.skier.grounded && !game.skier.rail,
    airTime: game.skier.air?.time ?? 0,
    onRail: Boolean(game.skier.rail),
    inPark: game.skier.surface.kind === 'park',
    crashed: game.skier.crashed > 0,
    trickSeq: game.skier.trick?.seq ?? 0,
  })
}

/** Behind the title: a slow pan from where the skier stands. Behind other menus: the paused follow camera. */
function drawMenuBackdrop(dt: number) {
  if (!ui.titleScreen.hidden && game.stage.world) {
    // Title backdrop: a slow pan around the view from where the skier stands.
    titleSpin += dt * 0.035
    camera.position.set(game.skier.x, game.skier.y + 16, game.skier.z)
    camera.lookAt(game.skier.x + Math.sin(titleSpin) * 500, game.skier.y - 70, game.skier.z + Math.cos(titleSpin) * 500)
    sky.position.copy(camera.position)
    SIGHT_LINE.from.value.copy(camera.position)
    SIGHT_LINE.to.value.copy(camera.position)
    game.stage.update(camera.position)
    if (settings.npcs) game.npcs?.update(dt, camera.position, game.skier)
    titleWasShown = true
  } else {
    if (titleWasShown) {
      titleWasShown = false
      rig.snap()
    }
    rig.update(skierForView(), game.stage.slope.sampleTerrain, 0, game.ride ? undefined : cameraBlocked, skierView.eye, skierView.object, null)
  }
}

function readPlayInput() {
  const input = controls.read()
  // A tuck (W) held into a jump should not become a flip: flips need a fresh press in the air.
  if (game.skier && !game.skier.grounded) {
    if (pitchLocked && !input.pitch) pitchLocked = false
    if (pitchLocked) input.pitch = 0
  } else pitchLocked = Boolean(input.pitch)
  return input
}

/** Advance play one frame: a lift ride, a fade, the start gate, or the ski sim and what reacts to it. */
function stepPlay(dt: number, input: ReturnType<typeof controls.read>): { steps: number; pose: SkierPose } {
  let steps = 0
  game.stage.advanceLifts?.(dt, game.ride && input.tuck ? game.ride.lift.id : undefined, game.ride ? { liftId: game.ride.lift.id, s: game.ride.s } : null)
  let pose: SkierPose = 'ski'
  if (game.ride) {
    hints.clear()
    pose = lifts.stepRide(dt, input.tuck)
    if (game.ride) lifts.arrivalShot(game.ride)
  } else if (game.pause) {
    if (game.elapsed >= game.pause.until) {
      const done = game.pause.then
      game.pause = null
      done()
    }
  } else if (sled.riding) {
    hints.clear()
    sled.step(dt, input)
    pose = 'sled'
  } else if ((race.input(input, game.skier, dt), comp.input(input, game.skier, race.holding, dt), runout.input(input), race.holding)) {
    // Held in the start gate until GO.
  } else {
    perf.begin()
    // Park features only stand in the parks (and the demo park); the race and mogul courses ride without the assist.
    const features = game.stage.features()
    const parked = features.length > 0 && (game.challenge.kind !== 'event' || game.challenge.course.def.format === 'aerials')
    const paceStrength = parked && settings.landingAssist ? 1 : 0
    const rails = game.stage.env.rails ?? []
    const trees = game.stage.trunks ? checkTreeContact : undefined
    // The park assist runs after every physics step (takeoffs are a single step).
    const afterStep = parked
      ? (fromX: number, fromZ: number) => {
          trees?.(fromX, fromZ)
          parkPace.step(game.skier, input, features, rails, clock.fixedDt, paceStrength)
        }
      : trees
    steps = advance(clock, game.skier, input, game.stage.slope.sampleTerrain, dt, game.stage.env, afterStep)
    game.paceCue = parked ? parkPace.cue : null
    const landed = parked ? parkPace.takeLanding() : null
    if (landed) parkHud.landed(landed, performance.now())
    perf.lap('sim')
    const newTrick = tricks.onTrick(game.skier.trick, landed?.outcome ?? null)
    if (newTrick && game.skier.trick) game.goals?.onTrick(game.skier.trick)
    if (newTrick && game.skier.trick) chairCrowd.onTrick(game.skier.trick)
    if (newTrick && game.skier.trick?.kind === 'air') {
      comp.onTrick(game.skier.trick)
      rig.landingImpulse(game.skier.trick)
      haptics.landing(game.skier.trick)
    }
    // Riding on toward the next feature holds the combo open, so a whole park line links.
    const lineAhead = parked && game.skier.speed > 3 && Boolean(game.paceCue || approachAim(features, rails, game.skier.x, game.skier.z, -Math.sin(game.skier.heading), Math.cos(game.skier.heading), 60))
    tricks.update(dt, game.skier.grounded && !game.skier.rail, lineAhead, game.skier.speed)
    if (game.skier.mode === 'crashed' && !crashShown) {
      crashShown = true
      tricks.crash()
      // Speed events: a fall between start and finish is a DNF, as in a real race.
      if (game.challenge.kind === 'event' && game.challenge.course.def.bailIsDnf && game.session.timing && !game.session.finished) flow.endChallenge('Crashed: DNF')
    }
    if (game.skier.mode !== 'crashed') crashShown = false
    for (const event of game.session.step(game.skier, dt)) flow.onSessionEvent(event)
    raceHud.setCue(offCourseCue(game.challenge, game.session, game.skier, game.goals?.courseLane(game.challenge) ?? 0))
    runout.step(game.skier, dt)
    race.record(game.skier)
    coach.update(game.skier, input, dt)
    hints.update(game.skier, input, dt, game.challenge.kind === 'free' && !coach.active && !game.tutorialLine && ui.coach.hidden && Boolean(game.stage.world))
    flow.coachTips()
    flow.checkEvents()
  }
  return { steps, pose }
}

/** Other skiers, goals and the ghost: they run during rides too, not in a fade. */
function stepWorld(dt: number) {
  if (settings.npcs && !game.pause) {
    for (const contact of game.npcs?.update(dt, camera.position, game.skier) ?? []) {
      if (contact.kind === 'nearMiss') {
        sound.nearMiss(contact.closing)
        haptics.nearMiss(contact.closing)
      } else if (contact.kind === 'bump') {
        sound.nearMiss(contact.closing * 0.7)
        haptics.nearMiss(contact.closing * 0.85)
      }
    }
  }
  game.goals?.setGhost(race.ghost())
  if (game.goals && !game.pause) {
    const found = game.goals.frame(game.skier, dt, Boolean(game.ride) || sled.riding, camera.position)
    if (found) {
      tricks.show(found.title, found.detail, 'bank')
      if (found.detail.includes('unlocked')) stylePanel.refresh()
    }
  }

}

/** Everything drawn this frame, from the smoothed skier: rider, gear, camera, light, scenery, sound, effects, HUD. */
function present(dt: number, frameMs: number, input: ReturnType<typeof controls.read>, pose: SkierPose, steps: number) {
  const onSled = sled.riding
  const ground = game.ride || onSled ? null : game.stage.slope.sampleTerrain(game.skier.x, game.skier.z)
  const view = skierForView()
  sled.present(dt)
  skierView.update(view, input, game.ride ? null : onSled ? sled.seatGround() : game.stage.slope.sampleTerrain(view.x, view.z), pose, dt, onSled ? sled.riderPose(dt) : undefined)
  const sledNow = sled.state
  if (!game.pause) effects.sled(dt, sledNow, onSled)
  sound.sled(sledNow && !game.pause ? { rpm: sledNow.rpm, load: sledNow.load, speed: sledNow.speed, powder: sledNow.grounded ? sledNow.powder : 0, carve: sledNow.carve, distance: onSled ? 2 : Math.hypot(camera.position.x - sledNow.x, camera.position.y - sledNow.y, camera.position.z - sledNow.z) } : null)
  if (!game.pause && !onSled) {
    gearDrops.update(
      game.skier,
      (x, z) => game.stage.slope.sampleTerrain(x, z)?.height ?? null,
      outfit.model === 'snowboard',
      dt,
    )
  }
  const travel = Math.hypot(game.skier.vx, game.skier.vz)
  const approach =
    !game.ride && !game.pause && game.skier.grounded && !game.skier.rail && game.skier.crashed <= 0 && travel > 3
      ? approachAim(
          game.stage.features(),
          game.stage.env.rails ?? [],
          game.skier.x,
          game.skier.z,
          game.skier.vx / travel,
          game.skier.vz / travel,
          40,
        )
      : null
  rig.update(
    view,
    game.stage.slope.sampleTerrain,
    dt * sled.cameraPace,
    game.ride ? undefined : cameraBlocked,
    skierView.eye,
    skierView.object,
    approach ? { x: approach.x, z: approach.z, strength: approach.kind === 'rail' ? 0.2 : 0.14, distance: approach.distance, jump: approach.kind === 'jump' } : null,
  )
  sky.position.copy(camera.position)
  // Shadow box sits ahead of the skier along the view.
  sunFocus.set(view.x - camera.position.x, 0, view.z - camera.position.z).setLength(35)
  sunFocus.x += view.x
  sunFocus.y += view.y
  sunFocus.z += view.z
  followSun(sun, lighting, sunFocus)
  perf.begin()
  SIGHT_LINE.from.value.copy(camera.position)
  SIGHT_LINE.to.value.set(view.x, view.y + 1.1, view.z)
  game.stage.update(camera.position)
  perf.lap('update')
  const gust = weatherGust(weatherLive, performance.now() * 0.001)
  soundSceneAge += dt
  if (soundSceneAge > 0.2 && game.stageReady) {
    if (soundSceneFor !== game.stage) {
      soundScene = createSoundScene(game.stage)
      soundSceneFor = game.stage
    }
    // Weather wind as one number: a storm gust is about 3.5, a bluebird breeze under 0.2.
    sound.setScene(soundScene!.sample(game.skier.x, game.skier.y, game.skier.z, Math.hypot(gust.windEast, gust.windSouth) / 3.2, soundSceneAge))
    sound.setKey(music.key())
    soundSceneAge = 0
  }
  sound.update(game.skier, lifts.rideSound())
  chairCrowd.update(dt)
  if (!game.ride && !game.pause) haptics.update(game.skier, performance.now())
  effects.setWeather(weatherLive.snowDensity * (1 + gust.strength * 0.2), gust.windEast, gust.windSouth, lighting)
  setHaze(scene, hazeDensity(gust.visibility))
  driftClouds(dt, gust.windEast, gust.windSouth)
  effects.setWorld(game.ride ? null : game.stage.slope.sampleTerrain, game.stage.snowDeform?.stamper.field ?? null, game.stage.trunks)
  effects.update(dt, view, game.ride ? null : ground, camera, game.stage.snow, !renderer.shadowMap.enabled && rig.mode !== 'first')
  stepDeepSnow(dt, game.ride ? null : onSled ? sledTrackGround() : ground)
  // The landing ring is a third-person aid; in first person it fills the view.
  landingMarker.update(settings.landingRing && rig.mode !== 'first' && game.skier.air && !game.ride ? landingSpot(game.skier, game.skier.air, game.stage.slope.sampleTerrain, PHYSICS.gravity) : null, game.skier.air?.time ?? 0, dt)
  if (!ui.mapPanel.hidden) {
    const focus = rig.focus
    const pin = sessionMarker?.stage === game.stage ? sessionMarker.at : undefined
    minimap?.setCourse(game.challenge.kind === 'free' || game.challenge.kind === 'park' ? null : game.challenge.line)
    minimap?.draw(game.skier, game.ride?.lift.name, focus ? { x: camera.position.x, z: camera.position.z, tx: focus.x, tz: focus.z } : undefined, pin)
  }
  hud.update(frameMs, steps)
  // The flag belongs to the stage it was dropped on (the demo park and test slopes have their own coordinates).
  markerFlag.update(dt, game.skier.x, game.skier.z, camera.position, sessionMarker?.stage === game.stage)
  markerHud.update(game.ride || game.challenge.kind !== 'free' ? 0 : controls.markerProgress())
  updatePocket()
  perf.begin()
  renderer.render(scene, camera)
  perf.lap('render')
  perf.end(renderer, frameMs)
}

/** Under the sled: the snow its track presses (null in the air). */
function sledTrackGround(): SurfaceSample | null {
  const state = sled.state
  if (!state || !state.grounded) return null
  return game.stage.slope.sampleTerrain(state.x, state.z)
}

/** Ski imprints into the deformable snow field, and the patch that draws them. */
function stepDeepSnow(dt: number, ground: SurfaceSample | null) {
  const deep = game.stage.snowDeform
  if (!deep) return
  const onSled = sled.riding && sled.state
  if (onSled) {
    // The sled: the track's wide band, and a narrow groove from each ski ahead of it.
    const { side, forward } = skiFrame(onSled.heading, onSled.up)
    deep.stamper.pushSled({ x: onSled.x, z: onSled.z, forwardX: forward.x, forwardZ: forward.z, sideX: side.x, sideZ: side.z, sink: onSled.sink, loose: onSled.depth, skid: onSled.spinning ? 0.6 : Math.min(1, Math.abs(onSled.slip) / 4), grounded: Boolean(ground) })
  } else if (ground && !game.skier.offMap) {
    const board = outfit.model === 'snowboard'
    const { side } = skiFrame(game.skier.heading, ground.normal)
    const fast = Math.min(1, game.skier.speed / 6)
    deep.stamper.push({
      x: game.skier.x,
      z: game.skier.z,
      sideX: side.x,
      sideZ: side.z,
      stance: board ? 0 : 0.16,
      boardWidth: board ? 0.27 : 0,
      sink: game.skier.sink,
      loose: game.skier.surface.depth,
      skid: Math.min(1, (game.skier.mode === 'braking' ? Math.max(game.skier.skid, 0.7) : game.skier.skid) * fast),
      grounded: game.skier.grounded && !game.skier.rail && game.skier.crashed <= 0 && game.skier.y - ground.height < 0.4,
      crashed: game.skier.crashed > 0 && game.skier.grounded,
    })
  }
  deep.stamper.step(dt)
  deep.patch?.update(game.skier.x, game.skier.z)
  effects.setDeepSnowPatch(Boolean(deep.patch?.mesh.visible))
}




function cameraBlocked(x: number, z: number): boolean {
  return Boolean(game.stage.trunks?.hit(x, z, 1.6) || game.stage.buildings?.hit(x, z))
}

function checkTreeContact(fromX: number, fromZ: number) {
  const hit = resolveTreeContact(game.skier, fromX, fromZ, game.stage.trunks!, game.stage.slope.sampleTerrain)
  if (hit?.kind === 'crash') {
    tricks.show('Tree!', `${Math.round(hit.into * 3.6)} km/h impact`, 'crash')
    sound.treeHit(hit.into, true)
    effects.treeHit(hit.into, true)
  } else if (hit?.kind === 'brush') {
    // Knocked aside, still riding: wood and branches, no crash.
    sound.treeHit(hit.into, false)
    effects.treeHit(hit.into, false)
    haptics.nearMiss(hit.into * 1.2)
  }
}



/** The place name for marker notes: the run underfoot, else the stage title. */
/** The backcountry's starts and what makes a spot unsafe, for the binoculars. */
function createLookout(world: World, stage: Stage): NonNullable<typeof lookout> {
  const features = mountainFeatures(world)
  const { grid } = world
  const ground: LookGround = {
    width: grid.width,
    depth: grid.depth,
    heightAt: grid.heightAt,
    treeAt: (x, z, radius) => Boolean(stage.trunks?.hit(x, z, radius)),
    hazards: features.drops,
    keepClear: [
      ...features.hits.flatMap((hit) => hit.line.map(([x, z]) => ({ x, z, r: 16, reason: 'On a built hit' }))),
      ...features.park.line.map(([x, z]) => ({ x, z, r: features.park.halfWidth, reason: 'In the park: pick Park top' })),
    ],
    placeName: (x, z) => {
      // The zone down the main line at this height of the map, by name; the far walls are just off piste.
      const axis = features.mainLine[Math.max(0, Math.min(features.mainLine.length - 1, Math.round(z / 50)))]?.[0] ?? x
      if (Math.abs(x - axis) > 900) return null
      return features.zones.find((zone) => z >= zone.fromZ && z < zone.toZ)?.label || null
    },
  }
  return {
    ground,
    targets: features.dropPoints,
    summit: { x: features.summit.x, y: features.summit.height, z: features.summit.z },
    stage,
  }
}

/** Free skiing on the mountain the binoculars belong to, on the snow, with nothing else on screen. */
function binocularsAllowed(): boolean {
  return Boolean(lookout && game.stage === lookout.stage && game.challenge.kind === 'free' && !game.ride && !game.pause && ui.titleScreen.hidden && !overlaysOpen())
}

function openBinoculars() {
  if (!lookout || binoculars.open) return
  if (!binocularsAllowed()) {
    if (lookout && game.stage === lookout.stage && game.challenge.kind !== 'free' && ui.titleScreen.hidden) markerHud.show('info', 'Binoculars work in free ride', 'Leave the challenge first')
    return
  }
  if (!game.skier.grounded && !game.skier.rail) {
    markerHud.show('info', 'Land first', 'Then raise the binoculars')
    return
  }
  const eye = { x: game.skier.x, y: game.skier.y + 1.75, z: game.skier.z }
  // Look up at the summit from below; from up top, look out down the fall line.
  const { summit } = lookout
  const far = Math.hypot(summit.x - eye.x, summit.z - eye.z) > 450
  const look = far
    ? summit
    : { x: eye.x - Math.sin(game.skier.heading) * 600, y: eye.y - 260, z: eye.z + Math.cos(game.skier.heading) * 600 }
  document.body.classList.add('binoculars')
  sound.pause(true)
  hints.clear()
  binoculars.show(eye, look, lookout.ground, lookout.targets)
}

/** A frame with the glasses up: physics waits, the scenery is detailed toward the aim. */
function drawBinoculars(dt: number) {
  binoculars.frame(dt)
  // Zoomed in, the glasses cut through the haze, so a far line can be read (to a quarter of the haze at 4x and closer).
  setHaze(scene, hazeDensity(weatherGust(weatherLive, performance.now() * 0.001).visibility) * Math.max(0.25, Math.min(1, binoculars.fov / BINOCULAR_FOV.start)))
  sky.position.copy(camera.position)
  SIGHT_LINE.from.value.copy(camera.position)
  SIGHT_LINE.to.value.copy(camera.position)
  game.stage.update(binoculars.focus)
  markerHud.update(0)
  renderer.render(scene, camera)
}

function placeHere(): string {
  return (game.stage.world && runNameHere?.(game.skier.x, game.skier.z)) || ui.title.textContent || ''
}

/** Which button the marker notes name, for the input last used. */
function markerKey(): string {
  return controls.gamepad ? 'D-pad ↑' : controls.touch ? '⚑' : 'B'
}

function dropMarker() {
  if (!ui.titleScreen.hidden) return
  const refusal = dropRefusal(game.skier, { free: game.challenge.kind === 'free', onLift: Boolean(game.ride) })
  if (refusal) {
    markerHud.show('info', refusal)
    sound.ui('fail')
    return
  }
  const moved = Boolean(sessionMarker)
  sessionMarker = createMarker(game.skier, game.stage, placeHere())
  markerFlag.place(sessionMarker.at.x, sessionMarker.y, sessionMarker.at.z, sessionMarker.at.heading)
  markerHud.show('set', moved ? 'Marker moved' : 'Marker dropped', `${sessionMarker.place ? `${sessionMarker.place} · ` : ''}tap ${markerKey()} to come back`)
  sound.ui('found')
  controls.rumble(0.25, 0.1, 60)
}

function backToMarker() {
  if (!ui.titleScreen.hidden) return
  if (!sessionMarker || sessionMarker.stage !== game.stage) {
    markerHud.show('info', 'No marker yet', `Hold ${markerKey()} to drop one here`)
    return
  }
  if (game.challenge.kind !== 'free') {
    markerHud.show('info', 'Markers work in free ski', 'Restart or leave the challenge first')
    return
  }
  ui.menu.hidden = ui.results.hidden = true
  closeSidePanels()
  game.pause = null
  ui.fade.classList.remove('on')
  spawn(false, sessionMarker.at)
  if (sessionMarker.place) ui.title.textContent = sessionMarker.place
  markerHud.show('back', 'Back to marker', sessionMarker.place)
  markerHud.flash()
  markerFlag.pulse()
  sound.ui('select')
  controls.rumble(0.15, 0.25, 90)
}

/** `?at=x,z[,heading°]` spawns there, titled with the run underfoot. */
function spawnOverride(start: RunCourse, runs: readonly Run[], runNameAt: (x: number, z: number) => string): RunCourse {
  const at = params.get('at')?.split(',').map(Number)
  if (!at || at.length < 2 || at.some((v) => !Number.isFinite(v))) return start
  const name = runNameAt(at[0], at[1])
  const run = runs.find((r) => r.name === name) ?? null
  if (!run) ui.title.textContent = name
  return { spawn: { x: at[0], z: at[1], heading: ((at[2] ?? 0) * Math.PI) / 180 }, startLift: null, startRun: run }
}




/**
 * Auto graphics found the game too slow to play: render fewer pixels and drop
 * shadows now, and start a level lighter next time.
 */
function lightenForSlowFrames() {
  if (settings.quality !== 'auto' || forcedQuality) return
  renderer.setPixelRatio(Math.max(0.6, renderer.getPixelRatio() * 0.7))
  resize()
  if (renderer.shadowMap.enabled) {
    renderer.shadowMap.enabled = false
    recompileMaterials(scene)
  }
  const next = lighterQuality(quality.level)
  lowerAutoCap(next)
  tricks.show('Smoother graphics', next === quality.level ? 'Lower resolution for this computer' : `Lower resolution now, ${next} graphics from next time`, 'bank')
}
