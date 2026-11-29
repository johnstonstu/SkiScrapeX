export type Point2 = [number, number]

interface HeightGrid {
  columns: number
  rows: number
  step: number
  heights: Float32Array
}

/** Chaikin corner cutting, keeping the two ends. */
export function smoothLine(line: Point2[], passes: number): Point2[] {
  let out = line
  for (let pass = 0; pass < passes; pass++) {
    const next: Point2[] = [out[0]]
    for (let i = 0; i < out.length - 1; i++) {
      const [ax, az] = out[i]
      const [bx, bz] = out[i + 1]
      next.push([ax * 0.75 + bx * 0.25, az * 0.75 + bz * 0.25], [ax * 0.25 + bx * 0.75, az * 0.25 + bz * 0.75])
    }
    next.push(out[out.length - 1])
    out = next
  }
  return out
}

/** Points every `spacing` metres along a line (the last point lands on the end). */
export function resample(line: Point2[], spacing: number): Point2[] {
  let total = 0
  for (let i = 1; i < line.length; i++) total += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1])
  const count = Math.max(1, Math.round(total / spacing))
  const out: Point2[] = []
  let segment = 1
  let before = 0
  for (let k = 0; k <= count; k++) {
    const target = (total * k) / count
    let length = Math.hypot(line[segment][0] - line[segment - 1][0], line[segment][1] - line[segment - 1][1])
    while (segment < line.length - 1 && before + length < target) {
      before += length
      segment++
      length = Math.hypot(line[segment][0] - line[segment - 1][0], line[segment][1] - line[segment - 1][1])
    }
    const t = length > 0 ? Math.min(1, Math.max(0, (target - before) / length)) : 0
    out.push([line[segment - 1][0] + (line[segment][0] - line[segment - 1][0]) * t, line[segment - 1][1] + (line[segment][1] - line[segment - 1][1]) * t])
  }
  return out
}

/**
 * Bring the ground to a line's own height: flat across `halfWidth` either side, then
 * banks falling away at `fillSlope` where the line is above the land and rising at
 * `cutSlope` where it is below. Edits `grid.heights` in place.
 */
export function gradeLine(
  grid: HeightGrid,
  line: Point2[],
  target: number[],
  options: { halfWidth: number; cutSlope: number; fillSlope: number },
): void {
  const { columns, rows, step, heights } = grid
  const { halfWidth, cutSlope, fillSlope } = options
  // How far a bank can reach: the biggest gap between line and land, over the gentler bank.
  let gap = 0
  for (let i = 0; i < line.length; i++) {
    const c = Math.min(columns - 1, Math.max(0, Math.round(line[i][0] / step)))
    const r = Math.min(rows - 1, Math.max(0, Math.round(line[i][1] / step)))
    gap = Math.max(gap, Math.abs(target[i] - heights[r * columns + c]))
  }
  // (The land may also rise or fall away to the side, so allow well beyond that.)
  const reach = Math.min(450, halfWidth + 40 + (gap * 2.5 + 25) / Math.min(cutSlope, fillSlope))
  const best = new Map<number, { d2: number; h: number }>()
  for (let i = 0; i < line.length - 1; i++) {
    const [ax, az] = line[i]
    const [bx, bz] = line[i + 1]
    const c0 = Math.max(0, Math.floor((Math.min(ax, bx) - reach) / step))
    const c1 = Math.min(columns - 1, Math.ceil((Math.max(ax, bx) + reach) / step))
    const r0 = Math.max(0, Math.floor((Math.min(az, bz) - reach) / step))
    const r1 = Math.min(rows - 1, Math.ceil((Math.max(az, bz) + reach) / step))
    const ex = bx - ax
    const ez = bz - az
    const len2 = ex * ex + ez * ez || 1
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const px = c * step - ax
        const pz = r * step - az
        const t = Math.min(1, Math.max(0, (px * ex + pz * ez) / len2))
        const d2 = (px - ex * t) ** 2 + (pz - ez * t) ** 2
        if (d2 > reach * reach) continue
        const key = r * columns + c
        const seen = best.get(key)
        if (!seen || d2 < seen.d2) best.set(key, { d2, h: target[i] + (target[i + 1] - target[i]) * t })
      }
    }
  }
  for (const [key, { d2, h }] of best) {
    const out = Math.max(0, Math.sqrt(d2) - halfWidth)
    // Rounded shoulders: the bank starts gently and reaches its full slope a few metres out.
    const run = (out * out) / (out + 5)
    heights[key] = Math.min(Math.max(heights[key], h - fillSlope * run), h + cutSlope * run)
  }
}

const DIRECTIONS: Point2[] = [
  [1, 0], [2, 1], [1, 1], [1, 2], [0, 1], [-1, 2], [-1, 1], [-2, 1],
  [-1, 0], [-2, -1], [-1, -1], [-1, -2], [0, -1], [1, -2], [1, -1], [2, -1],
]

