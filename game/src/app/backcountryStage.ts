import * as THREE from 'three'
import type { Slope } from '../sim'
import { buildSurface } from '../world/surface'
import { buildApron } from '../world/apron'
import { buildExposure } from '../world/exposure'
import { indexTrunks, makeRandom } from '../world/forest'
import { indexBuildings, type Building } from '../world/buildings'
import { buildParkOverlay, type ParkOverlay, type ParkSite } from '../world/park'
import { placeBackcountryFeatures } from './backcountryLineup'
import { pointAlong } from '../world/resort'
import { createSurfaceSampler } from '../world/snow'
import { createSnowDeform, createStamper } from '../world/snowDeform'
import { mountainFeatures } from '../world/backcountry/loadWorld'
import { plantBackcountryForest, TREE_BAND } from '../world/backcountry/forest'
import type { MountainFeatures } from '../world/backcountry/generate'
import { createTerrainView } from '../render/terrain/terrainView'
import { createApronView } from '../render/terrain/apronView'
import { createCliffView } from '../render/terrain/cliffView'
import { createSnowFormView } from '../render/terrain/snowFormView'
import { buildCliffs, makeOutcrop, pillowShape } from '../world/cliffs'
import { createSnowPatchView } from '../render/terrain/snowPatchView'
import { createForestView } from '../render/scenery/forestView'
import { createParkView } from '../render/scenery/parkView'
import { scaledForest } from './settings'
import type { StageBuilder } from './locations'
import type { Stage } from './stage'

/**
 * The generated mountain in its first, plain form: bare snow and rock, a belt of trees, the long
 * park on its shoulder, and poles marking the drop points, the cliff lines and the sled track.
 * No lifts, runs or village: the resort on this World is empty.
 */
