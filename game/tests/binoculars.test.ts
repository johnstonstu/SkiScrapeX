import { describe, expect, it } from 'vitest'
import { FIXED_DT, createSkiState, stepSkier, type SkiEnv } from '../src/sim'
import { DESIGN } from '../src/world/backcountry/design'
import { generateMountain } from '../src/world/backcountry/generate'
import { backcountryWorld } from '../src/world/backcountry/loadWorld'
import { plantBackcountryForest } from '../src/world/backcountry/forest'
import { indexTrunks } from '../src/world/forest'
import { buildSurface } from '../src/world/surface'
import { buildCliffs, makeOutcrop, pillowShape } from '../src/world/cliffs'
import { createSurfaceSampler } from '../src/world/snow'
import { buildParkOverlay } from '../src/world/park'
import { placeBackcountryFeatures } from '../src/app/backcountryLineup'
import { BACKCOUNTRY } from '../src/app/locations'
import { aimAt, aimDir, castToSnow, checkSpot, fallLine, nextTarget, pickTarget, type LookGround } from '../src/app/binoculars'
import type { TerrainManifest } from '../src/world/loadWorld'

const mountain = generateMountain(DESIGN)
const { columns, rows, step, heights, features } = mountain
const manifest = { version: 1, columns, rows, stepMetres: step, originElevation: DESIGN.originElevation, heightEncoding: 'float32-le', attribution: 'test' } as TerrainManifest
const world = backcountryWorld(manifest, heights, features, null)
const { grid } = world
const forest = plantBackcountryForest(grid, features, { density: 1, ecology: BACKCOUNTRY.ecology })
const trunks = indexTrunks(forest)
const ground: LookGround = {
  width: grid.width,
  depth: grid.depth,
  heightAt: grid.heightAt,
  treeAt: (x, z, r) => Boolean(trunks.hit(x, z, r)),
  hazards: features.drops,
  keepClear: [
    ...features.hits.flatMap((hit) => hit.line.map(([x, z]) => ({ x, z, r: 16, reason: 'On a built hit' }))),
    ...features.park.line.map(([x, z]) => ({ x, z, r: features.park.halfWidth, reason: 'In the park' })),
  ],
}
const targets = features.dropPoints
const eyeAt = (x: number, z: number) => ({ x, y: grid.heightAt(x, z) + 1.75, z })
const hut = eyeAt(features.hut.x, features.hut.z - 40)
const FOV = (34 * Math.PI) / 180

describe('binoculars: aiming at the snow', () => {
  it('finds where the aim meets the snow', () => {
    const at = targets.find((t) => t.id === 'face')!
    const aim = aimAt(hut, at.x, grid.heightAt(at.x, at.z), at.z)
    const hit = castToSnow(hut, aimDir(aim.yaw, aim.pitch), grid.heightAt)
    expect(hit).not.toBeNull()
    expect(Math.abs(hit!.y - grid.heightAt(hit!.x, hit!.z))).toBeLessThan(0.05)
  })

  it('gives a heading straight down the fall line', () => {
    for (const [x, z] of [[2000, 1200], [1500, 2500], [2600, 900]]) {
      const { heading, slopeDeg } = fallLine(grid.heightAt, x, z)
      expect(slopeDeg).toBeGreaterThan(3)
      // Five metres along the heading is lower than five metres across or back up the hill.
      const h = (a: number) => grid.heightAt(x - Math.sin(a) * 5, z + Math.cos(a) * 5)
      for (const turn of [Math.PI / 2, -Math.PI / 2, Math.PI]) expect(h(heading)).toBeLessThan(h(heading + turn))
    }
  })

  it('refuses rock, flats, cliff tops and the map edge', () => {
    expect(checkSpot(ground, 10, 10).ok).toBe(false)
    const cliff = features.drops.find((d) => d.kind === 'cliff')!
    expect(checkSpot(ground, cliff.x, cliff.z - 2)).toEqual({ ok: false, reason: 'Too close to a drop' })
    expect(checkSpot(ground, features.hut.x, features.hut.z).ok).toBe(false)
  })
})

