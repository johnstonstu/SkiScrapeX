import { DESIGN, type Design, type StepSpec } from './design'
import { cellRandom, fbm, smoothstep, windowed } from './noise'
import { gradeLine, resample, routeTrack, smoothLine, type Point2 } from './route'

export interface ZoneBand {
  id: string
  label: string
  /** Metres below the summit ridge on the main line, on the map. */
  from: number
  to: number
  pitchDeg: number
}

export interface MountainFeatures {
  version: 1
  name: string
  seed: number
  originElevation: number
  /** Map x of the main line at every 50 m of z from 0, for drawing it. */
  mainLine: Point2[]
  zones: (ZoneBand & { fromZ: number; toZ: number })[]
  dropPoints: { id: string; name: string; x: number; z: number; heading: number; hidden: boolean }[]
  /**
   * Steps to ride off: the cliff band, the cornice, wind lips, rollers and pillow drops. The height grid is smooth
   * here; the game stands a block on each one (world/cliffs.ts), because a 5 m grid cannot hold an edge.
   * `depth` is how far uphill the block reaches before it meets the snow, `height` the face at the lip.
   */
  drops: { kind: 'cliff' | 'cornice' | 'lip' | 'roller' | 'pillow'; name: string | null; x: number; z: number; width: number; depth: number; height: number; marked: boolean }[]
  park: { line: Point2[]; halfWidth: number; length: number; drop: number; pitchDeg: number }
  sledTrack: { line: Point2[]; halfWidth: number; length: number; climb: number; maxGradeDeg: number; meanGradeDeg: number }
  hut: { x: number; z: number }
  summit: { x: number; z: number; height: number }
  drop: number
}

export interface Mountain {
  columns: number
  rows: number
  step: number
  heights: Float32Array
  features: MountainFeatures
}

const deg = (rise: number) => (Math.atan(rise) * 180) / Math.PI

/** The mountain's own frame: metres across from the main line and metres below the summit ridge. */
export function createFrame(design: Design) {
  const { axisX, ridgeZ, meander, bowl } = design
  const total = design.zones.reduce((sum, zone) => sum + zone.length, 0)
  /** Main line x at a map z: a slow S from the summit to the hut. */
  const axisAt = (z: number) => {
    const t = (z - ridgeZ) / total
    return axisX + meander * Math.sin(t * Math.PI * 1.7) * smoothstep(0.05, 0.3, t)
  }
  /** How much further down the map the same ground is, `across` metres from the main line: this is what makes the bowl. */
  const bow = (across: number) => {
    const e = Math.max(0, Math.abs(across) - bowl.flat)
    return bowl.curve * e * e
  }
  const toFrame = (x: number, z: number) => {
    const across = x - axisAt(z)
    const below = z - ridgeZ - bow(across)
    if (below <= 0) return { across, below }
    // Out on the walls the ridge runs at an angle to the map, so measure square to it: the zones keep their width and pitch.
    const lean = 2 * bowl.curve * Math.max(0, Math.abs(across) - bowl.flat)
    return { across, below: below / Math.sqrt(1 + lean * lean) }
  }
  /** Map position of a frame point. */
  const toMap = (across: number, below: number): Point2 => {
    const lean = 2 * bowl.curve * Math.max(0, Math.abs(across) - bowl.flat)
    const z = ridgeZ + bow(across) + (below > 0 ? below * Math.sqrt(1 + lean * lean) : below)
    return [axisAt(z) + across, z]
  }
  return { axisAt, bow, toFrame, toMap, total }
}

