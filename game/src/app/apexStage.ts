import { createSummitFlags } from '../render/scenery/summitFlags'
import { createSpindrift } from '../render/scenery/ridgeWind'
import { createBoosterView } from '../render/scenery/boosterView'
import { buildGlide } from '../world/glide'
import { buildSkipLanes, glideWithLanes } from '../world/skipLanes'
import { createLiftLaneView } from '../render/scenery/liftLaneView'
import { createBoundaryView } from '../render/scenery/boundaryView'
import * as THREE from 'three'
import type { SampleTerrain, Slope } from '../sim'
import type { World } from '../world/loadWorld'
import { buildSurface, type SurfaceField } from '../world/surface'
import { buildExposure } from '../world/exposure'
import { EXTRA_PEAKS, SUMMIT_HUT_FOOTPRINT } from '../world/corrections'
import { apexMountainTowers, beaconsfieldTowers } from '../world/telecom'
import { createTelecomView } from '../render/scenery/telecomView'
import { trackMask, type TrackMask } from '../world/raceTrack'
import { buildSnowFeatures } from '../world/snowFeatures'
import { createSnowDeform, createStamper } from '../world/snowDeform'
import { createSnowPatchView } from '../render/terrain/snowPatchView'
import { createCliffView } from '../render/terrain/cliffView'
import { buildApron } from '../world/apron'
import { indexTrunks, plantApronForest, plantForest } from '../world/forest'
import { buildBuildings, indexBuildings, type Building } from '../world/buildings'
import { placeEntrance } from '../world/buildingStyle'
import { LIFT_CLEAR, PARK_CLEAR, placeVillageProps, PROP_NAMES, propRing } from '../world/villageProps'
import { buildVillage, hutRing, hutSled } from '../world/village'
import { placeSummitBoard } from '../world/summitBoard'
import { createSummitBoardView } from '../render/scenery/summitBoardView'
import { chooseExit, runsLeaving } from './liftExit'
import { apexParkSites, buildingsClearOfParks, clearOfFeatures, buildParkOverlay, entranceSignSpot, LAYOUTS, parkFinishSpot, parkSignSides, placeFeatures, trimFinish, type ParkOverlay, type ParkSite } from '../world/park'
import { nearestOnPolyline, pointAlong, pointInRing, type Lift, type Run } from '../world/resort'
import { toothTuskSignpost } from '../world/landmarks'
import { createLandmarkView } from '../render/scenery/landmarkView'
import { courseDressing } from '../world/mogulCourse'
import { createSurfaceSampler } from '../world/snow'
import { createTerrainView } from '../render/terrain/terrainView'
import { createMogulView, MOGUL_DETAIL } from '../render/terrain/mogulView'
import { createApronView } from '../render/terrain/apronView'
import { createForestView } from '../render/scenery/forestView'
import { trialZone } from '../render/scenery/treeCards'
import { createLiftView } from '../render/scenery/liftView'
import { createBuildingView } from '../render/scenery/buildingView'
import { createVillageView } from '../render/scenery/villageView'
import { guestLanes } from '../world/villageGuests'
import { createRoadView } from '../render/scenery/roadView'
import { createSignView, type PlaceLabel } from '../render/scenery/signView'
import { createParkView } from '../render/scenery/parkView'
import { mergeStatic } from '../render/mergeStatic'
import type { SceneryAssets } from '../render/scenery/sceneryAssets'
import type { Lighting } from '../render/lighting'
import type { SkiModelSpec } from '../ui/riderPanel'
import { KEYS, readJson, writeJson } from './storage'
import { scaledForest, type QualityProfile } from './settings'
import type { Stage } from './stage'

export interface ApexStage {
  stage: Stage
  surface: SurfaceField
  parkSites: ParkSite[]
  /** Swap a park's layout, remember it and rebuild the features. */
  setLayout(site: ParkSite, layout: string): void
  /** 0.6 to 1.4: tree reach from the settings. */
  setViewDistance(scale: number): void
}

/**
 * Assemble the Apex scene from the loaded world: terrain, forest, lifts,
 * village, roads, signs and parks, plus the collision indices the frame loop
 * needs. `phase` marks load timing for `?perf`.
 */