describe('binoculars: snapping to starts', () => {
  it('snaps to every listed start when aimed at it from the hut', () => {
    const missed: string[] = []
    for (const target of targets.filter((t) => !t.hidden)) {
      const aim = aimAt(hut, target.x, grid.heightAt(target.x, target.z) + 2, target.z)
      const pick = pickTarget(hut, aimDir(aim.yaw, aim.pitch), FOV, targets, ground)
      if (pick.kind !== 'start' || pick.target.id !== target.id) missed.push(`${target.name}: ${pick.kind === 'start' ? pick.target.name : pick.kind}`)
    }
    expect(missed).toEqual([])
  })

  it('flicks round every listed start and back to the first', () => {
    const seen: string[] = []
    let yaw = 0
    let current: string | null = null
    for (let i = 0; i < 40; i++) {
      const next: { id: string; x: number; z: number } = nextTarget(hut, yaw, 1, targets, current)!
      if (seen[0] === next.id) break
      seen.push(next.id)
      current = next.id
      yaw = aimAt(hut, next.x, 0, next.z).yaw
    }
    expect(seen.sort()).toEqual(targets.filter((t) => !t.hidden).map((t) => t.id).sort())
  })

  it('leaves hidden starts out of the flick, but spots one in plain sight', () => {
    const hidden = targets.find((t) => t.hidden)!
    expect(hidden).toBeDefined()
    // The ridge rolls over, so it cannot be seen from right below: find a start it can be seen from.
    const look = (eye: ReturnType<typeof eyeAt>) => {
      const aim = aimAt(eye, hidden.x, grid.heightAt(hidden.x, hidden.z) - 1, hidden.z)
      return aimDir(aim.yaw, aim.pitch)
    }
    const vantage = targets.map((t) => eyeAt(t.x, t.z + 15)).find((eye) => {
      const hit = castToSnow(eye, look(eye), grid.heightAt)
      return hit && Math.hypot(hit.x - hidden.x, hit.z - hidden.z) < 10 && Math.hypot(eye.x - hidden.x, eye.z - hidden.z) > 100
    })
    expect(vantage).toBeDefined()
    const pick = pickTarget(vantage!, look(vantage!), FOV, targets, ground)
    expect(pick.kind === 'start' && pick.target.id).toBe(hidden.id)
    // Aimed a little off it, from where it cannot be seen, it is not offered.
    const below = eyeAt(hidden.x + 20, hidden.z + 420)
    const blind = pickTarget(below, look(below), FOV, targets, ground)
    expect(blind.kind === 'start' && blind.target.id).not.toBe(hidden.id)
  })
})

describe('binoculars: dropping in anywhere', () => {
  const surface = buildSurface(grid, world.resort, 5, [{ name: 'Long park', line: features.park.line, halfWidth: features.park.halfWidth - 2 }])
  const built = placeBackcountryFeatures(features, grid.heightAt)
  const outcrops = features.drops.flatMap((drop, i) => makeOutcrop(grid, drop.x, drop.z, drop.width, drop.depth, drop.height, i, pillowShape(drop)) ?? [])
  const overlay = buildParkOverlay([...built.park, ...built.hits], buildCliffs(outcrops, grid.sampleTerrain).sampleTerrain, grid.heightAt)
  const env: SkiEnv = { sampleSurface: createSurfaceSampler(grid, surface, null, { inPark: (x, z) => overlay.inside(x, z) }), rails: overlay.rails, assist: true }

  it('puts the rider on safe snow they can ride away from, wherever they look', () => {
    // A sweep of aims from the hut, a bench and the summit, across the whole mountain.
    const eyes = [hut, eyeAt(features.summit.x, features.summit.z + 20), eyeAt(targets.find((t) => t.id === 'trench-bench')!.x, targets.find((t) => t.id === 'trench-bench')!.z + 15)]
    const spots: { x: number; z: number; heading: number }[] = []
    let refused = 0
    for (const eye of eyes) {
      for (let yaw = -Math.PI; yaw < Math.PI; yaw += 0.35) {
        for (const pitch of [-0.5, -0.25, -0.1, 0.05, 0.2, 0.35]) {
          const pick = pickTarget(eye, aimDir(yaw, pitch), FOV, targets, ground)
          if (pick.kind === 'spot') spots.push(pick)
          else if (pick.kind === 'none') refused++
        }
      }
    }
    expect(spots.length).toBeGreaterThan(80)
    expect(refused).toBeGreaterThan(0)
    const problems: string[] = []
    for (const spot of spots) {
      const check = checkSpot(ground, spot.x, spot.z)
      if (!check.ok) {
        problems.push(`${spot.x.toFixed(0)},${spot.z.toFixed(0)}: ${check.reason}`)
        continue
      }
      // Six seconds from a standing start down the fall line, braking past 50 km/h.
      const s = createSkiState({ x: spot.x, z: spot.z, heading: spot.heading })
      s.y = overlay.sampleTerrain(spot.x, spot.z)!.height
      let crashed = ''
      for (let t = 0; t < 6 && !crashed; t += FIXED_DT) {
        stepSkier(s, { steer: 0, brake: s.speed > 14 ? 0.6 : 0, tuck: false }, overlay.sampleTerrain, FIXED_DT, env)
        if (s.mode === 'crashed') crashed = `crashed at ${t.toFixed(1)} s ${(s.speed * 3.6).toFixed(0)} km/h`
        // Riding straight on for seconds through a forest is the test rider's fault; trees in the first two are the spot's.
        else if (t < 2.5 && trunks.hit(s.x, s.z, 0.4)) crashed = `tree at ${t.toFixed(1)} s`
      }
      const moved = Math.hypot(s.x - spot.x, s.z - spot.z)
      if (crashed || moved < 6) problems.push(`${spot.x.toFixed(0)},${spot.z.toFixed(0)} ${check.slopeDeg.toFixed(0)}°: ${crashed || `moved ${moved.toFixed(1)} m`}`)
    }
    // A share of a percent can still clip a tree or stall on a bump; the rest must ride away.
    expect(problems.length, problems.join('\n')).toBeLessThanOrEqual(Math.ceil(spots.length * 0.03))
  })
})
