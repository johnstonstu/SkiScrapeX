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
import './ui/prompts.css'
import { PHYSICS, PRESETS, advance, blendState, createClock, createSkiState, createPoseHistory, renderAlpha, createPreset, createSkier, landingSpot, resetSkier, skiFrame, type SkiState, type SurfaceSample } from './sim'
import { createSkierView, type SkierPose } from './render/rider/skierView'
import { createLandingMarker } from './render/rider/landingMarker'
import { createSlopeView } from './render/terrain/slopeView'
import { SIGHT_LINE } from './render/scenery/forestView'
import { stepWind } from './render/scenery/ridgeWind'
import { PROGRESS_RENAMES } from './world/corrections'
import { addSceneLights, createLighting, createSky, followSun } from './render/lighting'
import { applyWeather, weatherGust, weatherPreset, type WeatherPreset } from './render/weather'
import { createSkyEnvironment, driftClouds, hazeDensity, installAtmosphere, setCloudShadows, setHaze } from './render/atmosphere'
import { createControls } from './player/input'
import { CAMERA_LIFT, createCameraRig } from './player/camera'
import { FIRST_PERSON } from './player/firstPersonView'
import { FOLLOW } from './player/followCamera'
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
import { loadWorld, type World } from './world/loadWorld'
import { courseForRun, headingFor, pickableRuns, pointAlong, type Course as RunCourse, type Run } from './world/resort'
import { LAYOUTS, approachAim, dropInSpawn, lipUnder, type ParkSite, type PlacedFeature } from './world/park'
import { resolveTreeContact } from './world/treeSkiing'
import { createPerfProbe } from './app/perf'
import { $, getUi } from './app/dom'
import { formatTime } from './app/format'
import { KEYS, readJson } from './app/storage'
import { createTrickFeed } from './app/tricks'
import { LAYOUT_INFO, buildParkMenu, buildRunMenu, markRunStart, renderTrailDetail, syncTrailListSelection } from './app/menus'
import { createParkBoards } from './app/parkBoard'
import { airPicker, parkTipsHtml, renderParkPicker, type ParkPick } from './ui/parkMode'
import { AIR_SCHEMES, airPickerOn, readAirScheme, writeAirScheme, type AirScheme } from './app/airScheme'
import { createTrailMap, type TrailSelection } from './ui/trailMap'
import { courseForGlade } from './world/glades'
import { buildApexStage } from './app/apexStage'
import { loadSceneryAssets, type SceneryAssets } from './render/scenery/sceneryAssets'
import type { Stage } from './app/stage'
import { VERSION } from './app/version'
import { spotLine, spotNote, spotOf, spotWhere } from './ui/whereAmI'
import { createRideLog, restoreApproach, type Takeoff } from './app/rideLog'
import { createFreestyleLab, describeSessionAttempt, inputLine } from './app/freestyleLab'
import { renderLab, showAxes } from './ui/freestyleLab'
import { DRILLS, practiceStart, type Drill } from './app/practice'
import { rideReport } from './ui/rideReport'
import { createFrameWatch } from './app/adaptive'
import { classifyHardware, probeHardware } from './app/hardware'
import { setForestShadeRange, setSnowDetail } from './fx'
import { setTextureAnisotropy } from './render/textureBudget'
import { QUALITY, TEXT_SCALE, createSettingsPanel, filterSettingsSaves, lighterQuality, minimalHud, readSettings, resolveQuality, shadowsOn, TOUCH_SCALE, writeSettings, type Settings } from './app/settings'
import { routedInput } from './sim/leftPop'
import { createPitchLock } from './app/pitchLock'
import { PACE_STRENGTH, assistQuery, assistWords, createLinkOverrides, linkAssists } from './app/assists'
import { lowerAutoCap, readAutoCap } from './app/autoCap'
import { createSession } from './app/session'
import { createRaceDirector } from './app/raceDirector'
import { createRunout } from './app/runout'
import { isRaceFormat } from './world/events'
import { createCompDirector } from './app/compDirector'
import { createRaceHud } from './ui/raceHud'
import { offCourseCue } from './app/courseGuide'
import { createHudPeek } from './ui/hudPeek'
import { createHudLayout, hudBoxes } from './ui/hudLayout'
import { createScreenWake, fullscreenSupported, onFullscreenChange, toggleFullscreen } from './app/screen'
import { createGoals } from './app/goals'
import { renderChallenges, renderTicket, renderTitle, setTitleStatus, type GoalTrip } from './ui/goalsPanels'
import type { Goal } from './app/ticket'
import { holdRiderAsset } from './render/rider/riderSkin'
import { createCoach } from './app/tutorial'
import { createNpcs } from './app/npcs'
import { createPauseGuide } from './app/pauseGuide'
import { createKeyLabels } from './ui/keyLabels'
import { createHillStarts } from './app/hillStarts'
import { createHillStartView } from './render/scenery/hillStartView'
import type { Challenge } from './app/session'
import { createMenuNavigation } from './app/menuNavigation'
import { createInstantReplay } from './app/instantReplay'
import { createParkHud } from './app/parkHud'
import { createParkPace } from './app/parkPace'
import { createPocketPlayer } from './ui/pocketPlayer'
import { createCinematic } from './ui/cinematic'
import { padFamily } from './ui/prompts'
import { createDropIn } from './ui/dropIn'
import { createHints } from './app/hints'
import { createGameState } from './app/game/state'
import { createLiftRides } from './app/game/liftRide'
import { createChallengeFlow } from './app/game/challengeFlow'
import { createHud } from './app/game/hud'
import { startFrameLoop } from './app/game/frameLoop'
import { captureError, installErrorCapture } from './app/errorCapture'
import { loadTelemetry, type Telemetry } from './telemetry'
import { createRenderer, fitToWindow, nextPaint, recompileMaterials, warmShaders, watchForGpuReset } from './app/game/graphics'
import { createMarker, dropRefusal, type SessionMarker } from './app/sessionMarker'
import { createMarkerFlag } from './render/markerFlag'
import { createMarkerHud } from './ui/markerHud'
import { createLiftLaneHud } from './ui/liftLaneHud'
import { SKIP_LANE, createLaneHold, laneAt, type SkipLane } from './world/skipLanes'
import { createLegsHud } from './ui/legsHud'
import type { Spawn } from './sim/slopes'
import './ui/hudMinimal.css'
import './ui/touch.css'
import './ui/hudSlots.css'
import './ui/dropIn.css'

installErrorCapture()
const params = new URLSearchParams(location.search)
const turnModel = (params.get('turns') ?? params.get('turn')) === 'wide' ? 'wide' : 'classic'
// Feel variants to compare in one build, for one visit: `?carve=hold` (a clean carve keeps more of its speed; `?carve=0.35` sets the share of the scrub kept) and `?board=own` (a snowboard on its own numbers).
const carveShare = Number(params.get('carve'))
const carveHold: boolean | number = params.get('carve') === 'hold' ? true : carveShare > 0 && carveShare <= 1 ? carveShare : false
const boardFeel = params.get('board') === 'own'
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
/** A test link's assists hold for this visit and are not saved (`?pace=`, `?spinfinish=`, `?aircam=`; app/assists.ts). */
const linkOverrides = createLinkOverrides(settings, linkAssists(params))
filterSettingsSaves((next, changed) => linkOverrides.forSave(next, changed))
/**
 * Air control schemes to compare (app/airScheme.ts): picked on the park's get-ready and results screens in
 * test builds and on the local dev server (there a link can name one too, `?air=hold`). The live game rides the current one.
 */
