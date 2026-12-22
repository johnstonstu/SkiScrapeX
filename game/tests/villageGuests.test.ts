import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildBuildings } from '../src/world/buildings'
import { placeEntrance } from '../src/world/buildingStyle'
import { pointInRing } from '../src/world/resort'
import { buildVillage } from '../src/world/village'
import { guestLanes } from '../src/world/villageGuests'
import { LIFT_CLEAR, placeVillageProps, propRing } from '../src/world/villageProps'
import { conversation, createGuestView, walkPose } from '../src/render/scenery/guestView'
import { loadApexWorld } from './apexWorld'

it.each([true, false])('keeps queue skis planted throughout a conversation (lite %s)', lite => {
  const lane = { name: 'Quickdraw', x: 4, z: 12, yaw: 0.3, length: 11, queue: true }
  const { mesh, update, dispose } = createGuestView([lane], () => 0, lite)
  try {
    const skis = () => {
      const poses = []
      const m = mesh.instanceMatrix.array
      for (let i = 0; i < mesh.count * 16; i += 16) {
        if (Math.hypot(m[i + 8], m[i + 9], m[i + 10]) > 1.2 && m[i + 13] < 0.1) poses.push(...m.slice(i, i + 16))
      }
      return poses
    }
    update(lane, 0)
    const ready = skis()
    expect(ready).toHaveLength((lite ? 16 : 20) * 16)
    expect(mesh.geometry.index!.count / 3).toBe(lite ? 30 : 48)
    for (const time of [1, 2.16, 3.5, 5, 11]) {
      update(lane, time)
      expect(skis()).toEqual(ready)
      expect(mesh.count).toBeLessThanOrEqual(mesh.instanceMatrix.count)
    }
  } finally { dispose() }
})

it('queue partners turn inward, answer, pause and alternate the first gesture', () => {
  expect(conversation(1.2, 0, false)).toMatchObject({ look: 1, gesture: 1 })
  expect(conversation(1.2, 0, true)).toMatchObject({ look: -1, gesture: 0 })
  expect(conversation(2.16, 0, true).nod).toBeCloseTo(1)
  expect(conversation(3.2, 0, true).gesture).toBe(1)
  expect(conversation(6, 0, false).look).toBe(0)
  expect(conversation(10.2, 0, true).gesture).toBe(1)
  expect(conversation(10.2, 0, false).gesture).toBe(0)
})

it('stops, turns in place and walks back without sliding past the path ends', () => {
  const arrival = 12 / 1.04
  const at = (t: number) => walkPose(12, arrival + t, 0)
  expect(at(-1).along).toBeCloseTo(10.96)
  expect(at(0.2)).toMatchObject({ along: 12, yaw: 0 })
  expect(at(0.2).stride).toBeCloseTo(0)
  expect(at(1).yaw).toBeGreaterThan(0)
  expect(at(1.6)).toMatchObject({ along: 12, yaw: Math.PI })
  expect(at(2.8).along).toBeCloseTo(10.96)
})

describe.skipIf(!existsSync('public/data/heights.f32') || !existsSync('public/data/features.json'))('Apex guests', () => {
  it('keeps walking routes free of scenery and lines clear of the lower terminals', () => {
    const { grid, canopy, resort } = loadApexWorld()
    const buildings = buildBuildings(resort.buildings, grid.heightAt, { grid, canopy })
    for (const b of buildings) b.door = placeEntrance(b, resort.roads)
    const village = buildVillage(grid, canopy, resort.roads, resort.runs, buildings, resort.lifts)
    const props = placeVillageProps(buildings, resort.roads, village.decks, {
      heightAt: grid.heightAt,
      avoid: resort.lifts.map(l => ({ line: l.line, clear: LIFT_CLEAR })),
    })
    const lanes = guestLanes(village, buildings, props, resort.lifts, grid.heightAt)
    const obstacles = [...buildings.map(b => b.ring), ...village.decks.map(d => d.corners), ...props.map(propRing)]
    const queues = lanes.filter(l => l.queue)
    expect(queues.map(l => l.name).sort()).toEqual(['Quickdraw', "Stock's Chair", 'T-Bar'])
    expect(new Set(lanes.filter(l => !l.queue).map(l => l.name))).toEqual(
      new Set(['The Edge Bistro', 'Gunbarrel Saloon', 'Apex Mountain Inn']))
    for (const lane of lanes) {
      const lift = resort.lifts.find(l => l.name === lane.name)
      const points = Array.from({ length: 4 * lane.length + 1 }, (_, index) => {
        const i = index / 4
        const x = lane.x + Math.sin(lane.yaw) * i, z = lane.z + Math.cos(lane.yaw) * i
        return { x, z }
      })
      expect(points.find(({ x, z }) => obstacles.some(r => pointInRing(x, z, r)))).toBeUndefined()
      expect(points.find(({ x, z }) => village.cars.some(c => (c.x-x)**2 + (c.z-z)**2 < 9))).toBeUndefined()
      if (lift) expect(Math.min(...points.map(({ x, z }) =>
        Math.hypot(lift.bottom[0]-x, lift.bottom[1]-z)))).toBeGreaterThan(7.99)
    }
    const mobile = createGuestView(lanes, grid.heightAt, true)
    const desktop = createGuestView(lanes, grid.heightAt, false)
    try {
      mobile.update(queues[0], 1)
      desktop.update(queues[0], 1)
      expect(mobile.mesh.count).toBeGreaterThan(150)
      expect(mobile.mesh.count).toBeLessThan(desktop.mesh.count)
      const initial = mobile.mesh.instanceMatrix.array.slice()
      mobile.update(queues[0], 2)
      expect(mobile.mesh.instanceMatrix.array.some((n, i) => n !== initial[i])).toBe(true)
      for (const lane of lanes) {
        mobile.update(lane, 10)
        expect(mobile.mesh.count * mobile.mesh.geometry.index!.count / 3).toBeLessThan(12000)
        expect(mobile.mesh.instanceMatrix.array.every(Number.isFinite)).toBe(true)
      }
      mobile.update({ x: 1554, z: 1551 }, 3)
      expect(mobile.mesh.visible).toBe(false)
      expect(mobile.mesh.count).toBe(0)
    } finally {
      mobile.dispose()
      desktop.dispose()
    }
  }, 30000)
})
