import { describe, expect, it } from 'vitest'
import { createSled, stepSled, type SledInput } from '../src/sim/sled'
import { autopilot } from '../src/sim/sledPilot'
import { DESIGN } from '../src/world/backcountry/design'
import { generateMountain } from '../src/world/backcountry/generate'
import { backcountryWorld } from '../src/world/backcountry/loadWorld'
import { plantBackcountryForest } from '../src/world/backcountry/forest'
import { indexTrunks } from '../src/world/forest'
import { buildCliffs, makeOutcrop, pillowShape } from '../src/world/cliffs'
import { BACKCOUNTRY } from '../src/app/locations'
import type { TerrainManifest } from '../src/world/loadWorld'

const mountain = generateMountain(DESIGN)
const { columns, rows, step, heights, features } = mountain
const manifest = { version: 1, columns, rows, stepMetres: step, originElevation: DESIGN.originElevation, heightEncoding: 'float32-le', attribution: 'test' } as TerrainManifest
const world = backcountryWorld(manifest, heights, features, null)
const { grid } = world
const outcrops = features.drops.flatMap((drop, i) => makeOutcrop(grid, drop.x, drop.z, drop.width, drop.depth, drop.height, i, pillowShape(drop)) ?? [])
const sample = buildCliffs(outcrops, grid.sampleTerrain).sampleTerrain
const trunks = indexTrunks(plantBackcountryForest(grid, features, { ecology: BACKCOUNTRY.ecology }))
const blocked = (x: number, z: number, r: number) => Boolean(trunks.hit(x, z, r))
const track = features.sledTrack.line
const DT = 1 / 60

describe('snowmobile on the backcountry mountain', () => {
  it('rides itself up the whole sled track from the hut to the summit without getting stuck', () => {
    const [x0, z0] = track[0]
    const [x1, z1] = track[3]
    const sled = createSled(x0, z0, Math.atan2(-(x1 - x0), z1 - z0), sample)
    let index = 0
    let t = 0
    let stuck = 0
    let knocks = 0
    let done = false
    while (t < 900 && !done) {
      const drive = autopilot(sled, track, index)
      index = drive.index
      done = drive.done
      stepSled(sled, drive.input, sample, DT, { blocked })
      if (sled.blocked) knocks++
      stuck = sled.speed < 1 ? stuck + DT : 0
      expect(stuck, `stuck at ${sled.x.toFixed(0)}, ${sled.z.toFixed(0)} after ${t.toFixed(0)} s`).toBeLessThan(5)
      t += DT
    }
    const [ex, ez] = track[track.length - 1]
    console.info(`sled track: ${t.toFixed(0)} s game time (${(t / 4).toFixed(0)} s at 4x), ${knocks} knocks, top at ${sled.y.toFixed(0)} m`)
    expect(done).toBe(true)
    expect(Math.hypot(sled.x - ex, sled.z - ez)).toBeLessThan(15)
    // About 9 minutes of riding, two at the fast-forward the game uses.
    expect(t).toBeLessThan(720)
    expect(knocks).toBeLessThan(5)
  })

  it('drives straight up the open face from the park shelf faster than the track would', () => {
    // The face below the summit runs about 30 to 35 degrees: driveable, slowly, with the throttle pinned.
    const park = features.park.line[0]
    const sled = createSled(park[0], park[1], Math.PI, sample)
    const start = sled.y
    const input: SledInput = { throttle: 1, brake: 0, steer: 0 }
    for (let t = 0; t < 60; t += DT) stepSled(sled, input, sample, DT, { blocked })
    expect(sled.y - start).toBeGreaterThan(150)
  })
})