export const buildBackcountryStage: StageBuilder = (world, scene, lighting, options) => {
  const { grid, resort } = world
  const { quality } = options
  const features = mountainFeatures(world)
  const parkLine = features.park.line
  const parkSite: ParkSite = { id: 'backcountry/long-park', name: 'Long park', line: parkLine, layout: 'long', featureLine: parkLine }
  // The sled track is packed hard by sleds: firm going on it, loose snow (where a sled rides like a ski) off it.
  const surface = buildSurface(grid, resort, 2.5, [{ name: parkSite.name, line: parkLine, halfWidth: features.park.halfWidth - 2 }], {
    trails: [{ name: 'Sled track', line: features.sledTrack.line, halfWidth: features.sledTrack.halfWidth }],
  })
  options.phase?.('backcountry: surface')
  // Snow holds on this mountain's steeps; rock shows only on the cliff faces and the sides of the ribs.
  // Wind crust on the ribs, spines, knolls and roll-overs, so the shape of the hill can be read from above it.
  // Drawn only: the snow rides the same everywhere until the snow-on-steeps pass.
  const exposure = buildExposure(grid, { originElevation: features.originElevation, fromElevation: features.originElevation + TREE_BAND.to, fullElevation: features.originElevation + TREE_BAND.top + 80 })
  const terrain = createTerrainView(grid, { ...surface, exposure }, null, lighting, { ...quality.terrain, rockSlopeDeg: [48, 58] })
  scene.add(terrain.mesh)
  options.phase?.('backcountry: terrain view')
  scene.add(createApronView(buildApron(grid, null), lighting).mesh)

  // Every step on the mountain is a block with a true edge: the cliff band, the cornice, wind lips, rollers and pillow drops.
  const steps = features.drops.flatMap((drop, i) => {
    const outcrop = makeOutcrop(grid, drop.x, drop.z, drop.width, drop.depth, drop.height, features.seed * 0.01 + i * 1.7, pillowShape(drop))
    return outcrop ? [{ outcrop, rock: drop.kind === 'cliff' }] : []
  })
  const outcrops = steps.map((s) => s.outcrop)
  const cliffs = buildCliffs(outcrops, grid.sampleTerrain)
  // Only the cliff band is rock; every other step is a drift of the same snow as the hill.
  scene.add(createCliffView(steps.filter((s) => s.rock).map((s) => s.outcrop), grid.heightAt, terrain.material))
  const snowForms = createSnowFormView(steps.filter((s) => !s.rock).map((s) => s.outcrop), grid.heightAt, terrain.material)
  scene.add(snowForms.mesh)

  const forest = plantBackcountryForest(grid, features, { density: quality.forestDensity, ecology: options.location.ecology })
  const trunks = indexTrunks(forest)
  const forestDetail = scaledForest(quality.forest, options.viewDistance)
  const forestView = createForestView(forest, forestDetail)
  scene.add(forestView.object)
  options.phase?.('backcountry: forest')

  const built = placeBackcountryFeatures(features, grid.heightAt)
  const placed = [...built.park, ...built.hits]
  const overlay: ParkOverlay = buildParkOverlay(placed, cliffs.sampleTerrain, grid.heightAt)
  const [sx, sz] = pointAlong(parkLine, 8)
  const [ax, az] = pointAlong(parkLine, 14)
  const yaw = Math.atan2(sx - ax, sz - az)
  const parkView = createParkView(overlay, grid.heightAt, lighting, [{ name: parkSite.name, layout: `${built.park.length} features`, x: sx + Math.cos(yaw) * 5, z: sz - Math.sin(yaw) * 5, yaw }], quality.level === 'low' ? 0.55 : 0.4)
  scene.add(parkView.object)
  options.phase?.('backcountry: park')

  const markers = createMarkers(features, grid.heightAt)
  scene.add(markers.object)

  const stamper = createStamper(createSnowDeform())
  const snowPatch = quality.snowPatch ? createSnowPatchView(grid, stamper.field, terrain.material, quality.snowPatch) : null
  if (snowPatch) scene.add(snowPatch.mesh)
  const sampleSurface = createSurfaceSampler(grid, surface, null, { inPark: (x, z) => overlay.inside(x, z), deform: stamper.packed })

  const slope: Slope = {
    id: 'backcountry',
    label: features.name,
    width: grid.width,
    depth: grid.depth,
    originX: 0,
    originZ: 0,
    visualStep: grid.step,
    spawn: world.course.spawn,
    sampleTerrain: overlay.sampleTerrain,
    sampleSurface,
  }
  const stage: Stage = {
    slope,
    world,
    trunks,
    buildings: indexBuildings(markers.solid),
    snow: terrain.material,
    ride: null,
    features: () => overlay.features,
    sled: sledHome(features),
    env: { sampleSurface, rails: overlay.rails, assist: true, ski: options.ski },
    snowDeform: { stamper, patch: snowPatch },
    update(camera) {
      terrain.update(camera.x, camera.z)
      forestView.update(camera)
      parkView.update(camera)
    },
    describe: () =>
      `${features.name} · seed ${features.seed} · ${features.drop.toFixed(0)} m drop · ${forestView.drawn.toLocaleString()} / ${forest.count.toLocaleString()} trees · ${built.park.length} park features · ${built.hits.length} hits · ${outcrops.length} drops`,
  }
  return {
    stage,
    surface,
    parkSites: [parkSite],
    setLayout() {},
    setViewDistance(scale) {
      Object.assign(forestDetail, scaledForest(quality.forest, scale))
    },
  }
}

/** The sled waits at the foot of the sled track by the hut, pointing up it. */
function sledHome(features: MountainFeatures) {
  const track = features.sledTrack.line
  const [x0, z0] = track[0]
  const [x1, z1] = track[Math.min(3, track.length - 1)]
  const heading = Math.atan2(-(x1 - x0), z1 - z0)
  // A few metres off the track's start, beside it.
  return { home: { x: x0 - Math.cos(heading) * 4, z: z0 - Math.sin(heading) * 4, heading }, track }
}

