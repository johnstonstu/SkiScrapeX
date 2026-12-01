import { describe, expect, it } from 'vitest'
import { shiftRunLine } from '../src/world/corrections'
import type { Run } from '../src/world/resort'

describe('shiftRunLine', () => {
  it('moves a stretch to the skier’s right and keeps the ends joined', () => {
    // Heading east (x grows), so the skier's right is south (+z).
    const run = { parts: [[[0, 0], [400, 0]]] } as unknown as Run
    shiftRunLine(run, [{ from: 150, to: 250, by: 10, ease: 50 }])
    const line = run.parts[0]
    expect(line[0]).toEqual([0, 0])
    expect(line[line.length - 1]).toEqual([400, 0])
    const at = (x: number) => line.find((p) => Math.abs(p[0] - x) < 0.01)!
    expect(at(200)[1]).toBeCloseTo(10)
    expect(at(125)[1]).toBeCloseTo(5)
    expect(at(50)[1]).toBeCloseTo(0)
  })
})
