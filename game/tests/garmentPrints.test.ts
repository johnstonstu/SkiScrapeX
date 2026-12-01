import { describe, expect, it } from 'vitest'
import { applyPrint, createPrintUniforms, GARMENT_PRINTS, NO_PRINT } from '../src/render/rider/garmentPrints'
import { RIDERS, riderOf, wearRider } from '../src/app/riders'
import { DEFAULT_OUTFIT, type Outfit } from '../src/ui/riderPanel'

describe('jacket prints', () => {
  it('plain turns the print off and drops back to the shared stand-in', async () => {
    const slot = createPrintUniforms()
    slot.uPrintOn.value = 1
    await applyPrint(slot, 'none', '#ff0000')
    expect(slot.uPrintOn.value).toBe(0)
    expect(slot.uPrint.value).toBe(NO_PRINT)
  })

  it('a print sets its scale and ink before the tile arrives', () => {
    const slot = createPrintUniforms()
    void applyPrint(slot, 'camo', '#336699')
    expect(slot.uPrintScale.value).toBeGreaterThan(1)
    expect(slot.uPrintInk.value.getHexString()).toBe('336699')
    expect(slot.uPrintOn.value).toBe(0) // still plain until the tile loads
  })

  it('every print has a label-able id', () => {
    expect(GARMENT_PRINTS[0]).toBe('none')
    expect(new Set(GARMENT_PRINTS).size).toBe(GARMENT_PRINTS.length)
  })

  it('a starter rider with a print added is the player\'s own, and wearing a rider clears it', () => {
    const outfit: Outfit = { ...DEFAULT_OUTFIT }
    wearRider(outfit, RIDERS[0].look)
    expect(riderOf(outfit)?.id).toBe(RIDERS[0].id)
    outfit.print = 'buffalo'
    expect(riderOf(outfit)).toBeNull()
    wearRider(outfit, RIDERS[0].look)
    expect(outfit.print).toBe('none')
    expect(riderOf(outfit)?.id).toBe(RIDERS[0].id)
  })
})
