import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { directionBoard, isUnnamedRun, liftExits, SUMMIT_BOARD } from '../src/world/summitBoard'
import { BOARD_HALF_WIDTH } from '../src/render/scenery/summitBoardView'
import { nearestOnPolyline, pointInRing, type Run } from '../src/world/resort'
import { hutSolids, placeHut } from '../src/world/village'
import { buildBuildings } from '../src/world/buildings'
import { SUMMIT_HUT_FOOTPRINT } from '../src/world/corrections'
import { chooseExit } from '../src/app/liftExit'
import { trailSignSpots } from '../src/render/scenery/signView'
import { loadApexWorld } from './apexWorld'

const hasData = existsSync('public/data/terrain.json')
const run = (name: string, points: [number, number][], difficulty = 'easy'): Run => ({ name, kind: 'line', difficulty, parts: [points] }) as unknown as Run

describe('direction board', () => {
  // Chairs arrive travelling north (-z); the reader faces north at the board.
  const lift = { name: 'Test', top: [0, 0] as [number, number], bottom: [0, 500] as [number, number] }
  const runs = [
    run('Left', [[-2, 0], [-200, 0]]),
    run('Right', [[2, 0], [200, 0]], 'advanced'),
    run('Back', [[0, 4], [40, 200]], 'intermediate'),
    run('Unnamed cut L99', [[0, -2], [0, -200]]),
    run('Far', [[300, 300], [400, 400]]),
  ]

  it('lists the named runs that leave the top, left to right, with arrows measured from the runs', () => {
    const board = directionBoard(lift, runs)!
    expect(board.entries.map((e) => e.name).sort()).toEqual(['Back', 'Left', 'Right'])
    expect(board.entries.map((e) => e.turn)).toEqual(board.entries.map((e) => e.turn).sort((a, b) => a - b))
    const turn = (name: string) => board.entries.find((e) => e.name === name)!.turn
    expect(turn('Left')).toBeLessThan(-45)
    expect(turn('Right')).toBeGreaterThan(45)
    expect(Math.abs(turn('Back'))).toBeGreaterThan(120)
    expect(board.entries.find((e) => e.name === 'Right')!.difficulty).toBe('advanced')
  })

  it('stands past the unload, facing the chairs, off the runs and the lift line', () => {
    const board = directionBoard(lift, runs)!
    const distance = Math.hypot(board.x, board.z)
    expect(distance).toBeGreaterThanOrEqual(SUMMIT_BOARD.rings[0] - 0.01)
    expect(distance).toBeLessThanOrEqual(SUMMIT_BOARD.rings[SUMMIT_BOARD.rings.length - 1] + 0.01)
    expect(board.z).toBeLessThan(0)
    // The face looks back at the lift top.
    expect(Math.sin(board.yaw) * -board.x + Math.cos(board.yaw) * -board.z).toBeGreaterThan(0.9 * distance)
    for (const r of runs) expect(Math.sqrt(nearestOnPolyline(board.x, board.z, r.parts[0]).distanceSq)).toBeGreaterThan(5)
  })

  it('leaves a quiet lift top alone and never names an unnamed cut', () => {
    expect(directionBoard(lift, runs.slice(0, 2))).toBeNull()
    expect(isUnnamedRun('Unnamed cut L13')).toBe(true)
    expect(isUnnamedRun('Unnamed run')).toBe(true)
    expect(isUnnamedRun('Ridge Run')).toBe(false)
    expect(trailSignSpots(runs).has('Unnamed cut L99')).toBe(false)
  })
})