/** Height lost by `below` metres down the main line, from the zone table with the corners rounded. */
function createProfile(design: Design) {
  const total = design.zones.reduce((sum, zone) => sum + zone.length, 0)
  const tail = 900
  const n = Math.ceil(total + tail) + 1
  const raw = new Float64Array(n)
  let at = 0
  let lost = 0
  const bands: ZoneBand[] = []
  for (const zone of design.zones) {
    for (let i = 0; i <= zone.length; i++) raw[at + i] = lost + (zone.drop * i) / zone.length
    bands.push({ id: zone.id, label: zone.label, from: at, to: at + zone.length, pitchDeg: deg(zone.drop / zone.length) })
    at += zone.length
    lost += zone.drop
  }
  // Below the runout the valley keeps falling gently to the edge of the map.
  for (let i = at; i < n; i++) raw[i] = lost + (i - at) * 0.035
  // Round the corners: two passes of a 30 m box, with a mirrored start so the ridge itself stays sharp.
  let table = raw
  for (let pass = 0; pass < 2; pass++) {
    const next = new Float64Array(n)
    const half = 15
    for (let i = 0; i < n; i++) {
      let sum = 0
      for (let k = -half; k <= half; k++) {
        const j = i + k
        sum += j < 0 ? -table[-j] : table[Math.min(n - 1, j)]
      }
      next[i] = sum / (2 * half + 1)
    }
    table = next
  }
  const lostAt = (below: number) => {
    const v = Math.min(n - 1.001, Math.max(0, below))
    const i = Math.floor(v)
    return table[i] + (table[i + 1] - table[i]) * (v - i)
  }
  return { lostAt, bands, total, drop: lost }
}

/**
 * Build the mountain from the designer file. Deterministic: the same design gives the same heights.
 * Heights are metres above `design.originElevation`.
 */