const TEST_BUILD = import.meta.env.VITE_TEST_BUILD === '1' || import.meta.env.DEV
// The live game rides the current scheme with no picker, and an `?air=` link does nothing there (Stu, 2026-12-12).
const airParams = TEST_BUILD ? params : new URLSearchParams()
const airPicking = airPickerOn(airParams, TEST_BUILD)
let airScheme: AirScheme = readAirScheme(airParams, TEST_BUILD, localStorage)
controls.setOptions({ airScheme })
const pickAirScheme = (next: AirScheme) => {
  airScheme = next
  controls.setOptions({ airScheme })
  if (TEST_BUILD) writeAirScheme(next, localStorage)
  refreshPadLayout()
}
const airChoice = () => (airPicking ? { scheme: airScheme, pick: pickAirScheme } : undefined)
/** Minimal in-run screen (phones by default): run name, clock and map only when they matter. */
let hudMin = minimalHud(settings, game.mobile)
/** Whether the player wants the resort map; it starts off on the minimal screen. */
let mapWanted = !hudMin
const hudPeek = createHudPeek()
/** Keeps the HUD cards from landing on each other. */
const hudLayout = createHudLayout()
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
if (params.has('test')) Object.assign(window, { __game: { get firstPerson() { return FIRST_PERSON }, get follow() { return FOLLOW }, scene, three: THREE, renderer, get camera() { return camera }, get rider() { return skierView.object }, get skier() { return game.skier }, get challenge() { return game.challenge }, get goals() { return game.goals }, get npcs() { return game.npcs }, get snowDeform() { return game.stage.snowDeform }, get tricks() { return tricks }, get stage() { return game.stage }, get chairCrowd() { return chairCrowd }, get coach() { return coach }, hudBoxes, layoutHud: () => hudLayout.place(), startEvent(id: string) { const next = game.goals?.eventById(id); if (next) flow.startChallenge(next); return Boolean(next) }, startRun(kind: 'time' | 'slalom', name: string) { const run = game.stage.world?.resort.runs.find((r) => r.name === name && r.kind === 'line'); const next = run && game.goals ? (kind === 'time' ? game.goals.timed(run) : game.goals.slalom(run)) : null; if (next) flow.startChallenge(next); return Boolean(next) } } })
const sun = addSceneLights(scene, lighting, quality.shadowRange)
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
const liftLaneHud = createLiftLaneHud(document.body)
const legsHud = createLegsHud(document.body)
scene.add(landingMarker.object)
const sunFocus = new THREE.Vector3()
const outfit = readOutfit()
skierView.setColours(outfit)
/** Put a changed outfit on the rider, the snow effects and the ski model, and save it. */
function applyOutfit(next: typeof outfit) {
  replay.reset()
  // Steer + body works on skis and the board; leg poses in the air are for skis.
  controls.setOptions({ twoStick: settings.twoStick, twoStickPoses: next.model !== 'snowboard', twoStickManuals: true })
  skierView.setColours(next)
  effects.setBoard(next.model === 'snowboard')
  rig.setBoard(next.model === 'snowboard')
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
/** Park mode's list of parks (ui/parkMode.ts). */
const parkPanel = $('#park-mode')
const parkBoards = createParkBoards()
/** Every park on the mountain, once the stage is built. */
let parkSites: ParkSite[] = []
/** The rider's spot as the pause menu shows it, and the note "Copy spot" puts on the clipboard (ui/whereAmI.ts). */
let spotText = ''
function showSpot() {
  const skier = game.skier
  const on = Boolean(game.stage.world) && Number.isFinite(skier.x)
  $('#pause-spot').hidden = !on
  if (!on) return
  const spot = spotOf(skier.x, skier.y, skier.z, runNameHere?.(skier.x, skier.z) ?? '', parkSites)
  $('#pause-spot-text').textContent = spotLine(spot)
  $('#btn-copy-report').textContent = 'Copy ride report'
  $('#btn-copy-spot').textContent = 'Copy spot'
  spotText = spotNote(spot, VERSION)
}
/** Put text on the clipboard; where the browser refuses, the button shows it to select by hand. */
function copyFrom(button: HTMLElement, text: () => string) {
  button.addEventListener('click', () => {
    const value = text()
    const done = (ok: boolean) => (button.textContent = ok ? 'Copied' : value)
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(value).then(() => done(true), () => done(false))
    else done(false)
  })
}
copyFrom($('#btn-copy-spot'), () => spotText)
copyFrom($('#btn-copy-report'), () => rideReportText())

/** The last jump's run-up and air (app/rideLog.ts): Retry approach and the ride report. */
const rideLog = createRideLog()
const lab = TEST_BUILD ? createFreestyleLab() : null
const labPanel = $('#freestyle-lab')
const labInputs = $('#lab-inputs')
const retryTarget = () => lab?.pin ?? rideLog.approach
const layoutName = () => controls.twoStick ? 'Steer + body' : AIR_SCHEMES.find((item) => item.id === controls.airScheme)?.name ?? airScheme
const labSetup = () => [
  layoutName(), controls.gamepad ? 'pad' : controls.touch ? 'touch' : 'keys', SKI_MODELS[outfit.model].label,
  settings.paceAssist + ' pace', settings.spinAssist ? 'finish on' : 'finish off',
  lab?.options.trimLip ? 'trim allowed' : 'no trim',
  rig.mode === 'first' ? (lab?.options.steadyEyes ? 'steady first person' : 'first person') :
    rig.mode === 'orbit' ? 'orbit' : `${lab?.options.landingView ? 'raised' : 'normal'} · ${settings.airCamera}`,
].join(' · ')
function refreshPadLayout() {
  $('#btn-camera .for-pad').dataset.btn = !settings.twoStick && airScheme === 'bumper' ? 'y' : 'lb'
  document.body.classList.toggle('trick-stick', !settings.twoStick && (airScheme === 'trick' || airScheme === 'bumper'))
  guide.refresh()
}
function openLab() {
  if (!lab) return
  renderLab(labPanel, lab, airScheme, rideLog.approach, settings.twoStick, {
    pick: pickAirScheme,
    apply(options) {
      controls.setOptions(options)
      rig.setLandingView(options.landingView)
      rig.setSteadyEyes(options.steadyEyes)
      labInputs.hidden = !options.showInputs
    },
    retry: retryApproach,
    drill: apexStage ? startDrill : undefined,
    retryHint: `In free ski, press L3${Object.values(settings.keys).some((keys) => keys.includes('KeyV')) ? '' : ' or V'} to retry this pin.`,
    close() { labPanel.hidden = true; showRetry(); $('#btn-lab').focus() },
    copy(button) { copyFrom(button, rideReportText) },
  })
  openPanel(labPanel)
}
if (lab) {
  $('#btn-lab').hidden = false
  $('#btn-lab').addEventListener('click', openLab)
  labPanel.addEventListener('labreset', openLab)
}
/** A beat on the run-up before it rolls, after Retry approach. */
const RETRY_HOLD = 0.8

/** The pause menu's Retry approach: named for what it leads to, shown once there is one on this stage. */
function showRetry() {
  const approach = retryTarget()
  const button = $('#btn-retry-approach')
  button.hidden = !approach
  if (approach) button.textContent = `Retry ${lab?.pin ? 'pin' : 'approach'} · ${approach.what}`
}

/**
 * Back on the run-up to the last jump or rail, at the speed, heading and edge it had there (Stu, 2026-12-06),
 * so the same approach can be ridden again with one thing changed. Leaves a challenge for free ski, as the
 * session marker does: a run's clock cannot run backwards.
 */
function retryApproach() {
  const approach = retryTarget()
  if (!approach || !ui.titleScreen.hidden) return
  if (game.challenge.kind !== 'free') flow.setFreeSki()
  ui.menu.hidden = ui.results.hidden = true
  closeSidePanels()
  game.pause = null
  ui.fade.classList.remove('on')
  const s = approach.state
  spawn(false, { x: s.x, z: s.z, heading: s.heading, speed: s.speed })
  restoreApproach(game.skier, approach)
  controls.clear()
  game.paceCue = null
  rideLog.restored(approach)
  lab?.practice.retry()
  if (clock.history) clock.history.valid = false
  rig.snap()
  game.pause = { until: game.elapsed + RETRY_HOLD, then: () => {} }
  const goal = DRILLS.find(([id]) => id === lab?.practice.active)?.[2]
  tricks.show(goal ?? 'Retry approach', `${approach.what} · ${Math.round(s.speed * 3.6)} km/h`, 'bank', undefined, undefined, 900)
  sound.ui('select')
}
$('#btn-retry-approach').addEventListener('click', retryApproach)

/** What a takeoff came off: the park jump whose lip it is, a rail or box, or a jump in the snow. */
function takeoffUnder(features: PlacedFeature[]): Takeoff {
  const s = game.skier
  const jump = lipUnder(features, s.x, s.z)
  if (jump) return { what: jump.spec.label || 'jump', feature: { dirX: jump.dirX, dirZ: jump.dirZ, lip: jump.lip } }
  for (const f of features) {
    if (f.lip || f.spec.kind === 'halfpipe') continue
    const u = (s.x - f.x) * f.dirX + (s.z - f.z) * f.dirZ
    const v = -(s.x - f.x) * f.dirZ + (s.z - f.z) * f.dirX
    if (u > -4 && u < f.footprint + 2 && Math.abs(v) < f.halfWidth + 1.5) return { what: f.spec.label || 'rail', feature: { dirX: f.dirX, dirZ: f.dirZ } }
  }
  return { what: 'jump' }
}

/** The ride report the pause menu copies (ui/rideReport.ts). */
function rideReportText(): string {
  const skier = game.skier
  const spot = spotOf(skier.x, skier.y, skier.z, runNameHere?.(skier.x, skier.z) ?? '', parkSites)
  const padName = padFamily(controls.padId) === 'ps' ? 'PlayStation' : 'Xbox'
  const terrain = (game.stage.world?.manifest as { heightSha256?: string } | undefined)?.heightSha256?.slice(0, 8)
  const camera =
    rig.mode === 'first'
      ? 'first person'
      : rig.mode === 'orbit'
        ? 'orbit'
        : `follow, ${settings.cameraStyle}, height ${settings.cameraHeight}, ${settings.fov}° view, shake ${settings.cameraShake ? 'on' : 'off'}`
  return rideReport({
    version: VERSION,
    terrain,
    when: new Date().toLocaleString(),
    spot: game.stage.world ? spotWhere(spot) : ui.title.textContent ?? '',
    rider: outfit.model === 'snowboard' ? 'snowboard' : `skis (${SKI_MODELS[outfit.model].label})`,
    controls: airPicking ? layoutName() : controls.twoStick ? 'steer + body controls' : 'regular controls',
    device: controls.gamepad ? `controller (${padName})` : controls.touch ? 'touch' : 'keyboard',
    assists: `${assistWords(settings, linkOverrides.linked)}, landing marker ${settings.landingRing ? 'on' : 'off'}`,
    camera,
    link: assistQuery(settings) + (airPicking && !controls.twoStick ? `&air=${airScheme}` : ''),
    approach: retryTarget(),
    air: rideLog.lastAir,
    practice: lab ? [`Current adjustments ${JSON.stringify(lab.options)}`, ...lab.sessionAttempts.map(describeSessionAttempt)] : undefined,
  })
}
const sidePanels = [ui.runs, ui.style, ui.settings, ui.challenges, parkPanel, labPanel]
const activeOverlay = () => [replay.panel, ...sidePanels, ui.results, ui.titleScreen, ui.menu].find((panel) => !panel.hidden) ?? null
const overlaysOpen = () => Boolean(activeOverlay())
const guide = createPauseGuide(ui.menu, () => settings.keys, () => (settings.twoStick ? (outfit.model === 'snowboard' ? 'board' : 'skis') : null), () => airScheme)
const keyLabels = createKeyLabels(document.body)
const menuNavigation = createMenuNavigation()
const parkHud = createParkHud(ui.hint)
const hideOverlays = () => {
  for (const panel of [ui.menu, ui.results, ui.titleScreen, ...sidePanels]) panel.hidden = true
  stylePanel.setVisible(false)
}
const sound = createSkiAudio($<HTMLButtonElement>('#btn-sound'), { onImpact: (level) => music.duck(level), onMute: (muted) => music.setMuted(muted) })
const music = createMusic({ enabled: settings.music, mix: settings.radioMix, volume: settings.musicVolume, muted: sound.muted })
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
  // The radio is a choice for this session only; a null mix goes back to the synth.
  onMix: (mix) => {
    if (mix === null) {
      music.setSource('procedural')
      return
    }
    settings.radioMix = mix
    writeSettings(settings)
    music.setMix(mix)
    music.setSource('radio')
  },
  onLyrics: (on) => {
    settings.lyrics = on
    writeSettings(settings)
  },
  onPick: (song) => {
    if (song.id.startsWith('synth:')) {
      music.setSource('procedural')
      music.playSynth(Number(song.id.slice(6)))
      return
    }
    // Keep the playlist unless the song is not in it.
    if ((settings.radioMix === 'vocal' && !song.lyrics) || (settings.radioMix === 'instrumental' && song.lyrics)) {
      settings.radioMix = 'all'
      writeSettings(settings)
      music.setMix('all')
    }
    music.setSource('radio')
    music.playFile(song.id)
  },
})
const headOnScreen = new THREE.Vector3()
const feetOnScreen = new THREE.Vector3()
const haptics = createHaptics((weak, strong, ms) => controls.rumble(weak, strong, ms))
const gearDrops = createGearDrops(scene)
const effects = createSnowEffects(scene, lighting, pixelRatio, quality)
const replay = createInstantReplay(
  skierView, [...effects.replayHide, gearDrops.object, landingMarker.object],
  (x, z) => game.stage.slope.sampleTerrain(x, z)?.height, cameraBlocked,
  () => {
    sky.position.copy(camera.position)
    SIGHT_LINE.from.value.copy(camera.position)
    SIGHT_LINE.to.value.copy(skierView.object.position)
    SIGHT_LINE.to.value.y += 1.1
    game.stage.update(camera.position)
  },
)
effects.setBoard(outfit.model === 'snowboard')
rig.setBoard(outfit.model === 'snowboard')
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
    )
  },
})
const chairCrowd = createChairCrowd(game, sound, camera)
const flow = createChallengeFlow(game, {
  ui, controls, tricks, race, comp, runout, coach, stylePanel, bests, hideOverlays, leaveDemoPark, openChallenges, spawn,
  startRide: (lift) => lifts.startRide(lift),
  onResult: (improved, failed) => sound.ui(failed ? 'fail' : improved ? 'best' : 'finish'),
  parkBoards,
  gear: () => (outfit.model === 'snowboard' ? 'board' : 'skis'),
  openParkMode: () => openParkMode(),
  airScheme: airChoice,
  showTitle: () => showTitle(),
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
  if (all || key === 'steering' || key === 'invertPitch' || key === 'touchHand' || key === 'touchSize' || key === 'vibrate' || key === 'twoStick') {
    controls.setOptions({ steering: settings.steering, invertPitch: settings.invertPitch, touchHand: settings.touchHand, touchSize: TOUCH_SCALE[settings.touchSize], vibrate: settings.vibrate, twoStick: settings.twoStick, twoStickPoses: outfit.model !== 'snowboard', twoStickManuals: true })
  }
  if (all || key === 'twoStick') refreshPadLayout()
  if (all || key === 'keys') {
    controls.setKeyBindings(settings.keys)
    keyLabels.set(settings.keys)
    guide.refresh()
  }
  if (all || key === 'textSize') document.documentElement.style.fontSize = TEXT_SCALE[settings.textSize] === 1 ? '' : `${TEXT_SCALE[settings.textSize] * 100}%`
  if (all || key === 'volume') sound.setVolume(settings.volume)
  if (all || key === 'riderVoice') sound.setRiderVoice(settings.riderVoice)
  if (all || key === 'music') music.setEnabled(settings.music)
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
  if (all || key === 'cameraShake') rig.setShake(settings.cameraShake ? 1 : 0)
  if (all || key === 'controllerRumble') controls.setOptions({ controllerRumble: settings.controllerRumble })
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
  if (all || key === 'spinAssist') if (game.stageReady) game.stage.env.assist = settings.spinAssist
  if (all || key === 'airCamera') rig.setAirHold(settings.airCamera === 'hold')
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
  if (shadowsOn(settings, quality) && !params.has('noshadows')) setForestShadeRange(quality.shadowRange * 0.55, quality.shadowRange * 0.9)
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
const settingsPanel = createSettingsPanel(ui.settings, settings, quality.level, (next, key) => {
  writeSettings(next, key)
  applySetting(key)
}, hardwareTier?.reason, () => Object.keys(linkOverrides.linked))
// The credits line under the pause menu opens the full credits and privacy page.
$('#btn-about').addEventListener('click', () => {
  openPanel(ui.settings)
  settingsPanel.showAbout()
})
/** Touch or keyboard layout: body class, minimal screen on Auto, hints and the controls guide. */
function applyInputMode() {
  document.body.classList.toggle('touch', game.mobile)
  hudMin = minimalHud(settings, game.mobile)
  document.body.classList.toggle('hud-min', hudMin)
  guide.select(controls.gamepad ? 'pad' : game.mobile ? 'touch' : 'keys')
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
  // Prompts name the buttons of the pad in hand (ui/prompts.css).
  document.body.classList.toggle('pad-ps', padHelpShown && padFamily(controls.padId) === 'ps')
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
const pitchLock = createPitchLock()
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
// Park mode from the pause menu (Stu, 2026-12-09): the same park picker the title opens.
$('#btn-park-mode').addEventListener('click', () => openParkMode())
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
    park: () => openParkMode(),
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
  const skipTitle = ['dev', 'park', 'ride', 'at', 'perf', 'demo'].some((key) => params.has(key)) || Boolean(lab && params.has('practice'))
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
      const base = `${import.meta.env.BASE_URL}data/`
      // Hand-modelled scenery loads alongside the world data; it never rejects.
      const [world, scenery] = await Promise.all([
        loadWorld(base, status).finally(releaseRiderAsset),
        loadSceneryAssets(),
      ])
      perf.phase('loadWorld')
      // Building the stage blocks the page: paint the message first.
      status('Building the village…', 0.85)
      await nextPaint()
      startApex(world, scenery)
      perf.phase('startApex')
      setTitleStatus(ui.titleScreen, 'Preparing shaders…', 0.95)
      const shaders = warmShaders(renderer, scene, camera)
      if (!touchDevice && !game.mobile) sound.prepare()
      await shaders
      perf.phase('shaders')
      if (!skipTitle) showTitle()
    } catch (error) {
      releaseRiderAsset()
      captureError(error, 'Loading the mountain')
      ui.status.textContent = 'Apex data not found. Showing test slopes.'
      startDev('pitch')
      setTimeout(() => (ui.status.textContent = ''), 5000)
    }
  }
  startFrameLoop((dt, smoothedMs, rawMs) => {
    if (frameWatch.sample(rawMs, game.stageReady && !game.ride && !game.pause && ui.titleScreen.hidden && !overlaysOpen())) lightenForSlowFrames()
    tick(dt, smoothedMs, rawMs)
    telemetry?.frame(rawMs, frameInput)
  })
}