export function buildApexStage(
  world: World,
  scene: THREE.Object3D,
  lighting: Lighting,
  options: {
    quality: QualityProfile
    viewDistance: number
    ski: SkiModelSpec
    phase?: (name: string) => void
    scenery?: SceneryAssets
    /** The forest card trial beside the Quickdraw (treeCards.ts); false turns it off (`?nocards`). */
    treeCards?: boolean
  },
): ApexStage {
  const { grid, resort, canopy } = world
  const { quality } = options
  // Claim Jumper drops in off Rookie's Trail; Prospector doglegs in on its skier's left (Stu, 2026-12-02).
  const parkSites = apexParkSites(resort.parks, resort.runs, grid.heightAt, resort.lifts)
  // The trail map and the run's own snow follow Prospector's new line.
  const prospector = parkSites.find((site) => site.name === 'Prospector' && site.dropIn)
  const prospectorRun = resort.runs.find((run) => run.name === 'Prospector' && run.kind === 'line')
  if (prospector && prospectorRun) prospectorRun.parts = [prospector.line]
  // No cabin on a landing: buildings mapped inside a park's lanes stand beside it instead (before the surface clears their lots).
  resort.buildings = buildingsClearOfParks(resort.buildings, parkSites)
  const defaultLayouts = new Map(parkSites.map((site) => [site.name, site.layout]))
  const savedLayouts = readJson<Record<string, string>>(KEYS.parkLayouts, {})
  for (const site of parkSites) if (savedLayouts[site.name]) site.layout = savedLayouts[site.name]
  const surface = buildSurface(
    grid,
    resort,
    2.5,
    parkSites.flatMap((site) => [
      {
        name: site.name,
        line: site.line,
        // Multi-lane parks need room for side-by-side features.
        halfWidth: ['Claim Jumper', 'Okanagan Park', 'Prospector', 'Aerial Site'].includes(site.name) ? 28 : 18,
      },
      // The drop-in axis and its three lanes are park snow even where it cuts a corner of the mapped way.
      ...(site.featureLine ? [{ name: site.name, line: site.featureLine, halfWidth: site.name === 'Claim Jumper' ? 34 : 26 }] : []),
    ]),
    { exposure: buildExposure(grid, { originElevation: world.manifest.originElevation, cover: canopy?.cover }), canopyCover: canopy?.cover },
  )
  options.phase?.('apex: surface')
  const terrain = createTerrainView(grid, surface, canopy, lighting, quality.terrain)
  options.phase?.('apex: terrain view')
  // Rock drops (West Bank beside a Quickdraw tower, The Pit, the Tooth Tusk choke), the bowl's
  // cornices and pillows, and the moguls, which stay off both.
  const { quickdraw, outcrops, comp, moguls, cliffs, clearOfTrees } = buildSnowFeatures(grid, resort, surface, canopy)
  // Moguls and chop: drawn near the camera only, coarser on Low (the physics keeps every bump).
  const mogulView = createMogulView(moguls, terrain.material, MOGUL_DETAIL[quality.level])
  scene.add(terrain.mesh, mogulView.object, createCliffView(outcrops, grid.heightAt, terrain.material))
  options.phase?.('apex: moguls')
  const apron = buildApron(grid, world.horizon)
  scene.add(createApronView(apron, lighting).mesh)

  options.phase?.('apex: apron')
  // Trunk positions are terrain, not a graphics setting.
  const forest = plantForest(grid, resort, surface, canopy, {
    density: quality.forestDensity,
    originElevation: world.manifest.originElevation,
  })
  // Clean run-ins and landings around the rock drops, and no trunks through a cornice or pillow.
  // And none in a park feature's lane: one stood on the takeoff of Claim Jumper's second Pro gap (2026-12-23).
  const lanesNow = parkSites.flatMap((site) => placeFeatures(site, site.layout, grid.heightAt))
  for (const chunk of forest.chunks) chunk.trees = chunk.trees.filter((t) => clearOfTrees(t.x, t.z) && clearOfFeatures(lanesNow, t.x, t.z))
  forest.count = forest.chunks.reduce((n, c) => n + c.trees.length, 0)
  const trunks = indexTrunks(forest)
  options.phase?.('apex: forest')
  const apronForest = plantApronForest(apron, grid, { density: quality.apronForestDensity, reach: quality.apronForestReach })
  forest.chunks.push(...apronForest.chunks)
  forest.count += apronForest.count
  // The detail object is live: the view distance setting rewrites it in place.
  options.phase?.('apex: apron forest')
  const forestDetail = scaledForest(quality.forest, options.viewDistance)
  // Forest card trial: painted cut-outs for the near trees on one stretch beside the Quickdraw.
  const quickdrawLine = resort.lifts.find((lift) => /quick\s*draw/i.test(lift.name))?.line
  const cardZone = options.treeCards !== false && quickdrawLine
    ? trialZone(quickdrawLine, (x, z) => grid.heightAt(x, z) + world.manifest.originElevation)
    : null
  const forestView = createForestView(forest, forestDetail, cardZone)
  scene.add(forestView.object)

  options.phase?.('apex: forest view')
  const lifts = createLiftView(resort.lifts, grid.heightAt)
  lifts.object.traverse((child) => (child.castShadow = !child.userData.noShadow))
  mergeStatic(lifts.object, (object) => Boolean(object.userData.hood || object.userData.apart))
  scene.add(lifts.object)
  // The Billy Goat Hut is modelled by hand on its OSM footprint, so that shell is not drawn.
  const shells = buildBuildings(resort.buildings, grid.heightAt, canopy ? { grid, canopy } : undefined)
  const hutFootprint = shells.find((b) => b.id === SUMMIT_HUT_FOOTPRINT)?.ring ?? null
  const buildings = shells.filter((b) => b.id !== SUMMIT_HUT_FOOTPRINT)
  for (const building of buildings) building.door = placeEntrance(building, resort.roads)
  // Decks first: the building view keeps snow banks off the walls they lean on.
  const village = buildVillage(grid, canopy, resort.roads, resort.runs, buildings, resort.lifts, undefined, hutFootprint)
  const props = placeVillageProps(buildings, resort.roads, village.decks, {
    heightAt: grid.heightAt,
    avoid: [
      ...resort.lifts.map((lift) => ({ line: lift.line, clear: LIFT_CLEAR })),
      ...parkSites.map((site) => ({ line: site.featureLine ?? site.line, clear: PARK_CLEAR })),
    ],
  })
  const buildingView = createBuildingView(buildings, options.scenery?.buildings ?? null, {
    detail: quality.villageDetail,
    heightAt: grid.heightAt,
    decks: village.decks,
    props,
  })
  scene.add(buildingView.object)
  options.phase?.('apex: terrain, forest, lifts, buildings')

  const lanes = guestLanes(village, buildings, props, resort.lifts, grid.heightAt)
  const villageView = createVillageView(village, grid.heightAt, { detail: quality.villageDetail, lanes })
  scene.add(villageView.object)
  options.phase?.('apex: village')
  const solid: Building[] = [...buildings]
  // Racks, tables and woodpiles are solid up to their height: riders in the air clear them.
  props.forEach((prop, i) => {
    const ground = grid.heightAt(prop.x, prop.z)
    const base = Number.isFinite(ground) ? ground : 0
    solid.push({ id: `prop-${i}`, name: PROP_NAMES[prop.kind], kind: 'prop', type: 'shed', ring: propRing(prop), base, eaves: base + prop.height, roof: null, palette: 0 })
  })
  if (village.hut) {
    // The hut with its deck, and the patrol sled parked beside it.
    solid.push({ id: 'hut', name: 'Billy Goat Hut', kind: 'hut', type: 'shed', ring: hutRing(village.hut), base: 0, eaves: 0, roof: null, palette: 0 })
    solid.push({ id: 'hut-sled', name: 'Patrol snowmobile', kind: 'hut', type: 'shed', ring: hutSled(village.hut).ring, base: 0, eaves: 0, roof: null, palette: 0 })
  }

  const centres = buildings.map((b) => centroid(b.ring))
  const nearVillage = (x: number, z: number) => centres.some(([cx, cz]) => (cx - x) ** 2 + (cz - z) ** 2 < 90 * 90)
  const anyHeight = (x: number, z: number) => {
    const h = grid.heightAt(x, z)
    return Number.isFinite(h) ? h : apron.heightAt(x, z)
  }
  scene.add(createRoadView(resort.roads, anyHeight, nearVillage).object)
  const places: PlaceLabel[] = buildings.filter((b) => b.name).map((b) => {
    const [x, z] = centroid(b.ring)
    return { name: b.name!, x, z, y: b.eaves + (b.roof?.rise ?? 0) + 3 }
  })
  if (village.hut) {
    places.push({
      name: 'Billy Goat Hut',
      x: village.hut.x,
      z: village.hut.z,
      y: anyHeight(village.hut.x, village.hut.z) + 6.5,
      // The name is painted under the gable; a ground board would stand inside the hut.
      board: false,
    })
  }
  // OSM's Beaconsfield node carries Apex Mountain's 2247 m; label peaks from the LiDAR instead.
  const peaks = resort.peaks.map((peak) => {
    const ground = grid.heightAt(peak.x, peak.z)
    return { ...peak, ele: Number.isFinite(ground) ? ground + world.manifest.originElevation : peak.ele }
  })
  options.phase?.('apex: solids')
  const signs = createSignView(resort.runs, peaks, anyHeight, places)
  scene.add(signs.object)
  scene.add(createBoundaryView(resort.boundary, grid.heightAt, resort.roads).object)
  const summitFlags = createSummitFlags(resort.lifts, grid.heightAt)
  const spindrift = createSpindrift(grid, surface, quality.level === 'low')
  scene.add(spindrift.mesh)
  scene.add(summitFlags.object)
  // Flat stretches of the runs carry the skier (no skating), with booster zones on the long traverses.
  const glide = buildGlide(resort.runs, grid.heightAt)
  const boosterView = createBoosterView(glide.boosters, grid.heightAt)
  scene.add(boosterView.object)
  // Lift lanes down the side of Grandfather's and Grandmother's where the blacks come back in.
  const liftLanes = buildSkipLanes(resort.runs, grid.heightAt, {
    boosters: glide.boosters,
    clear: (x, z) => !trunks.hit(x, z, 1.5) && !solid.some((b) => pointInRing(x, z, b.ring)),
  })
  const liftLaneView = createLiftLaneView(liftLanes, grid.heightAt)
  scene.add(liftLaneView.object)
  // Telecom towers on Beaconsfield (in the crop, solid) and on Apex Mountain (horizon only).
  const apexPeak = EXTRA_PEAKS.find((p) => p.name === 'Apex Mountain')
  const localTowers = beaconsfieldTowers(grid.heightAt)
  scene.add(createTelecomView([...localTowers, ...(apexPeak ? apexMountainTowers(anyHeight, apexPeak) : [])]).object)
  for (const tower of localTowers) {
    const r = tower.kind === 'cabinet' ? 1.7 : tower.kind === 'lattice' ? 1.9 : 0.8
    const ring: [number, number][] = [[tower.x - r, tower.z - r], [tower.x + r, tower.z - r], [tower.x + r, tower.z + r], [tower.x - r, tower.z + r]]
    solid.push({ id: `telecom-${solid.length}`, name: 'Telecom tower', kind: 'hut', type: 'shed', ring, base: 0, eaves: 0, roof: null, palette: 0 })
  }
  // The Tooth/Tusk signpost (Rise & Alpine video) and the standing mogul course's blue fence down
  // Kristi's (NORAM footage); the fence and the signpost are solid. The orange summit fence is gone
  // (Stu, 2026-12-09: it stood on the wrong side of the top, and the top does not need it for now).
  const signpost = toothTuskSignpost(resort.runs.find((run) => run.name === 'Tooth Tusk'), grid)
  const course = comp ? courseDressing(comp) : null
  const landmarks = createLandmarkView([], signpost, grid.heightAt, course)
  scene.add(landmarks.object)
  for (const line of course ? [course.fence] : []) {
    for (let i = 1; i < line.length; i++) solid.push(wallSolid(`fence-${solid.length}`, line[i - 1], line[i], 0.4))
  }
  if (signpost) solid.push(wallSolid('signpost', [signpost.x - 0.1, signpost.z], [signpost.x + 0.1, signpost.z], 0.2, 'post'))
  // The direction board at the top of Quickdraw, ahead of where the chair sets riders down.
  const summitBoard = quickdraw ? summitBoardFor(quickdraw, resort.runs, cliffs.sampleTerrain, indexBuildings(solid), trunks) : null
  const summitBoardView = summitBoard ? createSummitBoardView(summitBoard, grid.heightAt) : null
  if (summitBoardView) scene.add(summitBoardView.object)
  let lastFlagTime = performance.now()

  // Park features sit on top of the LiDAR ground; rebuilt when a layout changes.
  let overlay!: ParkOverlay
  /** An event's own terrain (the mogul comp), laid over everything while it runs. */
  let eventLayer: Parameters<NonNullable<Stage['setEventTerrain']>>[0] = null
  let parkView: ReturnType<typeof createParkView> | null = null
  /** The parks whose finish lines show, by name: the one whose run is on and any beside it (`Stage.showParkFinish`). */
  let finishFor: readonly string[] = []
  const finishIndexes = () => finishFor.map((name) => finishSites.indexOf(name)).filter((i) => i >= 0)
  let finishSites: string[] = []
  let stage: Stage | null = null
  const rebuildParks = () => {
    const perSite = parkSites.map((site) => placeFeatures(site, site.layout, grid.heightAt))
    // Row boards on the side away from the park next door.
    const sides = parkSignSides(parkSites)
    perSite.forEach((placed, i) => placed.forEach((f) => f.row && (f.row.signSide = sides[i])))
    const features = perSite.flat()
    overlay = buildParkOverlay(features, cliffs.sampleTerrain, grid.heightAt)
    if (parkView) {
      scene.remove(parkView.object)
      parkView.dispose()
    }
    const parkSigns = parkSites.map((site, i) => {
      // Beside the drop-in, outside the right edge of the lanes (never in a lane's run-in).
      const spot = entranceSignSpot(site.featureLine ?? site.line, perSite[i])
      return { name: site.name, layout: LAYOUTS.find((l) => l.id === site.layout)?.label ?? site.layout, ...spot }
    })
    // Each park's finish line, stopped short of the trees at either end.
    const found = parkSites.flatMap((site, i) => {
      const finish = parkFinishSpot(site, perSite[i])
      return finish ? [{ site: site.name, finish: trimFinish(finish, (x, z, room) => Boolean(trunks.hit(x, z, room))) }] : []
    })
    finishSites = found.map((f) => f.site)
    parkView = createParkView(overlay, grid.heightAt, lighting, parkSigns, quality.level === 'low' ? 0.55 : 0.4, found.map((f) => f.finish))
    parkView.showFinish(finishIndexes())
    scene.add(parkView.object)
    if (stage) stage.env.rails = overlay.rails
  }
  options.phase?.('apex: signs')
  rebuildParks()
  options.phase?.('apex: parks')
  // Deep snow: the skis cut trenches the sim reads back; Medium and up also draw them.
  const stamper = createStamper(createSnowDeform())
  const snowPatch = quality.snowPatch ? createSnowPatchView(grid, stamper.field, terrain.material, quality.snowPatch) : null
  if (snowPatch) scene.add(snowPatch.mesh)
  // The race track of the event that is on, if any (see `setRaceTrack`).
  let track: TrackMask | null = null
  const sampleSurface = createSurfaceSampler(grid, surface, canopy, {
    inPark: (x, z) => overlay.inside(x, z),
    onMogul: moguls.onMogul,
    deform: stamper.packed,
    groomedAt: (x, z) => track?.inside(x, z) ?? false,
  })

  const slope: Slope = {
    id: 'apex',
    label: 'Apex',
    width: grid.width,
    depth: grid.depth,
    originX: 0,
    originZ: 0,
    visualStep: grid.step,
    spawn: world.course.spawn,
    sampleTerrain: (x, z) => {
      const base = overlay.sampleTerrain(x, z)
      return base && eventLayer ? eventLayer(base, x, z) : base
    },
    sampleSurface,
  }
  stage = {
    slope,
    world,
    trunks,
    buildings: indexBuildings(solid),
    snow: terrain.material,
    advanceLifts: lifts.update,
    chairRiders: { near: lifts.ridersNear, seat: lifts.chairSeat, cheer: lifts.cheer },
    ride: (lift) => lifts.ride(lift.id),
    alignChair: (lift, s) => lifts.alignChair(lift.id, s),
    liftLanes,
    features: () => overlay.features,
    env: { sampleSurface, rails: overlay.rails, assist: true, ski: options.ski, glide: glideWithLanes(glide.at, liftLanes) },
    snowDeform: { stamper, patch: snowPatch },
    setEventTerrain(layer) {
      eventLayer = layer
    },
    showParkFinish(siteNames) {
      finishFor = siteNames ?? []
      parkView?.showFinish(finishIndexes())
    },
    setRaceTrack(next) {
      track = next ? trackMask(next.line, next.halfWidth) : null
      const mask = track
      const kept = moguls.clear(mask ? (x, z) => mask.inside(x, z) : null)
      mogulView.keep(mask ? new Set(kept) : null)
    },
    eventLayout(siteName, layout) {
      const site = parkSites.find((s) => s.name === siteName)
      if (!site) return
      const next = layout ?? savedLayouts[siteName] ?? defaultLayouts.get(siteName) ?? site.layout
      if (next === site.layout) return
      site.layout = next
      rebuildParks()
    },
    update(camera) {
      terrain.update(camera.x, camera.z)
      mogulView.update(camera)
      landmarks.update(camera)
      forestView.update(camera)
      spindrift.update(camera)
      buildingView.update(camera)
      villageView.update(camera)
      signs.update(camera)
      parkView?.update(camera)
      lifts.clearView(camera)
      // The 3 m summit board is a speck past a few hundred metres.
      if (summitBoard && summitBoardView) summitBoardView.object.visible = Math.hypot(camera.x - summitBoard.x, camera.z - summitBoard.z) < SUMMIT_BOARD_DRAWN
      const now = performance.now()
      summitFlags.update(Math.min(0.1, (now - lastFlagTime) / 1000), camera)
      boosterView.update(now / 1000)
      liftLaneView.update(now / 1000)
      lastFlagTime = now
    },
    describe: () =>
      `${forestView.drawn.toLocaleString()} / ${forest.count.toLocaleString()} trees (${forest.source}) · ${buildings.length} buildings · ` +
      `${village.cars.length} cars in ${village.lots.length} lots · ${village.decks.length} decks · ${props.length} props` +
      (grid.detail ? ` · ${terrain.detailTiles} 2 m tiles` : ''),
  }
  return {
    stage,
    surface,
    parkSites,
    setLayout(site, layout) {
      site.layout = layout
      savedLayouts[site.name] = layout
      writeJson(KEYS.parkLayouts, savedLayouts)
      rebuildParks()
    },
    setViewDistance(scale) {
      Object.assign(forestDetail, scaledForest(quality.forest, scale))
    },
  }
}

