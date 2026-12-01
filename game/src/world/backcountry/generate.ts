import { DESIGN, type Design, type MoundSpec, type StepSpec } from './design'
import { cellRandom, fbm, ridged, smoothstep, valueNoise, windowed } from './noise'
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
   * Steps to ride off: the cliff band, the cornice, wind lips, rollers, pillow drops, and the natural lips and kickers found on roll-overs. The height grid is smooth
   * here; the game stands a block on each one (world/cliffs.ts), because a 5 m grid cannot hold an edge.
   * `depth` is how far uphill the block reaches before it meets the snow, `height` the face at the lip.
   */
  drops: { kind: 'cliff' | 'cornice' | 'lip' | 'roller' | 'pillow' | 'natural' | 'kicker'; name: string | null; x: number; z: number; width: number; depth: number; height: number; marked: boolean }[]
  /** The lines off the ridge, west to east: a path from the ridge to the hut and the pitch of each stretch down to the park shelf. */
  lines: { id: string; name: string; line: Point2[]; stretches: { from: number; to: number; pitchDeg: number }[] }[]
  /** Built hits out on the mountain: park feature ids on a short line down the fall line. */
  hits: { name: string; features: string[]; line: Point2[] }[]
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
const tan = (degrees: number) => Math.tan((degrees * Math.PI) / 180)

/** Map length of the upper mountain: every line's segments add up to this. */
export function upperLength(design: Design): number {
  return design.lines[0].segments.reduce((sum, segment) => sum + segment.length, 0)
}

/** The mountain's own frame: metres across from the main line and metres below the summit ridge. */
export function createFrame(design: Design) {
  const { axisX, ridgeZ, meander, bowl } = design
  const upper = upperLength(design)
  const total = upper + design.zones.reduce((sum, zone) => sum + zone.length, 0)
  const t0 = upper / total
  /** Main line x at a map z: straight down to the park shelf, then a slow swing to the hut. */
  const axisAt = (z: number) => {
    const u = (z - ridgeZ) / total
    const t = t0 + (u - t0) * smoothstep(t0, t0 + 0.08, u)
    return axisX + meander * Math.sin(t * Math.PI * 1.7)
  }
  /** Half-width of the part with no side walls: wide up high, closing in below the park shelf. */
  const flatAt = (raw: number) => bowl.upperFlat + (bowl.flat - bowl.upperFlat) * smoothstep(upper - 50, upper + 750, raw)
  /** How much further down the map the same ground is, `across` metres from the main line: this is what makes the bowl. */
  const bowOf = (across: number, flat: number) => {
    const e = Math.max(0, Math.abs(across) - flat)
    return bowl.curve * e * e
  }
  /** Metres down the map from the ridge at this `across`, before squaring up to the wall. */
  const rawAt = (across: number, z: number) => {
    const d = z - ridgeZ
    if (Math.abs(across) <= bowl.flat) return d
    // raw + bow(raw) = d, and the left side only grows with raw: bisect.
    let lo = d - bowOf(across, bowl.flat)
    let hi = d - bowOf(across, bowl.upperFlat)
    if (hi - lo < 1e-6) return hi
    for (let i = 0; i < 18; i++) {
      const mid = (lo + hi) / 2
      if (mid + bowOf(across, flatAt(mid)) < d) lo = mid
      else hi = mid
    }
    return (lo + hi) / 2
  }
  const leanAt = (across: number, raw: number) => 2 * bowl.curve * Math.max(0, Math.abs(across) - flatAt(raw))
  const toFrame = (x: number, z: number) => {
    const across = x - axisAt(z)
    const raw = rawAt(across, z)
    const flat = flatAt(raw)
    if (raw <= 0) return { across, below: raw, flat }
    // Out on the walls the ridge runs at an angle to the map, so measure square to it: the zones keep their width and pitch.
    const lean = leanAt(across, raw)
    return { across, below: raw / Math.sqrt(1 + lean * lean), flat }
  }
  /** Map position of a frame point. */
  const toMap = (across: number, below: number): Point2 => {
    let raw = below
    if (below > 0) for (let i = 0; i < 12; i++) raw = below * Math.sqrt(1 + leanAt(across, raw) ** 2)
    const z = ridgeZ + bowOf(across, flatAt(raw)) + raw
    return [axisAt(z) + across, z]
  }
  return { axisAt, toFrame, toMap, total, upper }
}

