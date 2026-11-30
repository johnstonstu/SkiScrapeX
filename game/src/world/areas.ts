/**
 * The mountain in six areas, the way the trail map reads: which lift or face a
 * run belongs to. The Challenges menu groups its lists by these. A run is
 * placed by the midpoint of its main line (+X east, +Z south, metres).
 */
import { pointAlong, polylineLength, type Point2 } from './resort'

export interface Area {
  id: string
  name: string
  blurb: string
}

/** In the order a new rider would work through them, easiest first. */
export const AREAS: readonly Area[] = [
  { id: 'village', name: 'Village and T-Bar', blurb: 'Greens and blues above the village. The place to start.' },
  { id: 'stocks', name: "Stock's", blurb: "Long blue cruisers off Stock's Chair." },
  { id: 'front', name: 'Quickdraw Front', blurb: 'Blues and blacks under the Quickdraw, summit to village.' },
  { id: 'bowls', name: 'The Bowls', blurb: 'Open black bowls just off the summit.' },
  { id: 'wildside', name: 'Wildside', blurb: 'Short, steep pitches on the far side, and the long way home.' },
  { id: 'north', name: 'North Side', blurb: 'The Chute, K and Gunbarrel: the steepest lines on the mountain.' },
]

/** Stoke for skiing every run in an area, paid once. */
export const AREA_BONUS = 300

/** Lift lines, bottom to top, that split the front side from Stock's. */
const QUICKDRAW: [Point2, Point2] = [[2914, 905], [1554, 1551]]
const STOCKS: [Point2, Point2] = [[3202, 1134], [2054, 1814]]
/** How far south a lift line is at this x (the lines run east-west across the hill). */
const lineZ = ([[x0, z0], [x1, z1]]: [Point2, Point2], x: number) => z0 + ((x - x0) / (x1 - x0)) * (z1 - z0)

/** Runs whose midpoint lands across a boundary from where the trail map has them. */
const PLACED: Record<string, string> = {
  // Starts on the summit ridge beside the north-side blacks, but it is the blue down the front to the T-Bar.
  Juniper: 'front',
}

/** The area a point on the hill belongs to. */
export function areaAt(x: number, z: number): string {
  if (z >= 2080) return 'wildside'
  if (x < 1605 && z < 1420) return 'north'
  if (z < 1000) return 'village'
  if (x < 2080 && z >= 1500) return 'bowls'
  // Between the two chairs: Stock's takes the larger share, since its runs fan out toward the Quickdraw.
  const quickdraw = lineZ(QUICKDRAW, x)
  return z - quickdraw > 0.4 * (lineZ(STOCKS, x) - quickdraw) ? 'stocks' : 'front'
}

/** The area of a run or park, from the midpoint of its line. */
export function areaOfLine(line: Point2[], name = ''): string {
  if (PLACED[name]) return PLACED[name]
  const [x, z] = pointAlong(line, polylineLength(line) / 2)
  return areaAt(x, z)
}
