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
  it('broadens a burst and shortens its streaks as it slows without emitting more flakes', () => {
    const spray = new SnowSpray({ maxParticles: 32 })
    spray.update(0.05, [{ position: at, velocity: moving, skid: 0, carving: 1, grounded: true }])
    const sprites = spray.object.geometry.getAttribute('aSprite')
    const count = spray.alive
    expect(count).toBeGreaterThan(0)
    const width = sprites.getX(0)
    const stretch = sprites.getY(0)
    spray.update(0.05, [])
    expect(spray.alive).toBe(count)
    expect(sprites.getX(0)).toBeGreaterThan(width)
    expect(sprites.getY(0)).toBeLessThan(stretch)
    spray.dispose()
  })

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

  it('keeps fractional emission with each ski during a light glide', () => {
    const spray = new SnowSpray({ maxParticles: 32 })
    const input = (x: number) => ({ position: new Vector3(x, 0, 0), velocity: moving, skid: 0, carving: 0 })
    for (let i = 0; i < 10; i++) spray.update(0.05, [input(-1), input(1)])
    const offsets = spray.object.geometry.getAttribute('aOffset')
    const x = Array.from({ length: spray.alive }, (_, i) => offsets.getX(i))
    expect(x.filter((value) => value < 0)).toHaveLength(2)
    expect(x.filter((value) => value > 0)).toHaveLength(2)
  })
})

describe('rider snow effects', () => {
  const movingSkier = { ...createSkiState(), speed: 16, vz: 16 }
  const ground = { height: 0, normal: { x: 0, y: 1, z: 0 } }

  function rider() {
    const camera = new PerspectiveCamera()
    const scene = new Scene()
    vi.stubGlobal('window', {})
    try {
      const effects = createSnowEffects(scene, createLighting(), 1, {
        sprayParticles: 512, snowflakes: 16, trackResolution: 16, powderClouds: 24, speedStreaks: 0,
      })
      const spray = scene.getObjectByName('snow-spray') as SnowSpray['object']
      return { effects, spray, update: (state: SkiState) => effects.update(1 / 60, state, ground, camera, null, false) }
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

  it('throws a flat sideways scrub from the ski leading the slip, in either direction', () => {
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.5)
    try {
      for (const way of [-1, 1]) {
        const { effects, spray, update } = rider()
        for (let frame = 0; frame < 4; frame++) update({ ...movingSkier, vx: 8 * way, mode: 'skidding', skid: 1 })
        const positions = spray.geometry.getAttribute('aOffset')
        const velocities = spray.geometry.getAttribute('aVelocity')
        expect(effects.stats.spray).toBeGreaterThan(8)
        const flakes = Array.from({ length: effects.stats.spray }, (_, i) => ({
          side: positions.getX(i) * way,
          out: velocities.getX(i) * way,
        }))
        expect(flakes.filter((flake) => flake.side > 0).length).toBeGreaterThan(flakes.filter((flake) => flake.side < 0).length)
        expect(Math.min(...flakes.map((flake) => flake.out))).toBeGreaterThan(1)
      }
    } finally {
      random.mockRestore()
    }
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

  it('emits a graded impact if takeoff and touchdown fall between render samples', () => {
    const trick: NonNullable<SkiState['trick']> = {
      seq: 1, kind: 'air', name: 'Straight Air', points: 100, grade: 'clean', efh: 1.5, airTime: 1,
      spinDeg: 0, flips: 0, grab: null, grabTime: 0, switchLanding: false, railMetres: 0,
    }
    const touchdown = (efh: number) => {
      const { effects, update } = rider()
      update(movingSkier)
      update({ ...movingSkier, trick: { ...trick, efh } })
      const count = effects.stats.spray
      update({ ...movingSkier, trick: { ...trick, efh } })
      expect(effects.stats.spray).toBe(count)
      return count
    }
    expect(touchdown(1.5)).toBeGreaterThan(touchdown(0.1) * 2)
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

  it('moves hanging snow downwind', () => {
    const drift = (wind: number) => {
      const puffs = new SnowPuff({ maxPuffs: 4 })
      puffs.setWind(wind, 0)
      puffs.burst(at, at, { count: 1, size: 0.1, spread: 0, rise: 0, life: 2 })
      for (let i = 0; i < 20; i++) puffs.update(0.05)
      return puffs.object.geometry.getAttribute('aCentre').getX(0)
    }
    expect(drift(3)).toBeGreaterThan(drift(0) + 0.4)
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
