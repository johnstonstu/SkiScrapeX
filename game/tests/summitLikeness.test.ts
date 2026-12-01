import { describe, expect, it } from 'vitest'
import { loadApexWorld } from './apexWorld'
import { buildBuildings, indexBuildings, type Building } from '../src/world/buildings'
import { SUMMIT_HUT_FOOTPRINT } from '../src/world/corrections'
import { HUT_DECK, hutOnFootprint, hutRing, hutSled, placeHut } from '../src/world/village'
import { isUnnamedRun, nearestOnPolyline, pointInRing, type Point2 } from '../src/world/resort'
import { placeSummitBoard, summitExits } from '../src/world/summitBoard'
import { chooseExit, runsLeaving } from '../src/app/liftExit'
import { trailSignSpots } from '../src/render/scenery/signView'

const deg = (r: number) => (r * 180) / Math.PI
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

function summit() {
  const { grid, resort } = loadApexWorld()
  const lift = resort.lifts.find((l) => /quickdraw/i.test(l.name))!
  const footprint = buildBuildings(resort.buildings, grid.heightAt).find((b) => b.id === SUMMIT_HUT_FOOTPRINT)!.ring
  const hut = placeHut(resort.lifts, resort.runs, grid, footprint)!
  const solid = (id: string, ring: Point2[]): Building => ({ id, name: id, kind: 'hut', type: 'shed', ring, base: 0, eaves: 0, roof: null, palette: 0 })
  const solids = indexBuildings([solid('hut', hutRing(hut)), solid('sled', hutSled(hut).ring)])
  const line = lift.line
  const [ax, az] = line[line.length - 2]
  const [bx, bz] = line[line.length - 1]
  const spot = chooseExit(bx, bz, Math.atan2(bx - ax, bz - az), {
    aerial: true,
    sample: grid.sampleTerrain,
    blocked: (x, z) => Boolean(solids.hit(x, z)),
    lineDistanceSq: (x, z) => nearestOnPolyline(x, z, line).distanceSq,
    leaving: runsLeaving(resort.runs, lift.top),
  })
  return { grid, resort, lift, footprint, hut, spot }
}

describe('Quickdraw summit likeness', () => {
  it('stands the Billy Goat Hut on its footprint with the door toward the lift', () => {
    const { lift, footprint, hut } = summit()
    // On the footprint: centred inside it and sized to its walls (OSM way/171556503 is about 6.2 x 7.1 m).
    expect(pointInRing(hut.x, hut.z, footprint)).toBe(true)
    expect([hut.width, hut.depth].sort()).toEqual([expect.closeTo(6.2, 0), expect.closeTo(7.1, 0)])
    // three.js yaw: the door looks along (sin, cos). It used to look away from the lift.
    const toLift = Math.atan2(lift.top[0] - hut.x, lift.top[1] - hut.z)
    expect(Math.abs(deg(wrap(hut.heading - toLift)))).toBeLessThan(45)
    const distance = Math.hypot(lift.top[0] - hut.x, lift.top[1] - hut.z)
    expect(distance).toBeGreaterThan(35)
    expect(distance).toBeLessThan(60)
  })

  it('puts the deck on the door side and the sled beside the hut', () => {
    const { hut } = summit()
    const ring = hutRing(hut)
    const door: Point2 = [hut.x + Math.sin(hut.heading) * (hut.depth / 2 + HUT_DECK / 2), hut.z + Math.cos(hut.heading) * (hut.depth / 2 + HUT_DECK / 2)]
    const back: Point2 = [hut.x - Math.sin(hut.heading) * (hut.depth / 2 + 1), hut.z - Math.cos(hut.heading) * (hut.depth / 2 + 1)]
    expect(pointInRing(door[0], door[1], ring)).toBe(true)
    expect(pointInRing(back[0], back[1], ring)).toBe(false)
    const sled = hutSled(hut)
    expect(pointInRing(sled.x, sled.z, ring)).toBe(false)
    expect(Math.hypot(sled.x - hut.x, sled.z - hut.z)).toBeLessThan(8)
  })

  it('leaves the chair unload where it was: hut, deck and sled are well clear of it', () => {
    const { hut, spot } = summit()
    for (const [x, z] of [...hutRing(hut), ...hutSled(hut).ring]) expect(Math.hypot(x - spot.x, z - spot.z)).toBeGreaterThan(24)
  })

  it('sets the rider down facing the middle of the runs, so the bowls are not behind them', () => {
    // Stu (2026-12-01): the unload swung you right to face north, so Crusher and Toilet Bowl meant turning round.
    const { resort, spot } = summit()
    for (const name of ['Crusher', 'Toilet Bowl', 'Ridge Run', 'West Bank']) {
      const run = resort.runs.find((r) => r.name === name && r.parts[0])!
      const [x, z] = run.parts[0][0]
      expect(Math.abs(deg(wrap(Math.atan2(x - spot.x, z - spot.z) - spot.face)))).toBeLessThan(90)
    }
  })

  it('lists every named summit exit on one board ahead of the unload', () => {
    const { resort, lift, spot } = summit()
    const names = summitExits(resort.runs, lift.top).map((r) => r.name)
    for (const name of ['West Bank', 'Ridge Run', "Grandfather's Trail", "Grandmother's Trail", 'Golden Eagle', 'The Great Wall', 'Grouse Gulch', 'Juniper']) expect(names).toContain(name)
    expect(names.some((n) => isUnnamedRun(n))).toBe(false)
    const board = placeSummitBoard(resort.runs, lift.top, spot, (x, z) => nearestOnPolyline(x, z, lift.line).distanceSq < 100 || Math.hypot(x - lift.top[0], z - lift.top[1]) < 18)!
    expect(board).not.toBeNull()
    expect(board.exits.map((e) => e.name).sort()).toEqual([...names].sort())
    // In the first view: a few metres ahead, not off to the side, facing the rider.
    const away = Math.hypot(board.x - spot.x, board.z - spot.z)
    expect(away).toBeGreaterThan(15)
    expect(away).toBeLessThan(21)
    expect(Math.abs(deg(wrap(Math.atan2(board.x - spot.x, board.z - spot.z) - spot.face)))).toBeLessThan(50)
    expect(Math.abs(deg(wrap(board.yaw - Math.atan2(spot.x - board.x, spot.z - board.z))))).toBeLessThan(1)
    expect(Math.sqrt(nearestOnPolyline(board.x, board.z, lift.line).distanceSq)).toBeGreaterThan(10)
    // Off the run lines, so nobody skis into it.
    for (const run of resort.runs) {
      if (run.kind !== 'line') continue
      for (const part of run.parts) expect(Math.sqrt(nearestOnPolyline(board.x, board.z, part).distanceSq)).toBeGreaterThan(4.9)
    }
    // Arrows sorted left to right, each exit pointing the way its run actually goes.
    const turns = board.exits.map((e) => e.turn)
    expect([...turns].sort((a, b) => a - b)).toEqual(turns)
  })

  it('gives no trail-head board to runs without a real name', () => {
    const { resort } = summit()
    expect(isUnnamedRun('Unnamed run')).toBe(true)
    expect(isUnnamedRun('Unnamed cut L11')).toBe(true)
    expect(isUnnamedRun("Grandfather's Trail")).toBe(false)
    for (const name of trailSignSpots(resort.runs).keys()) expect(isUnnamedRun(name)).toBe(false)
  })
})