export function generateMountain(design: Design = DESIGN, log: (line: string) => void = () => {}): Mountain {
  const { seed, step } = design
  const columns = Math.round(design.width / step) + 1
  const rows = Math.round(design.depth / step) + 1
  const frame = createFrame(design)
  const profile = createProfile(design)
  const zone = (id: string) => profile.bands.find((band) => band.id === id)!
  const chutes = zone('chutes')
  const face = zone('face')
  const pillows = zone('pillows')
  const glades = zone('glades')
  const gully = zone('gully')
  /** Height of the summit above the bottom of the runout. */
  const top = profile.drop + 40

  const heightAt = (x: number, z: number): number => {
    const framed = frame.toFrame(x, z)
    const across = framed.across
    const reach = Math.abs(across)
    // Away from the designed lines the bands wander, so the walls are not ruled arcs.
    const below = framed.below + (framed.below > 0 ? fbm(seed + 3, x / 800, z / 800, 2) * 70 * smoothstep(800, 1400, reach) * smoothstep(0, 300, framed.below) : 0)
    // The ridge falls away from the summit toward its ends; the effect fades down the hill.
    const ridgeFall = design.bowl.ridgeFall * Math.max(0, reach - design.bowl.flat) * (below > 0 ? Math.exp(-below / 900) : 1)
    let h: number
    if (below >= 0) {
      h = top - profile.lostAt(below) - ridgeFall
    } else {
      // Back of the ridge: a short flat crest, then a steep face easing into the next valley.
      const t = Math.max(0, -below - 14)
      h = top - ridgeFall - 210 * (1 - Math.exp(-t / 260)) - 0.22 * t
    }
    // Broad shape of the land: quiet on the main line, bigger out on the walls and behind the ridge.
    const wild = 0.3 + 0.7 * smoothstep(250, 900, reach) + (below < 0 ? 0.5 : 0)
    h += fbm(seed, x / 950, z / 950, 3) * 55 * wild
    h += fbm(seed + 7, x / 260, z / 260, 3) * 13 * wild
    h += fbm(seed + 13, x / 60, z / 60, 2) * 1.6 * (0.4 + 0.6 * wild)
    if (below < -5) return h

    // Summit chutes: rock ribs run down the fall line with couloirs between them.
    const ribZone = smoothstep(chutes.from + 12, chutes.from + 50, below) * (1 - smoothstep(chutes.to - 110, chutes.to - 10, below))
    if (ribZone > 0) {
      // One rib per `spacing`, each with its own height and width; about one in five is missing, which leaves a wide chute.
      const warp = fbm(seed + 21, x / 160, z / 300, 2) * 22
      const lane = (across + warp) / design.ribs.spacing
      const index = Math.floor(lane)
      if (cellRandom(seed, index, 0, 22) > 0.12) {
        const tall = 0.6 + 0.4 * cellRandom(seed, index, 0, 23)
        const half = 0.2 + 0.1 * cellRandom(seed, index, 0, 24)
        const centre = 0.5 + (cellRandom(seed, index, 0, 25) - 0.5) * 0.2
        // Flat-topped with steep rock flanks.
        const flank = 1 - smoothstep(half * 0.45, half, Math.abs(lane - index - centre))
        h += flank * design.ribs.height * tall * ribZone
      }
    }
    // Spines on the west of the open face.
    const spineZone = windowed(below, face.from + 40, face.to - 110, 60) * windowed(across, design.spines.from, design.spines.to, 50)
    if (spineZone > 0) {
      const wave = 0.5 + 0.5 * Math.cos(((across + fbm(seed + 31, z / 300, 1.3, 2) * 14) / design.spines.spacing) * Math.PI * 2)
      h += Math.pow(wave, 1.6) * design.spines.height * spineZone
    }
    // Pillows: mounds on a jittered grid, each one steeper on its downhill side.
    const pillowZone = windowed(below, pillows.from + 25, pillows.to - 30, 40) * (1 - smoothstep(design.pillows.halfWidth - 80, design.pillows.halfWidth, reach))
    if (pillowZone > 0) {
      const cell = design.pillows.cell
      const ci = Math.floor(across / cell)
      const cj = Math.floor(below / cell)
      let mound = 0
      for (let j = cj - 1; j <= cj + 1; j++) {
        for (let i = ci - 1; i <= ci + 1; i++) {
          if (cellRandom(seed, i, j, 40) > design.pillows.chance) continue
          const px = (i + 0.2 + 0.6 * cellRandom(seed, i, j, 41)) * cell
          const pz = (j + 0.2 + 0.6 * cellRandom(seed, i, j, 42)) * cell
          const [h0, h1] = design.pillows.height
          const [r0, r1] = design.pillows.radius
          const size = cellRandom(seed, i, j, 43)
          const radius = r0 + (r1 - r0) * size
          const dx = (across - px) / radius
          const dz = below - pz
          // Downhill of the top the mound ends in 55% of the distance.
          const dzn = dz / (dz > 0 ? radius * 0.55 : radius)
          const r2 = dx * dx + dzn * dzn
          if (r2 < 1) mound = Math.max(mound, (h0 + (h1 - h0) * size) * (1 - r2) * (1 - r2))
        }
      }
      h += mound * pillowZone
    }
    // Glades: soft rolls to pump through the trees.
    const gladeZone = windowed(below, glades.from + 20, glades.to - 20, 40)
    if (gladeZone > 0) h += fbm(seed + 51, x / 45, z / 45, 2) * 2.2 * gladeZone * (1 - smoothstep(500, 700, reach))

    // The gully: a snaking halfpipe cut into the valley floor.
    const gullyZone = windowed(below, gully.from + 40, gully.to - 30, 70)
    if (gullyZone > 0) {
      const centre = design.gully.swing * Math.sin(((below - gully.from) / design.gully.swingLength) * Math.PI)
      const q = Math.abs(across - centre)
      const wall = smoothstep(design.gully.floor, design.gully.floor + design.gully.wall, q)
      // The rim rolls over into the land either side rather than ending in an edge.
      const rim = 1 - smoothstep(design.gully.floor + design.gully.wall, design.gully.floor + design.gully.wall + 30, q)
      h -= design.gully.depth * gullyZone * (1 - wall)
      h += 1.2 * gullyZone * wall * rim
    }
    return h
  }

  const heights = new Float32Array(columns * rows)
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) heights[row * columns + column] = heightAt(column * step, row * step)
  }
  const grid = { columns, rows, step, heights }
  const sample = (x: number, z: number) => bilinear(grid, x, z)

  // The park shoulder: one steady pitch from the park shelf to the hut, built up above the gully.
  const p = design.park
  const parkRaw: Point2[] = []
  for (let i = 0; i <= 60; i++) {
    const t = i / 60
    const below = p.startBelow + (p.endBelow - p.startBelow) * t
    const across = p.startAcross + (p.endAcross - p.startAcross) * t + p.out * Math.sin(t * Math.PI) ** 1.3
    const z = design.ridgeZ + below
    parkRaw.push([frame.axisAt(z) + across, z])
  }
  const parkLine = resample(smoothLine(parkRaw, 2), 10)
  const parkTop = sample(...parkLine[0])
  const parkEnd = sample(...parkLine[parkLine.length - 1])
  const parkLength = (parkLine.length - 1) * 10
  gradeLine(grid, parkLine, parkLine.map((_, i) => parkTop + ((parkEnd - parkTop) * i) / (parkLine.length - 1)), {
    halfWidth: p.halfWidth,
    cutSlope: Math.tan((34 * Math.PI) / 180),
    fillSlope: Math.tan((p.shoulderSlopeDeg * Math.PI) / 180),
  })
  log(`park: ${parkLength} m, drop ${(parkTop - parkEnd).toFixed(0)} m, ${deg((parkTop - parkEnd) / parkLength).toFixed(1)} deg`)

  // The hut pad.
  const hut = frame.toMap(design.hut.across, design.hut.below)
  const hutHeight = sample(...hut)
  gradeLine(grid, [[hut[0] - 12, hut[1]], [hut[0] + 12, hut[1]]], [hutHeight, hutHeight], { halfWidth: 14, cutSlope: 0.35, fillSlope: 0.35 })

  // The sled track: routed up the west wall and the ridge at a grade a sled can climb, then cut into the hill.
  const summit = frame.toMap(0, -6)
  const trackStart: Point2 = [hut[0] - 40, hut[1] + 10]
  const keepOff = (x: number, z: number) => {
    const { across, below } = frame.toFrame(x, z)
    // Stay out of the riding lines on the upper mountain and off the park.
    let cost = 0
    // Not along the very edge of the map.
    const edge = Math.min(x, z, design.width - x, design.depth - z)
    if (edge < 160) cost += 5
    if (below > 30 && below < glades.from) cost += 8 * (1 - smoothstep(650, 900, Math.abs(across)))
    if (below > 30 && below < gully.to) cost += 4 * (1 - smoothstep(120, 260, Math.abs(across)))
    if (below > 30 && across > -200) cost += 3
    return cost
  }
  const routed = routeTrack(grid, trackStart, summit, { maxGrade: Math.tan((design.sledTrack.routeGradeDeg * Math.PI) / 180), extraCost: keepOff })
  const trackLine = resample(smoothLine(routed, 3), 5)
  const trackHeights = trackProfile(trackLine.map(([x, z]) => sample(x, z)), 5, Math.tan(((design.sledTrack.maxGradeDeg - 1) * Math.PI) / 180))
  gradeLine(grid, trackLine, trackHeights, { halfWidth: design.sledTrack.halfWidth, cutSlope: Math.tan((40 * Math.PI) / 180), fillSlope: Math.tan((34 * Math.PI) / 180) })
  let maxGrade = 0
  for (let i = 4; i < trackHeights.length; i++) maxGrade = Math.max(maxGrade, Math.abs(trackHeights[i] - trackHeights[i - 4]) / 20)
  const trackLength = (trackLine.length - 1) * 5
  const climb = trackHeights[trackHeights.length - 1] - trackHeights[0]
  log(`sled track: ${trackLength} m, climb ${climb.toFixed(0)} m, mean ${deg(climb / trackLength).toFixed(1)} deg, max ${deg(maxGrade).toFixed(1)} deg`)

  type Drop = MountainFeatures['drops'][number]
  const dropAt = (kind: Drop['kind'], spec: StepSpec): Drop => {
    const [x, z] = frame.toMap(spec.across, spec.below)
    return { kind, name: spec.name ?? null, x: round(x), z: round(z), width: spec.width, depth: spec.runIn, height: spec.drop, marked: Boolean(spec.marked) }
  }
  /** Pillow drops: small blocks scattered through the pillow field, a few to a line. */
  const pillowDrops = (): Drop[] => {
    const out: Drop[] = []
    const d = design.pillowDrops
    for (let j = Math.ceil((pillows.from + 40) / d.cell); j * d.cell < pillows.to - 40; j++) {
      for (let i = Math.ceil(-d.halfWidth / d.cell); i * d.cell < d.halfWidth; i++) {
        if (cellRandom(seed, i, j, 60) > d.chance) continue
        const across = (i + 0.15 + 0.7 * cellRandom(seed, i, j, 61)) * d.cell
        const below = (j + 0.15 + 0.7 * cellRandom(seed, i, j, 62)) * d.cell
        const size = cellRandom(seed, i, j, 63)
        const [x, z] = frame.toMap(across, below)
        out.push({ kind: 'pillow', name: null, x: round(x), z: round(z), width: round(d.width[0] + (d.width[1] - d.width[0]) * size), depth: round(9 + 6 * size), height: round(d.height[0] + (d.height[1] - d.height[0]) * size), marked: false })
      }
    }
    return out
  }
  const summitHeight = sample(...frame.toMap(0, 0))
  const features: MountainFeatures = {
    version: 1,
    name: design.name,
    seed,
    originElevation: design.originElevation,
    mainLine: Array.from({ length: Math.floor(design.depth / 50) + 1 }, (_, i) => [round(frame.axisAt(i * 50)), i * 50] as Point2),
    zones: profile.bands.map((band) => ({ ...band, pitchDeg: round(band.pitchDeg), fromZ: design.ridgeZ + band.from, toZ: design.ridgeZ + band.to })),
    dropPoints: design.dropPoints.map((point) => {
      const [x, z] = frame.toMap(point.across, point.below)
      return { id: point.id, name: point.name, x: round(x), z: round(z), heading: 0, hidden: Boolean(point.hidden) }
    }),
    drops: [
      ...design.cliffs.map((spec) => dropAt('cliff', spec)),
      dropAt('cornice', design.cornice),
      ...design.windLips.map((spec) => dropAt('lip', spec)),
      ...design.rollers.map((spec) => dropAt('roller', spec)),
      ...pillowDrops(),
    ],
    park: { line: thin(parkLine, 4), halfWidth: p.halfWidth, length: parkLength, drop: round(parkTop - parkEnd), pitchDeg: round(deg((parkTop - parkEnd) / parkLength)) },
    sledTrack: { line: thin(trackLine, 4), halfWidth: design.sledTrack.halfWidth, length: trackLength, climb: round(climb), maxGradeDeg: round(deg(maxGrade)), meanGradeDeg: round(deg(climb / trackLength)) },
    hut: { x: round(hut[0]), z: round(hut[1]) },
    summit: { x: round(summit[0]), z: round(frame.toMap(0, 0)[1]), height: round(summitHeight) },
    drop: round(summitHeight - hutHeight),
  }
  return { columns, rows, step, heights, features }
}