/** Poles and the hut: plain shapes that say where things are until the art pass. */
function createMarkers(features: MountainFeatures, heightAt: (x: number, z: number) => number) {
  const object = new THREE.Group()
  object.name = 'backcountry-markers'
  const poles: { x: number; z: number; height: number; colour: number }[] = []
  // Marked cliff lines: a pair of orange poles at the ends of each lip.
  for (const cliff of features.drops) {
    if (!cliff.marked) continue
    for (const side of [-1, 1]) poles.push({ x: cliff.x + side * (cliff.width / 2 + 4), z: cliff.z - cliff.depth - 4, height: 3.2, colour: 0xff2a2a })
  }
  // Drop points: one tall pole each.
  for (const point of features.dropPoints) poles.push({ x: point.x + 9, z: point.z - 7, height: 6, colour: 0xd0208a })
  // The sled track: a low pole on its east side every 60 m.
  const track = features.sledTrack.line
  let along = 0
  let next = 30
  for (let i = 1; i < track.length; i++) {
    const [ax, az] = track[i - 1]
    const [bx, bz] = track[i]
    const length = Math.hypot(bx - ax, bz - az)
    while (next <= along + length) {
      const t = (next - along) / length
      const nx = -(bz - az) / length
      const nz = (bx - ax) / length
      poles.push({ x: ax + (bx - ax) * t + nx * (features.sledTrack.halfWidth + 1), z: az + (bz - az) * t + nz * (features.sledTrack.halfWidth + 1), height: 1.8, colour: 0x1c1c1c })
      next += 60
    }
    along += length
  }
  // The main line: a wand every 50 m from the summit to the hut, so the designed line can be found and speed can be read.
  for (let i = 1; i < features.mainLine.length; i++) {
    const [x, z] = features.mainLine[i]
    if (z > features.summit.z + 20 && z < features.hut.z - 40) poles.push({ x: x - 14, z, height: 2.4, colour: 0xff6a1a })
  }
  const mesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.09, 0.09, 1, 6), new THREE.MeshLambertMaterial(), poles.length)
  const matrix = new THREE.Matrix4()
  const colour = new THREE.Color()
  poles.forEach((pole, i) => {
    const ground = heightAt(pole.x, pole.z)
    matrix.makeScale(pole.height > 4 ? 1.6 : 1, pole.height, pole.height > 4 ? 1.6 : 1)
    matrix.setPosition(pole.x, (Number.isFinite(ground) ? ground : 0) + pole.height / 2, pole.z)
    mesh.setMatrixAt(i, matrix)
    mesh.setColorAt(i, colour.setHex(pole.colour))
  })
  mesh.frustumCulled = false
  object.add(mesh)

  // Rock tips through the snow above the trees: low, not solid, there so the eye has something to measure speed and pitch against.
  const random = makeRandom(features.seed + 5)
  const tips: THREE.Matrix4[] = []
  const treeTop = features.zones.find((zone) => zone.id === 'glades')?.fromZ ?? 0
  const spin = new THREE.Quaternion()
  const up = new THREE.Vector3(0, 1, 0)
  for (let i = 0; i < 26000 && tips.length < 5200; i++) {
    const x = 300 + random() * 3400
    const z = features.summit.z - 200 + random() * (treeTop + 500 - features.summit.z)
    const size = 0.35 + random() * random() * 1.5
    const turn = random() * Math.PI * 2
    // Clumps, not an even sprinkle.
    if (Math.sin(x / 47 + Math.sin(z / 83) * 2) * Math.cos(z / 61 + x / 130) < 0.25 + random() * 0.4) continue
    const ground = heightAt(x, z)
    if (!Number.isFinite(ground) || ground < TREE_BAND.to) continue
    tips.push(new THREE.Matrix4().compose(new THREE.Vector3(x, ground + size * 0.12, z), spin.setFromAxisAngle(up, turn), new THREE.Vector3(size * 1.6, size * 0.55, size * 1.2)))
  }
  const rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ color: 0x5b5a58, flatShading: true }), tips.length)
  tips.forEach((tip, i) => rocks.setMatrixAt(i, tip))
  rocks.frustumCulled = false
  object.add(rocks)

  // The hut: a grey box with a pitched roof, solid to ride into.
  const { x, z } = features.hut
  const ground = heightAt(x, z)
  const hut = new THREE.Group()
  const wall = new THREE.Mesh(new THREE.BoxGeometry(9, 3.4, 6), new THREE.MeshLambertMaterial({ color: 0x77736c }))
  wall.position.y = 1.7
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 5.6, 2.2, 4, 1), new THREE.MeshLambertMaterial({ color: 0x3d3b39 }))
  roof.rotation.y = Math.PI / 4
  roof.scale.set(1.25, 1, 0.85)
  roof.position.y = 4.5
  hut.add(wall, roof)
  hut.position.set(x, ground, z)
  hut.traverse((child) => (child.castShadow = true))
  object.add(hut)
  const ring: [number, number][] = [[x - 4.5, z - 3], [x + 4.5, z - 3], [x + 4.5, z + 3], [x - 4.5, z + 3]]
  const solid: Building[] = [{ id: 'backcountry-hut', name: 'Hut', kind: 'hut', ring, base: ground, eaves: ground + 3.4, roof: null, palette: 0 }]
  return { object, solid }
}
