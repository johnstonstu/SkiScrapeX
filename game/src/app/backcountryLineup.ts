import type { LayoutSlot } from '../world/park'

/**
 * The long park's lineup, top to bottom: each row is main line, left lane (jibs), right lane (bigger).
 * It builds from rollers to pro jumps with a breather every few rows.
 */
export const LONG_PARK: LayoutSlot[] = [
  ['rollerS', 'box', 'rollerS'],
  ['kickerS', 'box', 'kickerM'],
  ['kickerS', 'rail', 'kickerM'],
  ['rollerL', 'downRail', 'rollerL'],
  ['kickerM', 'box', 'kickerL'],
  ['kickerM', 'flatDownRail', 'kickerL'],
  ['stepDown', 'rail', 'kickerL'],
  ['rollerS', 'box', 'rollerL'],
  ['kickerM', 'downRail', 'kickerL'],
  ['kickerL', 'rail', 'kickerXL'],
  ['kickerL', 'flatDownRail', 'kickerXL'],
  ['rollerL', 'box', 'rollerL'],
  ['kickerL', 'downRail', 'kickerXL'],
  ['stepOver', 'rail', 'kickerXL'],
  ['kickerL', 'box', 'kickerPro'],
  ['rollerS', 'flatDownRail', 'rollerL'],
  ['kickerXL', 'downRail', 'kickerPro'],
  ['kickerL', 'rail', 'kickerXL'],
  ['kickerXL', 'box', 'kickerPro'],
  ['rollerL', 'downRail', 'rollerL'],
  ['kickerM', 'rail', 'kickerL'],
  ['kickerL', 'flatDownRail', 'kickerXL'],
  ['kickerXL', 'box', 'kickerPro'],
  ['stepDown', 'rail', 'kickerL'],
  ['kickerL', 'downRail', 'kickerXL'],
  ['kickerXL', 'rail', 'kickerPro'],
]
