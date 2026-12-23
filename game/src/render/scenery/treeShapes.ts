import * as THREE from 'three'

/**
 * Low-poly tree shapes, unit height, base at y = 0, vertex coloured. Indexed
 * by `Species` in world/forest.ts: spruce, fir, pine, snag, krummholz, ghost.
 */
export function treeShapes(): THREE.BufferGeometry[] {
  return [spruce(), fir(), pine(), snag(), krummholz(), ghost()]
}

/** Close-range trees on Low keep their trunk and species silhouette with fewer branches. */
export function compactTreeShapes(): THREE.BufferGeometry[] {
  return [
    compactConifer(0.2, 0.19, 4, 0.7),
    compactConifer(0.17, 0.11, 5, 0.88),
    compactConifer(0.56, 0.11, 3, 0.35),
    snag(),
    compactConifer(0.11, 0.27, 3, 0.78),
    compactConifer(0.13, 0.18, 4, 1),
  ]
}

/** One distant stand-in for every species: stacked cones (`tiers` of them, 3 by default). */
export function distantTree(tiers = 3, trunk = false): THREE.BufferGeometry {
  const b = new Builder()
  // A pale tip and a shaded skirt keep the same light direction as the near boughs.
  const needles = new THREE.Color('#41695f')
  const snow = new THREE.Color('#dae9f1')
  if (trunk) b.trunk(0.016, 0.008, 0, 0.26, BARK, 4)
  for (let tier = 0; tier < tiers; tier++) {
    const t = tier / tiers
    const y = tiers === 1 ? 0.12 : 0.18 + t * 0.8
    const r = 0.18 * (1 - t * 0.94)
    const top = tiers === 1 ? 1 : Math.min(1, y + 0.8 / tiers + 0.13)
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + tier * 2.4
      const s = Math.PI / 4
      const skirt = (angle: number) => b.p(angle, r, y + r * 0.12 * Math.sin(3 * angle))
      b.tri(b.p(0, 0, top), skirt(a + s), skirt(a - s), snow, needles, FROST)
    }
  }
  return b.build()
}

const NEEDLES = new THREE.Color('#294d42')
const TIPS = new THREE.Color('#487260')
const BARK = new THREE.Color('#58483d')
const PINE_BARK = new THREE.Color('#7a5a44')
const SNAG_BARK = new THREE.Color('#9a958c')
const SNOW = new THREE.Color('#dcecf9')
const RIME = new THREE.Color('#fffaf1')
const FROST = new THREE.Color('#879e9d')
const SNOW_SHADE = new THREE.Color('#94b6d5')
const ICE_EDGE = new THREE.Color('#c6dded')
const INNER_NEEDLES = new THREE.Color('#264746')
const FROZEN_TIPS = new THREE.Color('#719394')
const UNDER_SNOW = new THREE.Color('#7697ae')

function compactConifer(base: number, width: number, tiers: number, snowiness: number): THREE.BufferGeometry {
  const b = new Builder()
  b.trunk(0.016, 0.007, 0, base + 0.15, BARK, 4)
  for (let tier = 0; tier < tiers; tier++) {
    const blend = tier / tiers
    const y = base + blend * (0.93 - base)
    const radius = width * (1 - blend * 0.88)
    const top = Math.min(1, y + (1 - base) / tiers + 0.12)
    b.whorl(y, radius, 5, top, tier * 1.87, snowiness, undefined, true)
  }
  return b.build()
}

