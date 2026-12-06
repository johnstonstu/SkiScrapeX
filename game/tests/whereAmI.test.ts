import { describe, expect, it } from 'vitest'
import { spotLine, spotNote, spotOf } from '../src/ui/whereAmI'
import type { ParkSite } from '../src/world/park'

// A park running due south (+z) from (100, 0): skier's right is west (-x) when facing south.
const park = { id: 'p', name: 'Claim Jumper', line: [[100, 0], [100, 400]], layout: 'claimJumper' } as unknown as ParkSite

describe('where am I (pause menu)', () => {
  it('names the park, how far down its line and which side of the main line', () => {
    const spot = spotOf(80, 1900.4, 120, "Rookie's Trail", [park])
    expect(spot.park?.name).toBe('Claim Jumper')
    expect(spot.park?.down).toBeCloseTo(120)
    expect(spotLine(spot)).toBe("Claim Jumper park, 120 m down, 20 m skier's right · x 80, z 120 · 1900 m up")
    expect(spotNote(spot, '0.9.86')).toBe("SkiScrapeX v0.9.86 at x=80 z=120 (y=1900): Claim Jumper park, 120 m down its line, 20 m skier's right, on Rookie's Trail")
    expect(spotLine(spotOf(130, 0, 50, '', [park]))).toContain("30 m skier's left")
    expect(spotLine(spotOf(101, 0, 50, '', [park]))).toContain('on the main line')
  })

  it('falls back to the run name away from the parks', () => {
    const spot = spotOf(400, 1500, 120, 'Gunbarrel', [park])
    expect(spot.park).toBeNull()
    expect(spotLine(spot)).toBe('Gunbarrel · x 400, z 120 · 1500 m up')
    expect(spotNote(spotOf(400, 1500, 120, '', [park]), '1')).toContain('off piste')
  })
})