/** Height lost by `below` metres down a line, from its table of stretches with the corners rounded. */
function createProfile(parts: { id?: string; label?: string; length: number; drop: number }[]) {
  const total = parts.reduce((sum, part) => sum + part.length, 0)
  const tail = 900
  const n = Math.ceil(total + tail) + 1
  const raw = new Float64Array(n)
  let at = 0
  let lost = 0
  const bands: ZoneBand[] = []
  for (const part of parts) {
    for (let i = 0; i <= part.length; i++) raw[at + i] = lost + (part.drop * i) / part.length
    bands.push({ id: part.id ?? '', label: part.label ?? '', from: at, to: at + part.length, pitchDeg: deg(part.drop / part.length) })
    at += part.length
    lost += part.drop
  }
  // Below the runout the valley keeps falling gently to the edge of the map.
  for (let i = at; i < n; i++) raw[i] = lost + (i - at) * 0.035
  // Round the corners: two passes of a 20 m box, with a mirrored start so the ridge itself stays sharp.
  let table = raw
  for (let pass = 0; pass < 2; pass++) {
    const next = new Float64Array(n)
    const half = 10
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
 * Height the massif adds at a point of the frame: each spur or basin is a crest (or floor) shape across the hill
 * times how full it is at this distance down. Centres wander a little so no crest is ruled.
 */
export function massifAt(design: Design, seed: number, across: number, below: number): number {
  let h = 0
  design.massif.forEach((spec, index) => {
    const [b0, b1, b2, b3] = spec.below
    if (below <= b0 || below >= b3) return
    const full = smoothstep(b0, b1, below) * (1 - smoothstep(b2, b3, below))
    if (full <= 0) return
    const width = spec.width * (1 + (spec.widen ?? 0) * smoothstep(b0, b3, below))
    // The centre wanders at most 0.12 widths (fbm stays within -1 to 1): skip the noise when that cannot reach.
    if (Math.abs(across - spec.across) >= width + 0.12 * spec.width) return
    const centre = spec.across + fbm(seed + 61 + index * 7, below / 280, index * 3.1, 2) * 0.12 * spec.width
    const q = Math.abs(across - centre) / width
    if (q >= 1) return
    const floor = spec.floor ?? 0
    const t = Math.max(0, (q - floor) / (1 - floor))
    const rounded = 1 - t * t * (3 - 2 * t)
    const sharp = Math.pow(1 - t, 1.7)
    const shape = rounded + ((spec.sharp ?? 0) * (sharp - rounded))
    h += spec.relief * shape * full
  })
  return h
}

/** Where a mound field puts its mounds: the same cells the height and the lip blocks both read. */
function moundIn(seed: number, spec: MoundSpec, salt: number, i: number, j: number) {
  if (cellRandom(seed, i, j, salt) > spec.chance) return null
  const size = cellRandom(seed, i, j, salt + 3)
  return {
    across: (i + 0.2 + 0.6 * cellRandom(seed, i, j, salt + 1)) * spec.cell,
    below: (j + 0.2 + 0.6 * cellRandom(seed, i, j, salt + 2)) * spec.cell,
    radius: spec.radius[0] + (spec.radius[1] - spec.radius[0]) * size,
    height: spec.height[0] + (spec.height[1] - spec.height[0]) * size,
    lip: cellRandom(seed, i, j, salt + 4) < (spec.lip ?? 0),
  }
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
  // The park shelf is a bench at the top of the park only. Elsewhere the same ground keeps falling into the glades, which give the height back.
  const shelfSpec = design.zones[0]
  const gladeSpec = design.zones[1]
  const carried = shelfSpec.length * (gladeSpec.drop / gladeSpec.length) - shelfSpec.drop
  const openZones = [{ ...shelfSpec, id: '', drop: shelfSpec.drop + carried }, { ...gladeSpec, id: '', drop: gladeSpec.drop - carried }, ...design.zones.slice(2)]
  // One profile per line: its own stretches down to the park shelf, then the shared lower mountain.
  const lines = design.lines.map((line) => {
    const natural = line.segments.reduce((sum, segment) => sum + segment.length * tan(segment.pitch), 0)
    const scale = design.upperDrop / natural
    const length = line.segments.reduce((sum, segment) => sum + segment.length, 0)
    if (length !== frame.upper) throw new Error(`Line ${line.id} is ${length} m long, not ${frame.upper}`)
    if (Math.abs(scale - 1) > 0.06) log(`line ${line.id}: pitches scaled by ${scale.toFixed(3)} to lose ${design.upperDrop} m`)
    const profile = createProfile([...line.segments.map((segment) => ({ id: segment.id, label: segment.label, length: segment.length, drop: segment.length * tan(segment.pitch) * scale })), ...(line.shelf === false ? openZones : design.zones)])
    return { spec: line, profile }
  })
  const main = lines.find((line) => line.spec.id === 'main')!
  const profile = main.profile
  const zone = (id: string) => profile.bands.find((band) => band.id === id)!
  const pillows = zone('pillows')
  const glades = zone('glades')
  const gully = zone('gully')
  /** Height of the summit above the bottom of the runout. */
  const top = profile.drop + 40
  // Beyond the outermost lines the walls hold one steady pitch.
  const steady = createProfile([{ length: frame.upper, drop: design.upperDrop }, ...openZones])
  const blend = [
    { across: lines[0].spec.across - design.bowl.wallBlend, profile: steady },
    ...lines.map((line) => ({ across: line.spec.across, profile: line.profile })),
    { across: lines[lines.length - 1].spec.across + design.bowl.wallBlend, profile: steady },
  ]
  /** Height lost at a point: the line's own profile, blended with its neighbour between two lines. */
  const lostAt = (across: number, below: number) => {
    if (across <= blend[0].across) return steady.lostAt(below)
    for (let i = 1; i < blend.length; i++) {
      const b = blend[i]
      if (across > b.across) continue
      const a = blend[i - 1]
      const t = smoothstep(0.12, 0.88, (across - a.across) / (b.across - a.across))
      const la = a.profile.lostAt(below)
      return la + (b.profile.lostAt(below) - la) * t
    }
    return steady.lostAt(below)
  }
  const moundSalt = (index: number) => 100 + index * 10
  /** 1 away from the built hits, 0 on them: their benches keep their shape. */
  const clearOfHits = (across: number, below: number) => {
    let clear = 1
    for (const hit of design.hits) {
      const d = Math.hypot(across - hit.across, (below - hit.below - 60) * 0.6)
      clear = Math.min(clear, smoothstep(design.relief.clearOfHits * 0.6, design.relief.clearOfHits, d))
    }
    return clear
  }

  const heightAt = (x: number, z: number): number => {
    const framed = frame.toFrame(x, z)
    const across = framed.across
    const reach = Math.abs(across)
    // Away from the designed lines the bands wander, so the walls are not ruled arcs.
    const below = framed.below + (framed.below > 0 ? fbm(seed + 3, x / 800, z / 800, 2) * 70 * smoothstep(framed.flat + 580, framed.flat + 1180, reach) * smoothstep(0, 300, framed.below) : 0)
    // The ridge falls away from the summit toward its ends; the effect fades down the hill.
    const ridgeFall = design.bowl.ridgeFall * Math.max(0, reach - design.bowl.flat) * (below > 0 ? Math.exp(-below / 900) : 1)
    let h: number
    if (below >= 0) {
      // The lines do not meet on ruled edges: where one gives way to the next wanders, and so does how far down each bench sits.
      const upperOnly = smoothstep(0, 160, below) * (1 - smoothstep(frame.upper - 220, frame.upper - 40, below))
      const drift = fbm(seed + 5, x / 430, z / 430, 2) * 75 * upperOnly
      // Mostly a function of `across`, so a bench's edge runs on the slant and wanders across the hill without changing any fall line's pitch.
      const sag = (fbm(seed + 9, across / 210, 0.37, 2) * 46 + fbm(seed + 9, x / 460, z / 460, 2) * 12) * upperOnly
      h = top - lostAt(across + drift, below + sag) - ridgeFall
    } else {
      // Back of the ridge: a flat crest wide enough for the sled track, then a steep face easing into the next valley.
      const t = Math.max(0, -below - design.bowl.crest)
      h = top - ridgeFall - 210 * (1 - Math.exp(-t / 260)) - 0.22 * t
    }
    // Broad shape of the land: quiet on the designed lines, bigger out on the walls and behind the ridge.
    const wild = 0.3 + 0.7 * smoothstep(framed.flat + 30, framed.flat + 680, reach) + (below < 0 ? 0.5 : 0)
    h += fbm(seed, x / 950, z / 950, 3) * 55 * wild
    h += fbm(seed + 7, x / 260, z / 260, 3) * 13 * wild
    h += fbm(seed + 13, x / 60, z / 60, 2) * 1.6 * (0.4 + 0.6 * wild)
    if (below < -5) return h

    // The massif: spurs proud of the face and basins sunk into it, tens of metres either way.
    h += massifAt(design, seed, across, below)

    // Ribs and runnels down the fall line over the upper mountain, so a line is never one flat sheet across.
    const reliefHere = smoothstep(25, 110, below) * (1 - smoothstep(frame.upper - 140, frame.upper - 20, below)) * windowed(across, -design.relief.reach, design.relief.reach, 220) * clearOfHits(across, below)
    if (reliefHere > 0) {
      const r = design.relief
      const wander = fbm(seed + 45, x / 300, z / 300, 2) * r.spacing * 0.45
      const u = (across + wander) / r.spacing
      const v = below / r.length
      const crest = ridged(seed + 41, u, v) * 2 - 1
      const swell = valueNoise(seed + 43, u * 0.7, v * 0.7) * 2 - 1
      const runnel = ridged(seed + 47, (across + wander * 0.5) / r.runnels.spacing, below / r.runnels.length) * 2 - 1
      h += ((r.sharp * crest + (1 - r.sharp) * swell) * r.height + runnel * r.runnels.height) * reliefHere
    }

    // Chutes: snow between two rock ribs. Each has its own width, bend and narrows.
    let rib = 0
    let inside = 0
    for (const chute of design.chutes) {
      if (below < chute.from - 40 || below > chute.to + 40) continue
      const length = chute.to - chute.from
      const fade = windowed(below, chute.from + 8, chute.to - 45, 36)
      const centre = chute.across + (chute.bend ?? 0) * Math.sin(((below - chute.from) / (chute.bendLength ?? length)) * Math.PI)
      let half = chute.width / 2
      if (chute.choke) half += (chute.choke.width / 2 - half) * Math.exp(-((((below - chute.from) / length - chute.choke.at) / 0.17) ** 2))
      const q = Math.abs(across - centre)
      const flank = 9
      const crest = 13
      const wall = smoothstep(half, half + flank, q)
      const shape = wall * (1 - smoothstep(half + flank + crest, half + flank + crest + 18, q))
      rib = Math.max(rib, chute.wall * fade * shape)
      inside = Math.max(inside, (1 - wall) * fade)
    }
    if (rib > 0 || inside > 0) {
      // A broken ridgeline on the ribs, and the chute floor sits a little below the face.
      h += rib * (1 - inside) * (0.78 + 0.3 * fbm(seed + 21, x / 38, z / 80, 2))
      h -= 2.5 * inside
    }
    // Spine walls: fall-line spines, no two the same height.
    design.spineWalls.forEach((spec, index) => {
      const spineZone = windowed(below, spec.below[0], spec.below[1], 50) * windowed(across, spec.across[0], spec.across[1], 40)
      if (spineZone <= 0) return
      const lane = (across + fbm(seed + 31 + index, z / 300, 1.3, 2) * 14) / spec.spacing
      const wave = 0.5 + 0.5 * Math.cos(lane * Math.PI * 2)
      const tall = (0.5 + 0.5 * cellRandom(seed, Math.round(lane), index, 33)) * (0.8 + 0.2 * Math.sin(below / 60 + Math.round(lane) * 1.9))
      h += Math.pow(wave, 1.6) * spec.height * tall * spineZone
    })
    // Mounds: pillows, mushrooms and knolls, each one steeper on its downhill side.
    design.mounds.forEach((spec, index) => {
      const zoneHere = windowed(below, spec.below[0], spec.below[1], 30) * windowed(across, spec.across[0], spec.across[1], 40)
      if (zoneHere <= 0) return
      const ci = Math.floor(across / spec.cell)
      const cj = Math.floor(below / spec.cell)
      let mound = 0
      for (let j = cj - 1; j <= cj + 1; j++) {
        for (let i = ci - 1; i <= ci + 1; i++) {
          const m = moundIn(seed, spec, moundSalt(index), i, j)
          if (!m) continue
          const dx = (across - m.across) / m.radius
          const dz = below - m.below
          const dzn = dz / (dz > 0 ? m.radius * spec.nose : m.radius)
          const r2 = dx * dx + dzn * dzn
          if (r2 < 1) mound = Math.max(mound, m.height * (1 - r2) * (1 - r2))
        }
      }
      h += mound * zoneHere
    })
    // Glades: soft rolls to pump through the trees.
    const gladeZone = windowed(below, glades.from + 20, glades.to - 20, 40)
    if (gladeZone > 0) h += fbm(seed + 51, x / 45, z / 45, 2) * 2.2 * gladeZone * (1 - smoothstep(500, 700, reach))

    // Gullies: a floor to ride and banks to turn on. Steep ones up high, and the long snaking one down the valley.
    const carve = (spec: { floor: number; wall: number; depth: number }, q: number, strength: number) => {
      const wall = smoothstep(spec.floor, spec.floor + spec.wall, q)
      // The rim rolls over into the land either side rather than ending in an edge.
      const rim = 1 - smoothstep(spec.floor + spec.wall, spec.floor + spec.wall + 30, q)
      h -= spec.depth * strength * (1 - wall)
      h += 1.2 * strength * wall * rim
    }
    for (const spec of design.steepGullies) {
      const strength = windowed(below, spec.from + 30, spec.to - 30, 50)
      if (strength > 0) carve(spec, Math.abs(across - spec.across - spec.swing * Math.sin(((below - spec.from) / spec.swingLength) * Math.PI)), strength)
    }
    const gullyZone = windowed(below, gully.from + 40, gully.to - 30, 70)
    if (gullyZone > 0) carve(design.gully, Math.abs(across - design.gully.swing * Math.sin(((below - gully.from) / design.gully.swingLength) * Math.PI)), gullyZone)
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
  const summit = frame.toMap(0, -design.bowl.crest / 2)
  const trackStart: Point2 = [hut[0] - 40, hut[1] + 10]
  const keepOff = (x: number, z: number) => {
    const { across, below } = frame.toFrame(x, z)
    // Stay out of the riding lines on the upper mountain and off the park.
    let cost = 0
    // Not along the very edge of the map.
    const edge = Math.min(x, z, design.width - x, design.depth - z)
    if (edge < 160) cost += 5
    if (below > 30 && below < glades.from) cost += 8 * (1 - smoothstep(1000, 1200, Math.abs(across)))
    // Along the ridge it runs on the crest, behind the drop-ins and the cornices.
    if (below > -2 && below < 70) cost += 10 * (1 - smoothstep(1000, 1200, Math.abs(across)))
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
  /** Pillow lines: a staircase of drops down the fall line, each a little off the last. */
  const pillowLines = (): Drop[] =>
    design.pillowLines.flatMap((spec, index) =>
      Array.from({ length: spec.count }, (_, k) => {
        const size = cellRandom(seed, index, k, 70)
        const [x, z] = frame.toMap(spec.across + (cellRandom(seed, index, k, 71) - 0.5) * spec.width * 0.6, spec.from + k * spec.spacing)
        return { kind: 'pillow' as const, name: null, x: round(x), z: round(z), width: round(spec.width * (0.8 + 0.4 * cellRandom(seed, index, k, 72))), depth: round(spec.spacing * 0.5), height: round(spec.drop[0] + (spec.drop[1] - spec.drop[0]) * size), marked: false }
      }),
    )
  /** Snow lips on the noses of some mushrooms and knolls, so they throw you instead of rolling you over. */
  const moundLips = (): Drop[] => {
    const out: Drop[] = []
    design.mounds.forEach((spec, index) => {
      if (!spec.lip) return
      for (let j = Math.floor(spec.below[0] / spec.cell); j <= Math.floor(spec.below[1] / spec.cell); j++) {
        for (let i = Math.floor(spec.across[0] / spec.cell); i <= Math.floor(spec.across[1] / spec.cell); i++) {
          const m = moundIn(seed, spec, moundSalt(index), i, j)
          if (!m || !m.lip || m.across < spec.across[0] || m.across > spec.across[1] || m.below < spec.below[0] || m.below > spec.below[1]) continue
          const [x, z] = frame.toMap(m.across, m.below + m.radius * spec.nose * 0.3)
          out.push({ kind: 'roller', name: null, x: round(x), z: round(z), width: round(m.radius * 0.9), depth: round(m.radius * 0.7), height: round(m.height * 0.5), marked: false })
        }
      }
    })
    return out
  }
  /**
   * Natural lips: one try per cell, at the sharpest roll-over of a few spots in it, judged on the finished ground.
   * Only where the hill breaks away steeper onto a landing, and clear of every other drop, hit, start, the park and the track.
   */
  const naturalLips = (taken: Drop[]): Drop[] => {
    const spec = design.naturalLips
    const out: Drop[] = []
    const keepOut: { x: number; z: number; r: number }[] = [
      ...taken.map((drop) => ({ x: drop.x, z: drop.z, r: drop.width / 2 + spec.clear })),
      ...design.dropPoints.map((point) => { const [x, z] = frame.toMap(point.across, point.below); return { x, z, r: 55 } }),
      ...design.hits.flatMap((hit) => [-20, 40, 100, 160].map((d) => { const [x, z] = frame.toMap(hit.across, hit.below + d); return { x, z, r: 45 } })),
      ...thin(parkLine, 2).map(([x, z]) => ({ x, z, r: p.halfWidth + 40 })),
      ...thin(trackLine, 4).map(([x, z]) => ({ x, z, r: design.sledTrack.halfWidth + 30 })),
    ]
    const blocked = (x: number, z: number, r: number) => keepOut.some((k) => Math.hypot(x - k.x, z - k.z) < k.r + r)
    const pitchDeg = (ax: number, az: number, bx: number, bz: number) => deg((sample(ax, az) - sample(bx, bz)) / Math.hypot(bx - ax, bz - az))
    for (let j = Math.floor(spec.below[0] / spec.cell); j * spec.cell < spec.below[1]; j++) {
      for (let i = Math.floor(spec.across[0] / spec.cell); i * spec.cell < spec.across[1]; i++) {
        if (cellRandom(seed, i, j, 80) > spec.chance) continue
        let best: { x: number; z: number; across: number; below: number; dir: Point2; breakDeg: number; landing: number } | null = null
        for (let k = 0; k < 5; k++) {
          const across = (i + 0.1 + 0.8 * cellRandom(seed, i, j, 81 + k * 2)) * spec.cell
          const below = (j + 0.1 + 0.8 * cellRandom(seed, i, j, 82 + k * 2)) * spec.cell
          if (below < spec.below[0] || below > spec.below[1] || across < spec.across[0] || across > spec.across[1]) continue
          const [x, z] = frame.toMap(across, below)
          // Out on the walls the bowl curls down the map: stop level with the park shelf, above the trees.
          if (z > design.ridgeZ + frame.upper - 40) continue
          // The fall line here, from the ground itself.
          const gx = sample(x + 5, z) - sample(x - 5, z)
          const gz = sample(x, z + 5) - sample(x, z - 5)
          const g = Math.hypot(gx, gz)
          if (g < 1e-3) continue
          const dir: Point2 = [-gx / g, -gz / g]
          const above = pitchDeg(x - dir[0] * 22, z - dir[1] * 22, x, z)
          const landing = pitchDeg(x, z, x + dir[0] * 22, z + dir[1] * 22)
          const breakDeg = landing - above
          if (above < 12 || breakDeg < spec.minBreakDeg || landing < spec.landing[0] || landing > spec.landing[1]) continue
          // Not across a chute wall or a spine: the ground either side has to be rideable.
          // Nor at the foot of one: the run-in above has to be open, falling snow too.
          const sideAt = (back: number) => {
            const [cx, cz] = [x - dir[0] * back, z - dir[1] * back]
            return Math.abs(sample(cx - dir[1] * 10, cz + dir[0] * 10) - sample(cx + dir[1] * 10, cz - dir[0] * 10)) / 20
          }
          if (sideAt(0) > 0.35 || sideAt(25) > 0.45 || sideAt(50) > 0.45) continue
          if (pitchDeg(x - dir[0] * 60, z - dir[1] * 60, x - dir[0] * 22, z - dir[1] * 22) < 10) continue
          if (!best || breakDeg > best.breakDeg) best = { x, z, across, below, dir, breakDeg, landing }
        }
        if (!best) continue
        const size = cellRandom(seed, i, j, 95)
        const kicker = cellRandom(seed, i, j, 96) < spec.kickers
        const width = kicker ? 6 + 4 * size : spec.width[0] + (spec.width[1] - spec.width[0]) * size
        // A sharper break gets a bigger lip.
        const sharpness = Math.min(1, (best.breakDeg - spec.minBreakDeg) / 12)
        const height = kicker ? 2.4 + 1.2 * size : spec.height[0] + (spec.height[1] - spec.height[0]) * (0.4 * size + 0.6 * sharpness)
        if (blocked(best.x, best.z, width / 2)) continue
        const drop: Drop = { kind: kicker ? 'kicker' : 'natural', name: null, x: round(best.x), z: round(best.z), width: round(width), depth: round(kicker ? 6 + 2 * size : 10 + 8 * size), height: round(height), marked: false }
        out.push(drop)
        keepOut.push({ x: drop.x, z: drop.z, r: drop.width / 2 + spec.clear })
      }
    }
    return out
  }
  /**
   * Rock bands: a broken line of rock blocks across the hill with doors between them, so you either
   * drop a block or thread the slot. The band slants and each block sits a little high or low of it.
   */
  const rockBands = (): Drop[] =>
    design.rockBands.flatMap((spec, index) => {
      const [west, east] = spec.across
      // The rock between the doors, west to east.
      const spans: [number, number][] = []
      let from = west
      for (const door of [...spec.doors].sort((a, b) => a.at - b.at)) {
        spans.push([from, door.at - door.width / 2])
        from = door.at + door.width / 2
      }
      spans.push([from, east])
      const out: Drop[] = []
      for (const [a, b] of spans) {
        if (b - a < 6) continue
        // Blocks of about 16 m, edge to edge (a block's face tapers at its ends, so the band reads broken).
        const count = Math.max(1, Math.round((b - a) / 16))
        const width = (b - a) / count
        for (let m = 0; m < count; m++) {
          const k = out.length
          const centre = a + width * (m + 0.5)
          const below = spec.below + ((spec.slant ?? 0) * (centre - west)) / (east - west) + (cellRandom(seed, index, k, 101) - 0.5) * 6
          const height = spec.height[0] + (spec.height[1] - spec.height[0]) * cellRandom(seed, index, k, 100)
          const [x, z] = frame.toMap(centre, below)
          out.push({ kind: 'cliff', name: null, x: round(x), z: round(z), width: round(width), depth: round(3 * height + 10), height: round(height), marked: false })
        }
      }
      return out
    })
  /** Pillow stacks: snow-capped rocks down a steep nose, a staircase with one or two to a step. */
  const pillowStacks = (): Drop[] =>
    design.pillowStacks.flatMap((spec, index) => {
      const out: Drop[] = []
      for (let k = 0; k < spec.count; k++) {
        const pair = cellRandom(seed, index, k, 110) < 0.45
        // The step's line wanders either side of the nose.
        const line = spec.across + (cellRandom(seed, index, k, 111) - 0.5) * 2 * spec.spread
        for (const side of pair ? [-1, 1] : [0]) {
          const n = out.length
          const size = cellRandom(seed, index, n, 112)
          const width = spec.width[0] + (spec.width[1] - spec.width[0]) * size
          const across = line + side * (width / 2 + 2)
          const below = spec.below + k * spec.spacing + (cellRandom(seed, index, n, 113) - 0.5) * spec.spacing * 0.3
          const height = spec.drop[0] + (spec.drop[1] - spec.drop[0]) * cellRandom(seed, index, n, 114)
          const [x, z] = frame.toMap(across, below)
          out.push({ kind: 'pillow', name: null, x: round(x), z: round(z), width: round(width), depth: round(width * 0.8), height: round(height), marked: false })
        }
      }
      return out
    })
  const placedDrops: Drop[] = [
    ...design.cliffs.map((spec) => dropAt('cliff', spec)),
    ...design.cornices.map((spec) => dropAt('cornice', spec)),
    ...design.windLips.map((spec) => dropAt('lip', spec)),
    ...design.rollers.map((spec) => dropAt('roller', spec)),
    ...moundLips(),
    ...pillowDrops(),
    ...pillowLines(),
    ...rockBands(),
    ...pillowStacks(),
  ]
  const foundLips = naturalLips(placedDrops)
  log(`rock bands: ${design.rockBands.length} with ${design.rockBands.reduce((n, band) => n + band.doors.length, 0)} doors; pillow stacks: ${design.pillowStacks.length}`)
  log(`natural lips: ${foundLips.length} found on roll-overs (${foundLips.filter((lip) => lip.kind === 'kicker').length} kickers)`)

  /** Each line as a path on the map: down its own `across` to the park shelf, then in to the hut. */
  const linePaths = lines.map(({ spec, profile: own }) => {
    const path: Point2[] = []
    for (let below = 0; below <= frame.upper; below += 50) path.push(frame.toMap(spec.across, below))
    // From the shelf the bowl gathers every line: straight across the glades to the hut.
    const [fromX, fromZ] = path[path.length - 1]
    const steps = Math.ceil(Math.hypot(hut[0] - fromX, hut[1] - fromZ) / 50)
    for (let i = 1; i <= steps; i++) path.push([fromX + ((hut[0] - fromX) * i) / steps, fromZ + ((hut[1] - fromZ) * i) / steps])
    return {
      id: spec.id,
      name: spec.name,
      line: path.map(([x, z]) => [round(x), round(z)] as Point2),
      stretches: own.bands.filter((band) => band.to <= frame.upper).map((band) => ({ from: band.from, to: band.to, pitchDeg: round(band.pitchDeg) })),
    }
  })
  const hits = design.hits.map((hit) => ({
    name: hit.name,
    features: hit.features,
    // The line the features sit on: it starts above the hit so the first one lands on the spot.
    line: [frame.toMap(hit.across, hit.below - 32), frame.toMap(hit.across, hit.below + 20), frame.toMap(hit.across, hit.below + 80), frame.toMap(hit.across, hit.below + 150)].map(([x, z]) => [round(x), round(z)] as Point2),
  }))
  const summitHeight = sample(...frame.toMap(0, 0))
  const features: MountainFeatures = {
    version: 1,
    name: design.name,
    seed,
    originElevation: design.originElevation,
    mainLine: Array.from({ length: Math.floor(design.depth / 50) + 1 }, (_, i) => [round(frame.axisAt(i * 50)), i * 50] as Point2),
    zones: profile.bands.filter((band) => band.id).map((band) => ({ ...band, pitchDeg: round(band.pitchDeg), fromZ: design.ridgeZ + band.from, toZ: design.ridgeZ + band.to })),
    dropPoints: design.dropPoints.map((point) => {
      const [x, z] = frame.toMap(point.across, point.below)
      return { id: point.id, name: point.name, x: round(x), z: round(z), heading: 0, hidden: Boolean(point.hidden) }
    }),
    drops: [...placedDrops, ...foundLips],
    lines: linePaths,
    hits,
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