class Builder {
  vertices: number[] = []
  colors: number[] = []
  rounded = new Map<number, THREE.Vector3>()
  p(angle: number, radius: number, y: number, ox = 0, oz = 0) {
    return new THREE.Vector3(Math.cos(angle) * radius + ox, y, Math.sin(angle) * radius + oz)
  }
  tri(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, ca: THREE.Color, cb = ca, cc = ca) {
    for (const [v, col] of [[a, ca], [b, cb], [c, cc]] as const) {
      this.vertices.push(v.x, v.y, v.z)
      this.colors.push(col.r, col.g, col.b)
    }
  }
  trunk(r0: number, r1: number, y0: number, y1: number, color: THREE.Color, sides = 5, ox = 0, oz = 0, lean = 0) {
    for (let i = 0; i < sides; i++) {
      const a = (i * Math.PI * 2) / sides
      const b = ((i + 1) * Math.PI * 2) / sides
      const top = (ang: number) => this.p(ang, r1, y1, ox + lean, oz)
      this.tri(this.p(a, r0, y0, ox, oz), top(a), this.p(b, r0, y0, ox, oz), color)
      this.tri(this.p(b, r0, y0, ox, oz), top(a), top(b), color)
    }
  }
  /** A whorl of drooping, snow-topped branches. `snowiness` 0..1. */
  whorl(y: number, radius: number, branches: number, crownY: number, twist: number, snowiness: number, only?: (a: number) => boolean, compact = false) {
    // A slightly wandering leader breaks the straight stack of cones. Keep
    // one centre shared by all lobes, including the snowy side of each seam.
    const crown = this.p(twist + 0.8, radius * 0.075, crownY)
    for (let i = 0; i < branches; i++) {
      const a = (i * Math.PI * 2) / branches + twist
      if (only && !only(a)) continue
      const spread = Math.PI / branches
      const length = radius * (0.93 + 0.12 * Math.sin(2.7 * i + twist * 3))
      // Loaded outer twigs bend below the shelf. Keep the snow lip proportional
      // to the bough so short upper branches still taper into the leader.
      const load = THREE.MathUtils.clamp(snowiness + 0.28 * Math.sin(2.2 * i + 3.1 * twist) + 0.1 * Math.cos(a), 0, 1)
      const tip = this.p(a + 0.09 * Math.cos(a * 3), length, y - length * (0.12 + 0.26 * load))
      const shelf = Math.min(length * 0.25, (crownY - y) * 0.34)
      const lip = this.p(a, length * (0.53 + 0.41 * load), y + shelf * (1 - 1.14 * load))
      // Neighbouring shelves meet at the same seam, even on Low.
      // Compact boughs part a little more at the seams, nearer to the separate boughs of the full shapes.
      const seam = (angle: number) => this.p(angle, radius * ((compact ? 0.63 : 0.7) + 0.055 * Math.cos(angle * 3)),
        y + (compact ? (crownY - y) * 0.13 : 0) + radius * (0.11 + 0.085 * Math.cos(angle * 3 + twist)))
      const left = seam(a - spread), right = seam(a + spread)
      // Frost thins continuously toward a bare branch. Hard thresholds here
      // used to split the crown into large alternating green and white wedges.
      const cap = TIPS.clone().lerp(FROST, THREE.MathUtils.smoothstep(load, 0.07, 0.36))
        .lerp(SNOW, THREE.MathUtils.smoothstep(load, 0.25, 0.65))
        .lerp(RIME, THREE.MathUtils.smoothstep(load, 0.64, 0.95))
      const root = FROZEN_TIPS.clone().lerp(SNOW_SHADE, THREE.MathUtils.smoothstep(load, 0.1, 0.6))
      const fringe = load > 0.65 ? ICE_EDGE : TIPS
      const first = this.vertices.length / 3
      // On Low the two cap faces and underside meet at the same tip.
      // A separate lip left an open triangle visible from underneath.
      if (compact) lip.copy(tip)
      if (!compact && load > 0.72 && radius > 0.055) {
        // Convex snow pillows taper into the blue underside at the tips.
        const ridge = this.p(a, length * 0.61, y + Math.min((crownY-y)*0.64, length*0.48))
        this.tri(crown, right, ridge, root, SNOW, cap)
        this.tri(crown, ridge, left, root, cap, ICE_EDGE)
        this.tri(ridge, right, lip, cap, SNOW, ICE_EDGE)
        this.tri(ridge, lip, left, cap, ICE_EDGE, SNOW)
      } else {
        this.tri(crown, right, lip, root, cap, cap)
        this.tri(crown, lip, left, root, cap, cap)
      }
      // Blend normals across the upper snow only. Keep the sharp rim where
      // it overhangs the darker skirt. No extra vertices or shader work.
      for (let k = first; k < this.vertices.length / 3; k++) {
        const x = this.vertices[k * 3], z = this.vertices[k * 3 + 2]
        const height = (this.vertices[k * 3 + 1] - y) / (crownY - y)
        // Compact: turn each half of the bough toward its own side, so the boughs read apart.
        if (compact) {
          const corner = (k - first) % 3
          if (corner === 1 && k - first < 3) { this.colors[k * 3] *= 0.72; this.colors[k * 3 + 1] *= 0.8; this.colors[k * 3 + 2] *= 0.86 }
          if (corner === 2 && k - first >= 3) { this.colors[k * 3] *= 0.72; this.colors[k * 3 + 1] *= 0.8; this.colors[k * 3 + 2] *= 0.86 }
        }
        this.rounded.set(k, new THREE.Vector3(x / radius, 0.48 + Math.max(0, height), z / radius).normalize())
      }
      const underside = load > 0.65 ? UNDER_SNOW : FROZEN_TIPS
      if (compact) {
        this.tri(left, tip, right, INNER_NEEDLES, underside, NEEDLES)
        continue
      }
      this.tri(left, lip, tip, NEEDLES, fringe, underside)
      this.tri(lip, right, tip, fringe, INNER_NEEDLES, underside)
      this.tri(left, tip, right, INNER_NEEDLES, load > 0.8 ? FROZEN_TIPS : TIPS, INNER_NEEDLES)
    }
  }
  /**
   * One bough reaching out from the trunk at angle `a`: a forked spray of needles
   * (4 triangles) with a pillow of snow lying along it (4 more). It leaves the
   * trunk at height `y`, and the snow it carries (`load` 0..1) bends it down;
   * `hang` is how far the tip drops, in lengths.
   */
  bough(a: number, y: number, length: number, width: number, load: number, ox = 0, oz = 0, hang = 0.41) {
    const cos = Math.cos(a), sin = Math.sin(a)
    const at = (u: number, v: number, h: number) =>
      new THREE.Vector3(ox + cos * u * length - sin * v * width, y + h * length, oz + sin * u * length + cos * v * width)
    const sag = hang * (0.5 + load)
    // The needles: root, a twig forking off each side, and the drooping tip.
    const root = at(0.02, 0, 0.12 + sag * 0.3)
    const twig = [at(0.62, -0.62, -sag * 0.72), at(0.62, 0.62, -sag * 0.72)]
    const fork = [at(0.7, -0.22, -sag * 0.52), at(0.7, 0.22, -sag * 0.52)]
    const tip = at(1.02, 0, -sag * 1.12)
    const end = TIPS.clone().lerp(FROZEN_TIPS, load)
    const first = this.vertices.length / 3
    this.tri(root, fork[0], twig[0], INNER_NEEDLES, NEEDLES, end)
    this.tri(root, tip, fork[0], INNER_NEEDLES, end, NEEDLES)
    this.tri(root, fork[1], tip, INNER_NEEDLES, NEEDLES, end)
    this.tri(root, twig[1], fork[1], INNER_NEEDLES, end, NEEDLES)
    for (let k = first; k < first + 12; k++) this.rounded.set(k, new THREE.Vector3(cos * 0.5, 0.85, sin * 0.5).normalize())
    // The snow, thickest a little past half way and thinning to the tip and edges.
    const depth = 0.05 + 0.13 * load
    const back = at(0.1, 0, 0.15 + sag * 0.3)
    const edge = [at(0.56, -0.47, -sag * 0.5), at(0.56, 0.47, -sag * 0.5)]
    const ridge = at(0.6, 0, depth - sag * 0.26)
    const nose = at(0.95, 0, -sag * 0.9)
    const deep = SNOW.clone().lerp(RIME, load)
    const rim = FROST.clone().lerp(ICE_EDGE, THREE.MathUtils.smoothstep(load, 0.15, 0.6))
    const inner = FROZEN_TIPS.clone().lerp(SNOW_SHADE, THREE.MathUtils.smoothstep(load, 0.1, 0.6))
    const tilt = (side: number, out: number, up: number) =>
      new THREE.Vector3(cos * out - sin * side, up, sin * out + cos * side).normalize()
    const lay = (points: [THREE.Vector3, THREE.Color, THREE.Vector3][]) => {
      const start = this.vertices.length / 3
      this.tri(points[0][0], points[1][0], points[2][0], points[0][1], points[1][1], points[2][1])
      points.forEach(([, , normal], k) => this.rounded.set(start + k, normal))
    }
    const B: [THREE.Vector3, THREE.Color, THREE.Vector3] = [back, inner, tilt(0, 0.1, 1)]
    const L: typeof B = [edge[0], rim, tilt(-0.8, 0.4, 0.6)]
    const R: typeof B = [edge[1], rim, tilt(0.8, 0.4, 0.6)]
    const M: typeof B = [ridge, deep, tilt(0, 0.25, 1)]
    const N: typeof B = [nose, rim, tilt(0, 1, 0.6)]
    lay([B, M, L])
    lay([B, R, M])
    lay([M, N, L])
    lay([M, R, N])
  }
  /** The shaded middle of a crown, so nobody sees daylight through the boughs. */
  core(y0: number, y1: number, radius: number, sides = 5, ox = 0, oz = 0) {
    for (let i = 0; i < sides; i++) {
      const a = (i * Math.PI * 2) / sides
      const b = ((i + 1) * Math.PI * 2) / sides
      this.tri(this.p(0, 0, y1, ox, oz), this.p(b, radius, y0, ox, oz), this.p(a, radius, y0, ox, oz), NEEDLES, INNER_NEEDLES, INNER_NEEDLES)
    }
  }
  /** The frosted leader at the very top. */
  leader(y0: number, y1: number, radius: number, ox = 0, oz = 0) {
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2
      this.tri(this.p(0, 0, y1, ox, oz), this.p(a + Math.PI / 2, radius, y0, ox, oz), this.p(a, radius, y0, ox, oz), RIME, ICE_EDGE, FROST)
    }
  }
  /**
   * A crown of boughs. Each row holds `rows[i]` of them, set in the gaps of the
   * row below and at slightly different heights and lengths, so the outline is
   * ragged and no row reads as a cone. `half(t)` is the half width at height t.
   */
  crown(from: number, to: number, rows: number[], half: (t: number) => number, load: number, seed: number) {
    let turn = seed
    rows.forEach((count, row) => {
      const t = row / rows.length
      for (let i = 0; i < count; i++) {
        const wander = Math.sin(seed * 13.7 + row * 4.1 + i * 2.9)
        const other = Math.sin(seed * 5.3 + row * 7.7 + i * 5.1)
        const a = turn + ((i + 0.16 * other) * Math.PI * 2) / count
        const y = from + (t + (0.36 * wander) / rows.length) * (to - from)
        const length = half(t) * (1 + 0.15 * other)
        const width = Math.min(length * 1.15, ((Math.PI * 2 * length) / count) * 0.98)
        // Boughs higher up are shorter and hang steeper, so each row still reaches the one below.
        const hang = THREE.MathUtils.clamp(((to - from) / rows.length) * 0.95 / length, 0.45, 1.5)
        this.bough(a, y + length * hang * 0.62, length, width, THREE.MathUtils.clamp(load + 0.22 * wander, 0.05, 1), 0, 0, hang)
      }
      turn += Math.PI / count + 0.35
    })
  }
  /** Rough blob (low icosahedron-like) for rime and pine tufts. */
  blob(cx: number, cy: number, cz: number, rx: number, ry: number, top: THREE.Color, bottom: THREE.Color, seed: number) {
    const ring = 6
    const pts: THREE.Vector3[] = []
    for (let i = 0; i < ring; i++) {
      const a = (i * Math.PI * 2) / ring + seed
      const k = 1 + 0.18 * Math.sin(seed * 7 + i * 2.3)
      pts.push(new THREE.Vector3(cx + Math.cos(a) * rx * k, cy, cz + Math.sin(a) * rx * k))
    }
    const up = new THREE.Vector3(cx, cy + ry, cz)
    const down = new THREE.Vector3(cx, cy - ry * 0.55, cz)
    for (let i = 0; i < ring; i++) {
      const a = pts[i]
      const b = pts[(i + 1) % ring]
      // Smooth the packed snow around its own centre, keeping a darker overhang.
      const normal = (p: THREE.Vector3, lift: number) =>
        new THREE.Vector3((p.x-cx)/rx, lift, (p.z-cz)/rx).normalize()
      const first = this.vertices.length / 3
      this.tri(up, b, a, RIME, top === RIME ? ICE_EDGE : top, top)
      this.tri(down, a, b, bottom === SNOW ? SNOW_SHADE : bottom, bottom, bottom)
      this.rounded.set(first, new THREE.Vector3(0, 1, 0))
      this.rounded.set(first+1, normal(b, 0.25))
      this.rounded.set(first+2, normal(a, 0.25))
      this.rounded.set(first+3, new THREE.Vector3(0, -1, 0))
      this.rounded.set(first+4, normal(a, -0.25))
      this.rounded.set(first+5, normal(b, -0.25))
    }
  }
  build() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.vertices, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3))
    g.computeVertexNormals()
    const normals = g.getAttribute('normal')
    this.rounded.forEach((v, i) => normals.setXYZ(i, v.x, v.y, v.z))
    return g
  }
}