function centroid(ring: [number, number][]): [number, number] {
  let x = 0, z = 0
  for (const [px, pz] of ring) ((x += px), (z += pz))
  return [x / ring.length, z / ring.length]
}

/** Metres from the camera within which the summit direction board is drawn (3 m wide: about 7 px at 500 m on a 1280 px screen). */
const SUMMIT_BOARD_DRAWN = 500

/** A thin solid from `a` to `b`, `half` metres either side: a run of fence, or a post. */
function wallSolid(id: string, a: [number, number], b: [number, number], half: number, kind: 'fence' | 'post' = 'fence'): Building {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
  const nx = (-(b[1] - a[1]) / length) * half, nz = ((b[0] - a[0]) / length) * half
  const ring: [number, number][] = [[a[0] + nx, a[1] + nz], [b[0] + nx, b[1] + nz], [b[0] - nx, b[1] - nz], [a[0] - nx, a[1] - nz]]
  return { id, name: kind === 'post' ? 'Signpost' : null, kind, type: 'shed', ring, base: 0, eaves: 0, roof: null, palette: 0 }
}

/**
 * The summit board for `lift`: where the chair's unload (`chooseExit`, the
 * same call the ride makes) leaves the rider, then a few metres ahead of them.
 */
function summitBoardFor(
  lift: Lift,
  runs: Run[],
  sample: SampleTerrain,
  solids: ReturnType<typeof indexBuildings>,
  trunks: ReturnType<typeof indexTrunks>,
) {
  const line = lift.line
  if (line.length < 2) return null
  const [ax, az] = line[line.length - 2]
  const [bx, bz] = line[line.length - 1]
  const blocked = (x: number, z: number) => Boolean(solids.hit(x, z) || trunks?.hit(x, z, 1.2))
  const spot = chooseExit(bx, bz, Math.atan2(bx - ax, bz - az), {
    aerial: true,
    sample,
    blocked,
    lineDistanceSq: (x, z) => nearestOnPolyline(x, z, line).distanceSq,
    leaving: runsLeaving(runs, lift.top),
  })
  // Clear of the top station and the chairs coming round the bullwheel,
  // ...and of the operator hut across the unload, which is not a solid.
  const nearLine = (x: number, z: number) => nearestOnPolyline(x, z, line).distanceSq < 10 * 10 || Math.hypot(x - bx, z - bz) < 18
  return placeSummitBoard(runs, lift.top, spot, (x, z) => blocked(x, z) || nearLine(x, z) || !sample(x, z))
}