describe.skipIf(!hasData)('Quickdraw summit board', () => {
  it('names every way off the summit and points each arrow down its run', () => {
    const { resort, grid } = loadApexWorld()
    const quickdraw = resort.lifts.find((l) => /quickdraw/i.test(l.name))!
    const board = directionBoard(quickdraw, resort.runs, (x, z) => Number.isFinite(grid.heightAt(x, z)))!
    const names = board.entries.map((e) => e.name)
    for (const name of ["Grandfather's Trail", "Grandmother's Trail", 'Ridge Run', 'West Bank', 'Grouse Gulch', 'Golden Eagle', 'The Great Wall']) expect(names).toContain(name)
    expect(names.some(isUnnamedRun)).toBe(false)
    // Beyond the unload's resting spot (14 m) and the room it looks for (16 m): the board never crowds it.
    expect(Math.hypot(board.x - quickdraw.top[0], board.z - quickdraw.top[1])).toBeGreaterThan(32)
    // The board is on the flat of the plateau, clear of the packed runs and the lift.
    const ground = grid.sampleTerrain(board.x, board.z)!
    expect((Math.acos(ground.normal.y) * 180) / Math.PI).toBeLessThan(8)
    for (const exit of liftExits(quickdraw, resort.runs)) {
      expect(Math.sqrt(nearestOnPolyline(board.x, board.z, exit.parts[0]).distanceSq)).toBeGreaterThan(6)
      // Ski the arrow's bearing from the unload: 60 m on you are inside that run's corridor.
      const entry = board.entries.find((e) => e.name === exit.name)!
      const b = (entry.bearing * Math.PI) / 180
      const x = quickdraw.top[0] + Math.sin(b) * 55, z = quickdraw.top[1] - Math.cos(b) * 55
      expect(Math.sqrt(nearestOnPolyline(x, z, exit.parts[0]).distanceSq), exit.name).toBeLessThan(14)
    }
    // Grandfather's leaves to the reader's right (north), Grandmother's to the left (south).
    const turn = (name: string) => board.entries.find((e) => e.name === name)!.turn
    expect(turn("Grandfather's Trail")).toBeGreaterThan(0)
    expect(turn("Grandmother's Trail")).toBeLessThan(0)
  })

  it('the board, the hut, its deck and the snowmobile leave the unload exactly as it was', () => {
    const { resort, grid } = loadApexWorld()
    const quickdraw = resort.lifts.find((l) => /quickdraw/i.test(l.name))!
    const board = directionBoard(quickdraw, resort.runs, (x, z) => Number.isFinite(grid.heightAt(x, z)))!
    const footprint = buildBuildings(resort.buildings, grid.heightAt).find((b) => b.id === SUMMIT_HUT_FOOTPRINT)!.ring
    const hut = placeHut(resort.lifts, resort.runs, grid, footprint)!
    const [tx, tz] = quickdraw.top, [bx, bz] = quickdraw.bottom
    // The board as a thin wall, as the stage makes it solid.
    const ax = Math.cos(board.yaw) * (BOARD_HALF_WIDTH + 0.2), az = -Math.sin(board.yaw) * (BOARD_HALF_WIDTH + 0.2)
    const nx = Math.sin(board.yaw) * 0.25, nz = Math.cos(board.yaw) * 0.25
    const wall: [number, number][] = [[board.x - ax - nx, board.z - az - nz], [board.x + ax - nx, board.z + az - nz], [board.x + ax + nx, board.z + az + nz], [board.x - ax + nx, board.z - az + nz]]
    const solids = [wall, ...hutSolids(hut)]
    const exit = (blocked: (x: number, z: number) => boolean) =>
      chooseExit(tx, tz, Math.atan2(tx - bx, tz - bz), { aerial: true, sample: grid.sampleTerrain, blocked, lineDistanceSq: (x, z) => nearestOnPolyline(x, z, [quickdraw.bottom, quickdraw.top]).distanceSq })
    const open = exit(() => false)
    const built = exit((x, z) => solids.some((ring) => pointInRing(x, z, ring)))
    expect(built).toEqual(open)
    // And nothing new stands within the room the unload looks for around its resting spot.
    for (const ring of solids) for (const [x, z] of ring) expect(Math.hypot(x - open.x, z - open.z)).toBeGreaterThan(16)
  })
})
