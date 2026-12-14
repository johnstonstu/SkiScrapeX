/**
 * Demo park: a long, wide 12° groomer away from the Apex map with one
 * progression line of every park feature, for practising and testing tricks.
 * It is its own stage; main.ts hides the Apex scenery while you are here.
 */
import * as THREE from 'three'
import { createSteadySlope, SURFACES, type Slope } from '../sim'
import { buildParkOverlay, DEMO_LINEUP, placeLineup } from '../world/park'
import type { Point2 } from '../world/resort'
import { createSlopeView } from '../render/terrain/slopeView'
import { createParkView } from '../render/scenery/parkView'
import { practiceValley } from '../render/scenery/practiceValley'
import { SnowMaterial } from '../fx'
import type { Lighting } from '../render/lighting'
import type { Stage } from './stage'
import type { SkiEnv } from '../sim'

/** Far west of the Apex crop, so no Apex lift, gate or nugget can trigger here. */
const ORIGIN_X = -9000
const WIDTH = 600
const DEPTH = 2600
const PITCH = 12

export function buildDemoPark(lighting: Lighting, ski: SkiEnv['ski'], assist: boolean, meshStep = 0.4) {
  const base = createSteadySlope(PITCH, { width: WIDTH, depth: DEPTH, originX: ORIGIN_X, originZ: 0, visualStep: 6 })
  const centre = ORIGIN_X + WIDTH / 2
  const line: Point2[] = [[centre, 40], [centre, DEPTH - 40]]
  const baseHeight = (x: number, z: number) => base.sampleTerrain(x, z)?.height ?? 0
  const overlay = buildParkOverlay(placeLineup(line, DEMO_LINEUP, 30), base.sampleTerrain, baseHeight)
  const slope: Slope = {
    ...base,
    id: 'demo-park',
    label: 'Demo park',
    spawn: { x: centre, z: 20, heading: 0 },
    sampleTerrain: (x, z) => overlay.sampleTerrain(x, z),
  }
  const root = new THREE.Group()
  root.visible = false
  const snow = new SnowMaterial({
    sunDirection: lighting.sunDirection, sunColor: lighting.sunColor, skyColor: lighting.skyColor,
    groundColor: lighting.groundColor, fogColor: lighting.fogColor, fogDensity: lighting.fogDensity,
    corduroyDepth: 0.002,
  })
  const ground = createSlopeView(base, { markers: false, material: snow })
  const valley = practiceValley(base, meshStep > 0.5)
  const parkView = createParkView(overlay, baseHeight, lighting, [{ name: 'Demo park', layout: `${overlay.features.length} features`, x: centre + 14, z: 26, yaw: Math.PI }], meshStep)
  root.add(ground.object, parkView.object, valley)
  const sampleSurface = (x: number, z: number) => (overlay.inside(x, z) ? SURFACES.park : SURFACES.groomed)
  const stage: Stage = {
    slope,
    world: null,
    trunks: null,
    buildings: null,
    snow: null,
    ride: null,
    features: () => overlay.features,
    env: { ski, assist, rails: overlay.rails, sampleSurface },
    update(camera) {
      parkView.update(camera)
    },
    describe: () => `Demo park · ${overlay.features.length} features over ${(DEPTH / 1000).toFixed(1)} km at ${PITCH}°`,
  }
  return { stage, root, spawn: slope.spawn, featureCount: overlay.features.length }
}