/**
 * Cheapest way from `from` to `to` that never climbs or falls faster than `maxGrade`,
 * prefers gentle side hills (a bench is cheap to cut there) and turns smoothly, with
 * hairpins allowed at a price. A search over a 20 m lattice with the heading in the state.
 */
export function routeTrack(
  grid: HeightGrid,
  from: Point2,
  to: Point2,
  options: { maxGrade: number; extraCost?: (x: number, z: number) => number; cell?: number },
): Point2[] {
  const cell = options.cell ?? 20
  const stride = Math.round(cell / grid.step)
  const nc = Math.floor((grid.columns - 1) / stride) + 1
  const nr = Math.floor((grid.rows - 1) / stride) + 1
  const hAt = (c: number, r: number) => grid.heights[r * stride * grid.columns + c * stride]
  // Steepness of the land at each node, for the cost of benching across it.
  const steep = new Float32Array(nc * nr)
  const extra = new Float32Array(nc * nr)
  for (let r = 0; r < nr; r++) {
    for (let c = 0; c < nc; c++) {
      const dx = (hAt(Math.min(nc - 1, c + 1), r) - hAt(Math.max(0, c - 1), r)) / (2 * cell)
      const dz = (hAt(c, Math.min(nr - 1, r + 1)) - hAt(c, Math.max(0, r - 1))) / (2 * cell)
      steep[r * nc + c] = Math.hypot(dx, dz)
      extra[r * nc + c] = options.extraCost?.(c * cell, r * cell) ?? 0
    }
  }
  const node = (p: Point2) => [Math.min(nc - 2, Math.max(1, Math.round(p[0] / cell))), Math.min(nr - 2, Math.max(1, Math.round(p[1] / cell)))]
  const [sc, sr] = node(from)
  const [tc, tr] = node(to)
  const states = nc * nr * 16
  const cost = new Float64Array(states).fill(Infinity)
  const previous = new Int32Array(states).fill(-1)
  // Binary heap of [cost, state].
  const heapCost: number[] = []
  const heapState: number[] = []
  const push = (value: number, state: number) => {
    let i = heapCost.length
    heapCost.push(value)
    heapState.push(state)
    while (i > 0) {
      const parent = (i - 1) >> 1
      if (heapCost[parent] <= value) break
      heapCost[i] = heapCost[parent]
      heapState[i] = heapState[parent]
      i = parent
    }
    heapCost[i] = value
    heapState[i] = state
  }
  const pop = () => {
    const topState = heapState[0]
    const lastCost = heapCost.pop()!
    const lastState = heapState.pop()!
    const n = heapCost.length
    if (n > 0) {
      let i = 0
      for (;;) {
        let child = i * 2 + 1
        if (child >= n) break
        if (child + 1 < n && heapCost[child + 1] < heapCost[child]) child++
        if (heapCost[child] >= lastCost) break
        heapCost[i] = heapCost[child]
        heapState[i] = heapState[child]
        i = child
      }
      heapCost[i] = lastCost
      heapState[i] = lastState
    }
    return topState
  }
  for (let d = 0; d < 16; d++) {
    const state = (sr * nc + sc) * 16 + d
    cost[state] = 0
    push(0, state)
  }
  let end = -1
  while (heapCost.length) {
    const value = heapCost[0]
    const state = pop()
    if (value > cost[state]) continue
    const heading = state & 15
    const at = state >> 4
    const c = at % nc
    const r = (at - c) / nc
    if (c === tc && r === tr) {
      end = state
      break
    }
    for (let d = 0; d < 16; d++) {
      const turn = Math.min((d - heading) & 15, (heading - d) & 15)
      // Up to 45 degrees is a bend; anything sharper has to be a full hairpin.
      if (turn > 2 && turn < 7) continue
      const c2 = c + DIRECTIONS[d][0]
      const r2 = r + DIRECTIONS[d][1]
      if (c2 < 1 || r2 < 1 || c2 >= nc - 1 || r2 >= nr - 1) continue
      const length = Math.hypot(DIRECTIONS[d][0], DIRECTIONS[d][1]) * cell
      const rise = hAt(c2, r2) - hAt(c, r)
      if (Math.abs(rise) > options.maxGrade * length) continue
      const next = r2 * nc + c2
      const side = steep[next]
      let move = length * (1 + (side / 0.45) ** 3 + extra[next])
      // Going down on the way up wastes the climb.
      if (rise < 0) move += -rise * 12
      move += turn === 0 ? 0 : turn <= 2 ? turn * 6 : 220 * (1 + (side / 0.3) ** 2)
      const total = value + move
      const state2 = next * 16 + d
      if (total < cost[state2]) {
        cost[state2] = total
        previous[state2] = state
        push(total, state2)
      }
    }
  }
  if (end < 0) throw new Error('No sled track route within the grade limit')
  const line: Point2[] = []
  for (let state = end; state >= 0; state = previous[state]) {
    const at = state >> 4
    line.push([(at % nc) * cell, Math.floor(at / nc) * cell])
  }
  return line.reverse()
}