/** Engelmann spruce: broad, layered, moderately snowy. */
function spruce() {
  const b = new Builder()
  b.trunk(0.012, 0.008, 0, 0.35, BARK)
  b.core(0.17, 0.95, 0.06)
  b.crown(0.16, 0.96, [7, 6, 5, 5, 4, 3], (t) => 0.19 * (1 - t * 0.8), 0.6, 0.4)
  b.leader(0.9, 1, 0.016)
  return b.build()
}

/** Subalpine fir: a narrow spire with many short, snow-loaded tiers. */
function fir() {
  const b = new Builder()
  b.trunk(0.01, 0.007, 0, 0.25, BARK)
  b.core(0.09, 0.95, 0.045)
  b.crown(0.09, 0.96, [6, 6, 5, 5, 5, 4, 4, 3], (t) => 0.122 * (1 - t * 0.78), 0.82, 1.3)
  b.leader(0.91, 1, 0.014)
  return b.build()
}

/** Lodgepole pine: tall bare trunk, a few dead stubs, tufted crown in the top third. */
function pine() {
  const b = new Builder()
  b.trunk(0.009, 0.004, 0, 0.92, PINE_BARK, 6)
  for (let i = 0; i < 5; i++) {
    const a = i * 2.1
    const y = 0.25 + i * 0.07
    b.tri(b.p(a, 0.006, y), b.p(a, 0.05, y - 0.02), b.p(a + 0.3, 0.006, y + 0.02), SNAG_BARK)
  }
  // The first live boughs grow high on the trunk, in loose tufts with sky between them.
  b.core(0.6, 0.97, 0.022, 4)
  b.crown(0.57, 0.95, [4, 4, 3, 2], (t) => 0.115 * (1 - t * 0.52), 0.45, 2.2)
  b.leader(0.9, 1, 0.022)
  return b.build()
}

