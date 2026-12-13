import { describe, expect, it, vi } from 'vitest'
import { InstancedBufferGeometry, PerspectiveCamera, Scene, Vector3 } from 'three'
import { createSnowEffects } from '../src/player/effects'
import { createLighting } from '../src/render/lighting'
import { createSkiState, SURFACES, type SkiState } from '../src/sim'
import { SnowPuff } from '../src/fx/particles/SnowPuff'
import { SnowSpray } from '../src/fx/particles/SnowSpray'
import { SpeedStreaks } from '../src/fx/particles/SpeedStreaks'

const at = new Vector3(0, 0, 0)
const moving = new Vector3(0, 0, 12)

describe('snow spray', () => {
  it('draws one instance per live flake and never more than the pool', () => {
    const spray = new SnowSpray({ maxParticles: 64 })
    for (let i = 0; i < 60; i += 1) {
      spray.update(1 / 60, [{ position: at, velocity: moving, skid: 1, carving: 0, grounded: true, powder: 1, impact: 1 }])
    }
    expect(spray.alive).toBeGreaterThan(0)
    expect(spray.alive).toBeLessThanOrEqual(64)
    expect((spray.object.geometry as InstancedBufferGeometry).instanceCount).toBe(spray.alive)
    spray.clear()
    expect((spray.object.geometry as InstancedBufferGeometry).instanceCount).toBe(0)
  })

  it('throws more spray on a hard edge than a shallow one', () => {
    const count = (carving: number) => {
      const spray = new SnowSpray({ maxParticles: 2048 })
      for (let i = 0; i < 30; i += 1) {
        spray.update(1 / 60, [{ position: at, velocity: moving, skid: 0, carving, lateral: new Vector3(1, 0, 0), grounded: true }])
      }
      return spray.alive
    }
    expect(count(1)).toBeGreaterThan(count(0.1) * 2)
  })
})

describe('rider snow effects', () => {
  const movingSkier = { ...createSkiState(), speed: 16, vz: 16 }
  const ground = { height: 0, normal: { x: 0, y: 1, z: 0 } }

  function rider() {
    const camera = new PerspectiveCamera()
    vi.stubGlobal('window', {})
    try {
      const effects = createSnowEffects(new Scene(), createLighting(), 1, {
        sprayParticles: 512, snowflakes: 16, trackResolution: 16, powderClouds: 24, speedStreaks: 0,
      })
      return { effects, update: (state: SkiState) => effects.update(1 / 60, state, ground, camera, null, false) }
    } finally {
      vi.unstubAllGlobals()
    }
  }

  it('loads a firmer groomer edge and leaves powder clouds concentrated in turns', () => {
    const groomed = (carveLoad: number) => ({ ...movingSkier, mode: 'carving' as const, edgeAngle: 0.73, carveLoad })
    const powder = { ...groomed(2.4), surface: SURFACES.powder, sink: 0.14 }
    const run = (state: SkiState) => {
      const { effects, update } = rider()
      for (let frame = 0; frame < 36; frame++) update(state)
      return effects.stats
    }
    expect(run(groomed(2.4)).spray).toBeGreaterThan(run(groomed(1)).spray * 2)
    expect(run({ ...powder, edgeAngle: 0, mode: 'straight' }).clouds).toBe(0)
    expect(run(powder).clouds).toBeGreaterThan(0)
  })

  it('kicks up firm flakes or a softer bloom once when touching down on snow', () => {
    const touchdown = (surface: SkiState['surface']) => {
      const { effects, update } = rider()
      update({ ...movingSkier, surface, grounded: false, vy: -4 })
      expect(effects.stats).toMatchObject({ spray: 0, clouds: 0 })
      update({ ...movingSkier, surface })
      const first = effects.stats
      update({ ...movingSkier, surface })
      expect(effects.stats.clouds).toBe(first.clouds)
      return first
    }
    const firm = touchdown(SURFACES.groomed)
    const soft = touchdown(SURFACES.powder)
    expect(firm.spray).toBeGreaterThan(soft.spray)
    expect(firm.clouds).toBe(0)
    expect(soft.clouds).toBeGreaterThan(0)
  })

  it('keeps snow off a rail catch and uses only the crash burst when a landing fails', () => {
    const airborne = { ...movingSkier, grounded: false, vy: -8 }
    const rail = rider()
    rail.update(airborne)
    rail.update({ ...movingSkier, rail: {} as SkiState['rail'] })
    expect(rail.effects.stats).toMatchObject({ spray: 0, clouds: 0 })

    const crash = { ...movingSkier, crashed: 1, crashSpeed: 16 }
    const groundCrash = rider()
    const airCrash = rider()
    groundCrash.update(crash)
    airCrash.update(airborne)
    airCrash.update(crash)
    expect(groundCrash.effects.stats.clouds).toBeGreaterThan(0)
    expect(airCrash.effects.stats).toEqual(groundCrash.effects.stats)
  })
})

describe('powder clouds', () => {
  it('blooms a burst, recycles the oldest cloud when full, and fades out', () => {
    const puffs = new SnowPuff({ maxPuffs: 8 })
    puffs.burst(at, moving, { count: 6, size: 0.5, spread: 2, rise: 1, life: 1 })
    puffs.update(1 / 60)
    expect(puffs.alive).toBe(6)
    puffs.burst(at, moving, { count: 6, size: 0.5, spread: 2, rise: 1, life: 1 })
    puffs.update(1 / 60)
    expect(puffs.alive).toBe(8)
    expect((puffs.object.geometry as InstancedBufferGeometry).instanceCount).toBe(8)
    for (let i = 0; i < 120; i += 1) puffs.update(1 / 60)
    expect(puffs.alive).toBe(0)
    expect(puffs.object.visible).toBe(false)
  })

  it('leaves a plume at the trail rate', () => {
    const puffs = new SnowPuff({ maxPuffs: 64 })
    for (let i = 0; i < 30; i += 1) {
      puffs.trail(1 / 60, at, moving, 10, 0.4, 0.3)
      puffs.update(1 / 60)
    }
    // Half a second at 10 per second.
    expect(puffs.alive).toBeGreaterThanOrEqual(4)
    expect(puffs.alive).toBeLessThanOrEqual(6)
  })

  it('does nothing while disabled', () => {
    const puffs = new SnowPuff({ maxPuffs: 16 })
    puffs.setEnabled(false)
    puffs.burst(at, moving, { count: 6, size: 0.5, spread: 2, rise: 1, life: 1 })
    puffs.update(1 / 60)
    expect(puffs.alive).toBe(0)
  })
})

describe('speed streaks', () => {
  it('ease in at speed and back out when slow', () => {
    const streaks = new SpeedStreaks({ count: 32 })
    streaks.update(1 / 60, at, moving, 1)
    expect(streaks.level).toBeLessThan(0.1)
    for (let i = 0; i < 120; i += 1) streaks.update(1 / 60, at, moving, 1)
    expect(streaks.level).toBeGreaterThan(0.95)
    expect(streaks.object.visible).toBe(true)
    for (let i = 0; i < 120; i += 1) streaks.update(1 / 60, at, moving, 0)
    expect(streaks.object.visible).toBe(false)
  })
})