const round = (v: number) => Math.round(v * 10) / 10

function thin(line: Point2[], every: number): Point2[] {
  return line.filter((_, i) => i % every === 0 || i === line.length - 1).map(([x, z]) => [round(x), round(z)] as Point2)
}

export function bilinear(grid: { columns: number; rows: number; step: number; heights: Float32Array }, x: number, z: number): number {
  const gx = Math.min(grid.columns - 1.001, Math.max(0, x / grid.step))
  const gz = Math.min(grid.rows - 1.001, Math.max(0, z / grid.step))
  const c = Math.floor(gx)
  const r = Math.floor(gz)
  const u = gx - c
  const v = gz - r
  const i = r * grid.columns + c
  const h = grid.heights
  return (h[i] * (1 - u) + h[i + 1] * u) * (1 - v) + (h[i + grid.columns] * (1 - u) + h[i + grid.columns + 1] * u) * v
}

/** The track's own height: the ground along it, smoothed, then held to the steepest grade a sled climbs. */
function trackProfile(ground: number[], spacing: number, maxGrade: number): number[] {
  const n = ground.length
  let h = ground.slice()
  for (let pass = 0; pass < 3; pass++) {
    const next = h.slice()
    const half = 10
    for (let i = 1; i < n - 1; i++) {
      let sum = 0
      let count = 0
      for (let k = Math.max(0, i - half); k <= Math.min(n - 1, i + half); k++) {
        sum += h[k]
        count++
      }
      next[i] = sum / count
    }
    h = next
  }
  const rise = maxGrade * spacing
  // From the top down, then the bottom up: no step may be steeper than the limit either way.
  for (let i = n - 2; i >= 0; i--) h[i] = Math.min(Math.max(h[i], h[i + 1] - rise), h[i + 1] + rise)
  for (let i = 1; i < n; i++) h[i] = Math.min(Math.max(h[i], h[i - 1] - rise), h[i - 1] + rise)
  return h
}