/** Standing dead snag: grey trunk, broken top, stubby branches holding a little snow. */
function snag() {
  const b = new Builder()
  b.trunk(0.012, 0.004, 0, 0.82, SNAG_BARK, 5, 0, 0, 0.015)
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4
    const y = 0.3 + i * 0.055
    const len = 0.09 * (1 - i / 12)
    const base = b.p(a, 0.007, y)
    const tip = b.p(a, len, y - 0.01)
    b.tri(base, tip, b.p(a + 0.5, 0.007, y + 0.015), SNAG_BARK)
    b.tri(base, b.p(a, len * 0.8, y + 0.005), tip, SNOW)
  }
  return b.build()
}

/** Krummholz: low, wide and wind-flagged, branches only on the leeward side up high. */
function krummholz() {
  const b = new Builder()
  b.trunk(0.03, 0.02, 0, 0.3, BARK, 5, 0, 0, 0.03)
  b.core(0.06, 0.9, 0.15, 5, 0.03)
  const rows = [8, 7, 5, 4, 3]
  rows.forEach((count, row) => {
    const t = row / rows.length
    for (let i = 0; i < count; i++) {
      // The skirt goes all the way round under the snow; above it the wind has left one side.
      const spread = row < 2 ? Math.PI * 2 : Math.PI * 1.15
      const a = row < 2 ? (i / count) * spread + row * 0.4 : (count > 1 ? i / (count - 1) - 0.5 : 0) * spread
      const wander = Math.sin(row * 4.3 + i * 2.7)
      const length = 0.35 * (1 - t * 0.55) * (1 + 0.14 * wander)
      b.bough(a, 0.17 + t * 0.72 + 0.04 * wander + length * 0.22, length, length * 0.82, 0.8 + 0.15 * wander, 0.03)
    }
  })
  b.leader(0.84, 1, 0.05, 0.03)
  return b.build()
}

/** Snow ghost: a fir buried in rime, a stack of white lumps. */
function ghost() {
  const b = new Builder()
  // Overlapping, lopsided lumps that taper to a crooked tip.
  const lumps = 13
  for (let i = 0; i < lumps; i++) {
    const t = i / lumps
    const y = 0.08 + t * 0.84
    const r = 0.15 * (1 - t * 0.78) * (0.85 + 0.3 * Math.abs(Math.sin(i * 1.7)))
    const lean = 0.03 * t * t
    for (let j = 0; j < (t < 0.6 ? 2 : 1); j++) {
      const a = i * 2.3 + j * 3.1
      const off = j ? r * 0.45 : 0.015
      b.blob(Math.cos(a) * off + lean, y + j * 0.03, Math.sin(a) * off, r * (j ? 0.7 : 1), 0.11 * (1 - t * 0.35), RIME, SNOW, i * 1.3 + j)
    }
  }
  // A few dark needles showing through near the bottom.
  b.whorl(0.1, 0.14, 5, 0.2, 0.7, 1)
  return b.build()
}
