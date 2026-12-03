import { describe, expect, it } from 'vitest'
import { AREAS, areaAt, areaOfLine } from '../src/world/areas'
import { mainLine } from '../src/world/challenges'
import { pickableRuns } from '../src/world/resort'
import { nextUp, type ChallengeRow } from '../src/ui/goalsPanels'
import { loadApexWorld } from './apexWorld'

describe('mountain areas', () => {
  const runs = pickableRuns(loadApexWorld().resort)
  const area = (name: string) => {
    const run = runs.find((r) => r.name === name)
    if (!run) throw new Error(`no run ${name}`)
    return areaOfLine(mainLine(run), run.name)
  }

  it('puts well-known runs where the trail map has them', () => {
    const expected: Record<string, string[]> = {
      village: ['Easy Rider', 'Okanagan Run', 'Old Mill', "Rookie's Trail", 'Wishbone', "Adrian's Alley"],
      stocks: ['Motherlode', 'Sluice Box', 'Maverick', 'Whipsaw', 'Lucky Strike', 'Stagecoach', 'Upper Gambit', 'Lower Gambit'],
      front: ['Juniper', 'Grouse Gulch', 'Tongue', 'The Pit', 'West Bank', 'Hanks', 'Wild Bill', 'Little Joe'],
      bowls: ['Sunbowl', 'The Great Wall', 'Golden Eagle', 'Toilet Bowl', 'Crusher', 'Essendale Ward 1'],
      wildside: ["Upper Hang 'em High", "Lower Hang 'em High", 'Showdown', 'ShootOut', 'Gun Slinger', 'Jackpot', 'Wildly Easy'],
      north: ['Chute', 'K', 'K2', 'Face', 'Poma', 'Magnum', 'Gromit', 'Gunbarrel', 'Twenty Two', 'Peashooter', 'Make My Day'],
    }
    for (const [id, names] of Object.entries(expected)) for (const name of names) expect(`${name}: ${area(name)}`).toBe(`${name}: ${id}`)
  })

  it('gives every area runs, and no area more than a third of the mountain', () => {
    const counts = new Map<string, number>()
    for (const run of runs) counts.set(area(run.name), (counts.get(area(run.name)) ?? 0) + 1)
    for (const { id } of AREAS) {
      expect(counts.get(id) ?? 0, id).toBeGreaterThanOrEqual(6)
      expect(counts.get(id) ?? 0, id).toBeLessThanOrEqual(runs.length / 3)
    }
    expect([...counts.keys()].every((id) => AREAS.some((a) => a.id === id))).toBe(true)
  })

  it('places the lift tops and bottoms sensibly', () => {
    expect(areaAt(2496, 546)).toBe('village') // Magic Carpet
    expect(areaAt(2800, 2200)).toBe('wildside')
    expect(areaAt(1340, 800)).toBe('north')
  })
})

describe('next up in an area', () => {
  const row = (id: string, extra: Partial<ChallengeRow> = {}): ChallengeRow => ({ id, name: id, symbol: 'easy', targets: undefined, score: false, start: () => {}, ...extra })
  const rows = [row('a'), row('b'), row('short', { minor: true }), row('closed', { targets: null })]

  it('suggests the first main row without a medal', () => {
    expect(nextUp(rows, {})?.id).toBe('a')
    expect(nextUp(rows, { a: 'bronze' })?.id).toBe('b')
  })
  it('then the first without gold, and nothing once all are gold', () => {
    expect(nextUp(rows, { a: 'gold', b: 'silver' })?.id).toBe('b')
    expect(nextUp(rows, { a: 'gold', b: 'gold' })).toBeNull()
  })
})