function startApex(world: World, scenery?: SceneryAssets) {
  ui.status.textContent = 'Building the village…'
  scene.add(apexRoot)
  const apex = buildApexStage(world, apexRoot, lighting, { quality, viewDistance: settings.viewDistance, ski: SKI_MODELS[outfit.model], phase: perf.phase, scenery, treeCards: !params.has('nocards') })
  game.stage = apex.stage
  game.stage.env.assist = settings.spinAssist
  game.stageReady = true
  applySetting('weather')
  setViewDistance = apex.setViewDistance
  perf.phase('stage')
  game.goals = createGoals({ world, stage: game.stage, scene: apexRoot, parkSites: apex.parkSites, runNameAt: apex.surface.runNameAt, version: VERSION })
  parkSites = apex.parkSites
  const wands = game.goals.hillStarts()
  hillStarts = createHillStarts(wands.map((wand) => wand.start))
  hillChallenge = new Map(wands.map((wand) => [wand.start.id, wand.challenge]))
  hillStartView = createHillStartView(hillStarts.starts, (x, z) => game.stage.slope.sampleTerrain(x, z)?.height ?? world.grid.heightAt(x, z))
  apexRoot.add(hillStartView.object)
  perf.phase('goals')
  game.npcs = createNpcs(apexRoot, game.goals.routes(), game.stage.slope.sampleTerrain, { sampleSurface: game.stage.env.sampleSurface }, quality.npcCount, world.course.spawn)
  game.npcs.setVisible(settings.npcs)
  perf.phase('npcs')
  stylePanel.refresh()
  game.course = spawnOverride(world.course, world.resort.runs, apex.surface.runNameAt)
  ui.credits.innerHTML =
    'Elevation and canopy: LidarBC, <a href="https://www2.gov.bc.ca/gov/content/data/open-data/open-government-licence-bc">OGL-BC</a>' +
    (world.horizon ? '; horizon: NRCan MRDEM, <a href="https://open.canada.ca/en/open-government-licence-canada">OGL-Canada</a>. ' : '. ') +
    `Runs, lifts and buildings © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors.`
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
  goToRun = skiRun
  const tripTrail = (selection: TrailSelection) => {
    if (!selection) return
    if (selection.kind === 'run') skiRun(selection.run)
    else startPark(selection.site)
  }
  minimap?.dispose()
  minimap = createMinimap(ui.map, ui.mapLocation, apex.surface.runNameAt, { width: grid.width, depth: grid.depth, resort, hillshade: world.hillshade }, {
    runs: mapRuns,
    parks: apex.parkSites,
    liftLanes: apex.stage.liftLanes,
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
  runNameHere = apex.surface.runNameAt
  apexStage = game.stage
  buildParkMenu(ui.runList, apex.parkSites, startPark, apex.setLayout, enterDemoPark, (site) => selectTrail({ kind: 'park', site }))
  if (lab && params.has('practice')) {
    const drill = DRILLS.find(([id]) => id === params.get('practice'))?.[0] ?? 'kickerM'
    queueMicrotask(() => startDrill(drill))
  } else if (params.has('demo')) queueMicrotask(enterDemoPark)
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
  game.stage = { slope, world: null, trunks: null, buildings: null, snow: null, ride: null, features: () => [], env: { ski: SKI_MODELS[outfit.model], assist: settings.spinAssist }, update() {}, describe: () => '' }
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

function startDrill(id: Drill) {
  if (!lab || !apexStage) return
  enterDemoPark()
  lab.select(id, practiceStart(game.stage.slope, game.stage.features(), id))
  retryApproach()
}

function enterDemoPark() {
  if (!apexStage) return
  flow.setFreeSki()
  if (!demo) {
    demo = buildDemoPark(lighting, SKI_MODELS[outfit.model], settings.spinAssist, quality.level === 'low' ? 0.55 : 0.4)
    scene.add(demo.root)
  }
  demo.stage.env.ski = SKI_MODELS[outfit.model]
  demo.stage.env.assist = settings.spinAssist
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
/**
 * Start a run from the course start (or `at`). `inPlace`: the rider is already moving through a
 * start wand on the hill (app/hillStarts.ts), so only the run starts: no reset, no cut.
 */
function spawn(keepCamera = false, at?: Spawn, inPlace = false) {
  if (!inPlace) replay.reset()
  rideLog.setStage(game.stage)
  lab?.stage(game.stage)
  lab?.practice.cancel()
  lab?.reset()
  game.stage.env.turnModel = turnModel
  game.stage.env.carveHold = carveHold
  game.stage.env.boardFeel = boardFeel
  // Judged comps score every air off their features, even a short straight one.
  game.stage.env.judgedAirs = game.challenge.kind === 'event' && !isRaceFormat(game.challenge.course.def.format)
  game.ride = null
  ui.ride.hidden = true
  cinematic.end()
  if (game.course) game.stage.slope.spawn = game.course.spawn
  if (!inPlace || !game.skier) {
    // A marker return starts there once; the slope keeps its own start for the next restart.
    const home = game.stage.slope.spawn
    if (at) game.stage.slope.spawn = at
    if (game.skier) resetSkier(game.skier, game.stage.slope)
    else game.skier = createSkier(game.stage.slope)
    game.stage.slope.spawn = home
  }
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
  rideLog.reset()
  // Races are timed, not judged: no trick cards or combos on the course.
  tricks.setMuted(game.challenge.kind === 'event' && isRaceFormat(game.challenge.course.def.format))
  if (!inPlace) {
    effects.clear()
    game.stage.snowDeform?.stamper.reset()
    sound.reset()
    haptics.reset()
    gearDrops.clear()
    game.skier.missingSkis = false
    game.skier.missingPoles = false
  }
  if (!keepCamera && !inPlace) {
    // A lift's held shot (arrival or boarding) must not outlive the ride: starting an event from a chair left the camera behind.
    rig.releaseShot()
    rig.snap()
  }
  if (game.challenge.kind !== 'free') {
    const best = game.goals?.progress.bests[game.challenge.id]
    const score = game.challenge.kind === 'park' || (game.challenge.kind === 'event' && ['moguls', 'aerials'].includes(game.challenge.course.def.format))
    ui.title.textContent =
      game.challenge.kind === 'park'
        ? `${game.challenge.site.name} · ${game.challenge.parkMode ? 'park run' : 'score attack'}`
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
  if (panel === ui.runs) {
    trailMap?.resize()
    trailMap?.setPlayer(game.stage.world ? [game.skier.x, game.skier.z] : null)
    // Open on the run you are on, so the map starts from where you are.
    markRunStart(ui.runList, (game.stage.world && runNameHere?.(game.skier.x, game.skier.z)) || game.course?.startRun?.name)
  }
  menuNavigation.focusStart(panel)
}

function closeSidePanels() {
  for (const panel of sidePanels) panel.hidden = true
  stylePanel.setVisible(false)
}

/** Park mode first: Claim Jumper is the featured park (Stu, 2026-12-02), then Prospector, then the rest. */
const PARK_ORDER = ['Claim Jumper', 'Prospector']

function openParkMode() {
  const goals = game.goals
  if (!goals) return
  const rank = (site: ParkSite) => {
    const at = PARK_ORDER.indexOf(site.name)
    return at < 0 ? PARK_ORDER.length : at
  }
  const picks: ParkPick[] = [...parkSites]
    .sort((a, b) => rank(a) - rank(b))
    .map((site) => {
      const challenge = goals.park(site, true)
      return {
        id: challenge.id,
        name: site.name,
        // A park in its own layout (Claim Jumper, Prospector) is named once.
        layout: ((label) => (site.name.startsWith(label) ? '' : label))(LAYOUTS.find((layout) => layout.id === site.layout)?.label ?? site.layout),
        info: LAYOUT_INFO[site.layout] ?? '',
        featured: site.name === PARK_ORDER[0],
        best: goals.progress.bests[challenge.id],
        medal: goals.progress.medals[challenge.id],
        board: parkBoards.get(challenge.id),
        start: () => getReadyForPark(site),
      }
    })
  renderParkPicker(parkPanel, picks, () => (parkPanel.hidden = true))
  openPanel(parkPanel)
}

/**
 * Park mode's get-ready screen (Stu, 2026-12-02), between picking a park and dropping in: the rider,
 * skis or board, quick changes, and the park's tricks for the input in use. Drop in has the focus,
 * so one press goes straight through; "Drop in again" on the results never comes back here.
 */
function getReadyForPark(site: ParkSite) {
  const goals = game.goals
  if (!goals) return
  // From the title the menu is behind it; from a results card the mountain is.
  const overTitle = !ui.titleScreen.hidden
  closeSidePanels()
  ui.titleScreen.hidden = false
  dropIn.show({
    eyebrow: 'Park mode',
    title: site.name,
    tips: parkTipsHtml(settings.twoStick),
    extra: airPicking ? airPicker(airScheme, pickAirScheme, 'Air controls', true) : undefined,
    go: () => {
      // The rider is picked for this visit: Free ski goes straight to the chair after this.
      riderPicked = true
      dropIn.hide()
      flow.startChallenge(goals.park(site, true))
    },
    back: () => {
      dropIn.hide()
      if (overTitle) showTitle()
      else ui.titleScreen.hidden = true
      openParkMode()
    },
  })
}

/** Free ski from the top of a run, once the mountain is built (the runs list uses it too). */
let goToRun: ((run: Run) => void) | null = null

/**
 * Picking a goal on the day ticket (Stu, 2026-12-02): where it goes and what the confirm asks.
 * Null for goals done anywhere (a speed, a combo, vertical), which stay plain rows.
 */
function goalTrip(goal: Goal): GoalTrip | null {
  const to = game.goals?.goalDestination(goal)
  if (!to) return null
  if (to.kind === 'challenge') return { ask: `Start ${to.name}?`, go: () => flow.startChallenge(to.challenge()) }
  if (to.kind === 'park') return { ask: `Drop in at ${to.site.name} park?`, go: () => startPark(to.site) }
  const go = goToRun
  return go ? { ask: `Go to the top of ${to.run.name}?`, go: () => go(to.run) } : null
}

/** A Park mode run is on: View on a pad goes straight back to the top. */
const inParkMode = () => game.challenge.kind === 'park' && Boolean(game.challenge.parkMode)

function openChallenges() {
  if (!game.goals) return
  renderChallenges(ui.challenges, game.goals.challengeData(flow.startChallenge), game.goals.progress, () => (ui.challenges.hidden = true), goalTrip)
  openPanel(ui.challenges)
}















function handleActions() {
  for (const action of controls.takeActions()) {
    if (!replay.panel.hidden) {
      if (action === 'pause') replay.close()
      continue
    }
    if (action === 'pause') {
      const side = sidePanels.find((panel) => !panel.hidden)
      if (side) {
        closeSidePanels()
        if (side === labPanel) showRetry()
        if (!ui.menu.hidden) $('#btn-resume').focus()
        continue
      }
      if (!ui.titleScreen.hidden) {
        // Esc on the pick goes back to the title menu (or, before a park run, to the list of parks).
        if (dropIn.open) dropIn.back()
        continue
      }
      if (!ui.results.hidden) {
        flow.dismissResults()
        continue
      }
      const closing = !ui.menu.hidden
      ui.menu.hidden = closing
      if (!closing) {
        // Which control set is live, so nobody tests the wrong one (Stu, 2026-12-09: "this is all on the regular controls not the experimental?").
        const controlSet = controls.twoStick ? 'Steer + body controls (experimental)' : airPicking ? `Regular controls, air ${layoutName()}` : 'Regular controls'
        $('#pause-location').textContent = `${ui.title.textContent ?? ''} · ${controlSet}`
        showSpot()
        showRetry()
        replay.prepare()
        const ticket = game.goals?.ticket()
        $('#pause-ticket').hidden = !ticket
        if (ticket && game.goals) renderTicket($('#pause-ticket'), ticket, game.goals.progress.stoke ?? 0, goalTrip)
        ui.menu.classList.remove('show-guide')
        $('#btn-guide').setAttribute('aria-expanded', 'false')
        $('#btn-marker').hidden = sessionMarker?.stage !== game.stage
        $('#btn-map').hidden = !game.stage.world
        $('#btn-map').setAttribute('aria-pressed', String(!ui.mapPanel.hidden))
        $('#btn-challenges').hidden = !game.goals
        $('#btn-park-mode').hidden = !game.goals || !apexStage
        $('#btn-title').hidden = !apexStage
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
    } else if (action === 'retryPin') {
      if (lab?.pin && !overlaysOpen() && game.challenge.kind === 'free' && !game.ride && !game.pause) retryApproach()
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
    } else if (action === 'runs' && inParkMode() && !overlaysOpen()) {
      // Park mode: View restarts from the top in one press (R on keys does the same).
      game.pause = null
      ui.fade.classList.remove('on')
      spawn()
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
    } else if (action === 'skip' && game.ride && !overlaysOpen()) lifts.skipRide()
    else if (action === 'skip' && !overlaysOpen()) coach.accept()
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
function tick(dt: number, frameMs: number, rawMs: number) {
  const menuOpen = syncMenus()
  frameInput = null
  updateMusic(dt, menuOpen)
  if (!replay.panel.hidden) {
    const shot = replay.draw(dt, camera.aspect)
    sky.position.copy(shot.position)
    SIGHT_LINE.from.value.copy(shot.position)
    SIGHT_LINE.to.value.copy(replay.target)
    game.stage.update(shot.position)
    renderer.render(scene, shot)
    return
  }
  if (menuOpen) {
    markerHud.update(0)
    drawMenuBackdrop(dt)
    renderer.render(scene, camera)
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
  perf.end(renderer, rawMs)
}

/** Gamepad menu navigation, queued actions, and what changes when a menu opens or closes. Returns whether a menu is open. */
function syncMenus(): boolean {
  const overlay = activeOverlay()
  menuNavigation.sync(overlay)
  for (const command of controls.pollGamepad(Boolean(overlay))) {
    if (command === 'back') controls.push('pause')
    else if (overlay === replay.panel && (command === 'prevGroup' || command === 'nextGroup')) {
      replay.step(command === 'prevGroup' ? -1 : 1)
    }
    else menuNavigation.move(command)
  }
  handleActions()
  if (!labPanel.hidden) showAxes(labPanel, controls.padAxes)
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
  controls.setWhere(game.skier?.rail ? 'rail' : game.skier && !game.skier.grounded ? 'air' : 'snow')
  const input = controls.read()
  // A tuck (W) or the brake held into a jump is not a flip; pitch pushed once crouched is one wound up (app/pitchLock.ts).
  input.pitch = pitchLock.apply(input.pitch ?? 0, game.skier, { hold: input.airScheme === 'hold', twoStick: Boolean(input.legs) })
  // Hold through: back standing tall is the backflip only on the way into a park jump; elsewhere it brakes.
  input.jumpAhead = Boolean(game.paceCue && game.paceCue.distance < 40)
  if (lab?.options.showInputs) labInputs.textContent = layoutName() + ' · ' + inputLine(input)
  return input
}

/**
 * Seconds since the last lift ride ended. Stepping off a chair drops the rider
 * onto the ramp, which the sim reads as a small air: it scored points and the
 * chair cheered before the first turn (Stu, 2026-11-29). Nothing counts as a
 * trick until UNLOAD_GRACE after the unload.
 */
const UNLOAD_GRACE = 3
let offLift = Infinity

/** Advance play one frame: a lift ride, a fade, the start gate, or the ski sim and what reacts to it. */
function stepPlay(dt: number, input: ReturnType<typeof controls.read>): { steps: number; pose: SkierPose } {
  let steps = 0
  offLift = game.ride ? 0 : offLift + dt
  laneNow = null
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
  } else if ((race.input(input, game.skier, dt), comp.input(input, game.skier, race.holding, dt), runout.input(input), race.holding)) {
    // Held in the start gate until GO.
  } else {
    perf.begin()
    // Park features only stand in the parks (and the demo park); the race and mogul courses ride without the assist.
    const features = game.stage.features()
    const parked = features.length > 0 && (game.challenge.kind !== 'event' || game.challenge.course.def.format === 'aerials')
    // The speed help is its own setting now (Full, Half, Off); the side hit and the pipe stay on in a park.
    const paceStrength = parked ? PACE_STRENGTH[settings.paceAssist] : 0
    const rails = game.stage.env.rails ?? []
    const trees = game.stage.trunks ? checkTreeContact : undefined
    // The park assist runs after every physics step (takeoffs are a single step), with the ride log either side
    // of it so the report has the lip speed before and after its trim.
    rideLog.setStage(game.stage)
    const under = () => takeoffUnder(features)
    const afterStep = (fromX: number, fromZ: number) => {
      trees?.(fromX, fromZ)
      rideLog.beforePace(game.skier)
      const before = game.skier.speed
      if (parked) parkPace.step(game.skier, input, features, rails, clock.fixedDt, paceStrength, 1, lab?.options.trimLip)
      rideLog.step(game.skier, under)
      if (game.skier.rail) lab?.practice.onRail(under)
      lab?.step(game.skier, input, before, rideLog.lastAir, labSetup)
    }
    steps = advance(clock, game.skier, input, game.stage.slope.sampleTerrain, dt, game.stage.env, afterStep)
    game.paceCue = parked ? parkPace.cue : null
    const landed = parked ? parkPace.takeLanding() : null
    if (landed) rideLog.landed(landed.outcome)
    perf.lap('sim')
    if (offLift < UNLOAD_GRACE && game.skier.trick) tricks.skip(game.skier.trick)
    const newTrick = tricks.onTrick(game.skier.trick, landed?.outcome ?? null, landed?.lipSpeed)
    if (newTrick && game.skier.trick) lab?.practice.finish(game.skier.trick, rideLog.approach?.what)
    if (newTrick && game.skier.trick) game.goals?.onTrick(game.skier.trick)
    if (newTrick && game.skier.trick) chairCrowd.onTrick(game.skier.trick)
    if (newTrick && game.skier.trick?.kind === 'air') {
      comp.onTrick(game.skier.trick)
      rig.landingImpulse(game.skier.trick)
      haptics.landing(game.skier.trick)
    }
    // Riding on toward the next feature holds the combo open, so a whole park line links.
    // After a 180 the rider faces away from the next feature. Follow the run-out.
    const runoutSpeed = parked && game.skier.grounded && !game.skier.rail ? Math.hypot(game.skier.vx, game.skier.vz) : 0
    const lineAhead = runoutSpeed > 3 && Boolean(game.paceCue || approachAim(features, rails, game.skier.x, game.skier.z, game.skier.vx / runoutSpeed, game.skier.vz / runoutSpeed, 60))
    tricks.update(dt, game.skier.grounded && !game.skier.rail, lineAhead)
    if (game.skier.mode === 'crashed' && !crashShown) {
      crashShown = true
      tricks.drop()
      // Speed events: a fall between start and finish is a DNF, as in a real race.
      if (game.challenge.kind === 'event' && game.challenge.course.def.bailIsDnf && game.session.timing && !game.session.finished) flow.endChallenge('Crashed: DNF')
    }
    if (game.skier.mode !== 'crashed') crashShown = false
    for (const event of game.session.step(game.skier, dt)) flow.onSessionEvent(event)
    raceHud.setCue(offCourseCue(game.challenge, game.session, game.skier, game.goals?.courseLane(game.challenge) ?? 0))
    runout.step(game.skier, dt)
    race.record(game.skier)
    coach.update(game.skier, input, dt)
    hints.update(game.skier, input, dt, game.challenge.kind === 'free' && !coach.active && !game.tutorialLine && ui.coach.hidden && Boolean(game.stage.world), hud.parkLine)
    flow.coachTips()
    flow.checkEvents()
    stepHillStarts(dt)
    stepLiftLanes(dt)
  }
  return { steps, pose }
}

/** Lift lanes on the traverses: hold Skip in one and the lap ends, then Quickdraw a few seconds from the top. */
const laneHold = createLaneHold()
let laneNow: SkipLane | null = null
function stepLiftLanes(dt: number) {
  const lanes = game.stage.liftLanes
  const free = game.challenge.kind === 'free' && !game.ride && !game.pause && !game.tutorialLine && !coach.active && game.skier.mode !== 'crashed'
  laneNow = free && lanes?.length ? laneAt(lanes, game.skier.x, game.skier.z) : null
  if (!laneHold.update(dt, Boolean(laneNow), controls.liftHeld())) return
  const lift = game.stage.world?.resort.lifts.find((l) => l.name === SKIP_LANE.lift)
  if (!lift) return
  laneNow = null
  sound.ui('select')
  controls.rumble(0.3, 0.2, 120)
  flow.endLap(() => lifts.arriveNearTop(lift), 1.4)
}

/** The Skip button's name for the input in use. */
function liftKey(): string {
  return controls.gamepad ? (padFamily(controls.padId) === 'ps' ? '○' : 'B') : controls.touch ? 'Lift' : 'Enter'
}

/** Start wands on the hill: stop above one and push through it to start that run. */
let hillStarts: ReturnType<typeof createHillStarts> | null = null
let hillChallenge = new Map<string, () => Challenge>()
let hillStartView: ReturnType<typeof createHillStartView> | null = null
function stepHillStarts(dt: number) {
  const free = game.challenge.kind === 'free' && !game.ride && !game.tutorialLine && !coach.active
  if (hillStartView) hillStartView.object.visible = game.challenge.kind === 'free'
  const hit = hillStarts?.step(game.skier, free, dt)
  if (hit?.type === 'primed') {
    tricks.show(hit.start.name, hit.start.kind === 'park' ? 'Push off through the start for a park attack' : 'Push off through the start for a timed run', 'bank')
  } else if (hit?.type === 'go') {
    const next = hillChallenge.get(hit.start.id)?.()
    if (next) flow.startHere(next)
  }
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
    const found = game.goals.frame(game.skier, dt, Boolean(game.ride), camera.position)
    if (found) {
      tricks.show(found.title, found.detail, 'bank', '', 1, found.seconds ? found.seconds * 1000 : undefined)
      if (found.detail.includes('unlocked')) stylePanel.refresh()
    }
    // Once a visit, early in the first free-ski run: the one goal to go for. It waits for the control
    // prompts of a first-timer (app/hints.ts), and for a quiet moment on the snow.
    if (
      !goalTold &&
      game.challenge.kind === 'free' &&
      !game.ride &&
      !game.tutorialLine &&
      !coach.active &&
      !hints.showing &&
      game.skier.grounded &&
      game.skier.crashed <= 0 &&
      game.session.stats.time > (hints.allDone ? GOAL_TOLD_AFTER : GOAL_TOLD_AFTER_NEW)
    ) {
      goalTold = true
      game.goals.announceGoal()
    }
  }

}

/** The day ticket's next goal has been shown on the HUD this visit, and how far into the run it waits (seconds; longer while the control prompts are still teaching). */
let goalTold = false
const GOAL_TOLD_AFTER = 8
const GOAL_TOLD_AFTER_NEW = 40

/** Everything drawn this frame, from the smoothed skier: rider, gear, camera, light, scenery, sound, effects, HUD. */
function present(dt: number, frameMs: number, input: ReturnType<typeof controls.read>, pose: SkierPose, steps: number) {
  const ground = game.ride ? null : game.stage.slope.sampleTerrain(game.skier.x, game.skier.z)
  const view = skierForView()
  skierView.update(view, routedInput(game.skier, input), game.ride ? null : game.stage.slope.sampleTerrain(view.x, view.z), pose, dt)
  if (!game.pause) {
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
  rig.setSeated(Boolean(game.ride))
  rig.update(
    view,
    game.stage.slope.sampleTerrain,
    dt,
    game.ride ? undefined : cameraBlocked,
    skierView.eye,
    skierView.object,
    approach ? { x: approach.x, z: approach.z, strength: approach.kind === 'rail' ? 0.2 : 0.14, distance: approach.distance, jump: approach.kind === 'jump' } : null,
  )
  // A crash in first person is watched from behind: draw the whole rider until they are up.
  const drawFirstPerson = rig.mode === 'first' && !rig.wipeout
  if (drawFirstPerson !== skierView.firstPersonDrawn) skierView.setFirstPerson(drawFirstPerson)
  if (game.ride) replay.reset()
  else if (!game.pause && pose === 'ski') replay.capture(game.elapsed, game.skier)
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
  const gust = weatherGust(weatherLive, performance.now() * 0.001)
  stepWind(dt, gust.windEast, gust.windSouth, gust.strength)
  game.stage.update(camera.position)
  perf.lap('update')
  soundSceneAge += dt
  if (soundSceneAge > 0.2 && game.stageReady) {
    if (soundSceneFor !== game.stage) {
      soundScene = createSoundScene(game.stage)
      soundSceneFor = game.stage
    }
    // Weather wind as one number: a storm gust is about 3.5, a bluebird breeze under 0.2.
    const here = soundScene!.sample(game.skier.x, game.skier.y, game.skier.z, Math.hypot(gust.windEast, gust.windSouth) / 3.2, soundSceneAge)
    sound.setScene(here)
    music.setPlace(here, soundSceneAge)
    sound.setKey(music.key())
    soundSceneAge = 0
  }
  sound.update(game.skier, lifts.rideSound())
  chairCrowd.update(dt)
  if (!game.ride && !game.pause) haptics.update(game.skier, performance.now())
  effects.setWeather(weatherLive.snowDensity * (1 + gust.strength * 0.2), gust.windEast, gust.windSouth, lighting)
  setHaze(scene, hazeDensity(gust.visibility))
  driftClouds(dt, gust.windEast, gust.windSouth)
  effects.update(dt, view, game.ride ? null : ground, camera, game.stage.snow, !renderer.shadowMap.enabled && rig.mode !== 'first')
  stepDeepSnow(dt, game.ride ? null : ground)
  // The landing ring is a third-person aid; in first person it fills the view.
  landingMarker.update(settings.landingRing && rig.mode !== 'first' && game.skier.air && !game.ride ? landingSpot(game.skier, game.skier.air, game.stage.slope.sampleTerrain, PHYSICS.gravity) : null, game.skier.air?.time ?? 0, dt)
  const parkLine = hud.update(frameMs, steps)
  if (!ui.mapPanel.hidden) {
    const focus = rig.focus
    const pin = sessionMarker?.stage === game.stage ? sessionMarker.at : undefined
    minimap?.setCourse(game.challenge.kind === 'free' || game.challenge.kind === 'park' ? null : game.challenge.line)
    // Park lines can cross a neighbouring piste. Keep the badge consistent with the active challenge.
    const { x, y, z } = game.skier
    const location = game.ride?.lift.name ?? (game.challenge.kind === 'park' ? game.challenge.site.name
      : parkLine ? spotOf(x, y, z, '', parkSites).park?.name : undefined)
    minimap?.draw(game.skier, location, focus ? { x: camera.position.x, z: camera.position.z, tx: focus.x, tz: focus.z } : undefined, pin)
  }
  coach.updateTips(dt, parkLine || Boolean(game.pause), Boolean(game.ride))
  // Two-stick skis (experimental): the two skis and what they are doing, off the lift.
  // The balance curve sits just under the rider's feet on screen (low centre in first person).
  let feet: { x: number; y: number } | null = null
  if (game.skier.legs?.manual && rig.mode !== 'first') {
    feetOnScreen.set(game.skier.x, game.skier.y, game.skier.z).project(camera)
    if (feetOnScreen.z < 1 && Math.abs(feetOnScreen.x) < 0.9 && feetOnScreen.y > -0.8 && feetOnScreen.y < 0.9) feet = { x: ((feetOnScreen.x + 1) / 2) * window.innerWidth, y: ((1 - feetOnScreen.y) / 2) * window.innerHeight + 14 }
  }
  legsHud.update({ show: controls.twoStick && !game.ride, legs: input.legs, state: game.skier, loaded: controls.flickLoaded, weight: controls.bodyWeight, board: outfit.model === 'snowboard', anchor: feet })
  // The flag belongs to the stage it was dropped on (the demo park and test slopes have their own coordinates).
  markerFlag.update(dt, game.skier.x, game.skier.z, camera.position, sessionMarker?.stage === game.stage)
  controls.setRiding(Boolean(game.ride))
  markerHud.update(game.ride || game.challenge.kind !== 'free' ? 0 : controls.markerProgress())
  controls.setLiftLane(Boolean(laneNow))
  liftLaneHud.update(Boolean(laneNow) && ui.titleScreen.hidden, laneHold.progress, liftKey())
  updatePocket()
  hudLayout.update(performance.now())
  perf.begin()
  renderer.render(scene, camera)
  perf.lap('render')
}

/** Ski imprints into the deformable snow field, and the patch that draws them. */
function stepDeepSnow(dt: number, ground: SurfaceSample | null) {
  const deep = game.stage.snowDeform
  if (!deep) return
  if (ground && !game.skier.offMap) {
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
  } else if (hit?.kind === 'brush') {
    // Knocked aside, still riding: wood and branches, no crash.
    sound.treeHit(hit.into, false)
    haptics.nearMiss(hit.into * 1.2)
  }
}



/** The place name for marker notes: the run underfoot, else the stage title. */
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

/** `?at=x,z[,heading°[,km/h]]` spawns there (rolling, with a speed: a ride report's run-up), titled with the run underfoot. */
function spawnOverride(start: RunCourse, runs: readonly Run[], runNameAt: (x: number, z: number) => string): RunCourse {
  const at = params.get('at')?.split(',').map(Number)
  if (!at || at.length < 2 || at.some((v) => !Number.isFinite(v))) return start
  const name = runNameAt(at[0], at[1])
  const run = runs.find((r) => r.name === name) ?? null
  if (!run) ui.title.textContent = name
  const speed = at[3] > 0 ? at[3] / 3.6 : undefined
  return { spawn: { x: at[0], z: at[1], heading: ((at[2] ?? 0) * Math.PI) / 180, ...(speed ? { speed } : {}) }, startLift: null, startRun: run }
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
