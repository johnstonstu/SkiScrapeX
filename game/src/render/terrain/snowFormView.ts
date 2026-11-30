import * as THREE from 'three'
import { backEdgeAt, faceHeight, lipBackAt, outcropTop, topHeight, type Outcrop } from '../../world/cliffs'

/**
 * Snow steps: wind lips, cornices, rollers, pillows and the natural lips and
 * kickers, drawn as drifts of the same snow as the hill around them instead of
 * grey blocks (Stu's backcountry, 2026-11-30: lips "are still grey blocks").
 *
 * The physics is unchanged: a block whose top you ride and whose lip drops
 * straight down (world/cliffs.ts). The drawing follows that top exactly, then
 * rolls over the lip and falls away as a steep rounded face that flares into
 * the landing, and its sides fall away into the snow the same way. Every
 * visual surface outside the block is under the line a rider leaves the lip
 * on, so nobody is drawn inside the snow they are flying over.
 *
 * One smooth-shaded mesh for all of them, drawn with the terrain's own snow
 * material (light, sparkle, wind crust, fog and shadows match the slope), with
 * rock-on-steeps turned off so a 70 degree face stays snow.
 */

/** Feel/look numbers, first guesses (2026-11-30), not tuned by eye on a real screen yet. */
export const SNOW_FORM = {
  /** Face run-out beyond the lip, as a share of the face height (smaller is steeper). 0.6 is about 68 degrees at its steepest. */
  faceReach: 0.6,
  /** Least face run-out, metres. */
  faceReachMin: 0.8,
  /** Side fall-off: metres plus a share of the face height at the end of the lip. */
  sideReach: 1.2,
  sideReachPerHeight: 0.7,
  /** Edges where the drift meets the hill sink this far, so they never z-fight the terrain. */
  bury: 0.15,
  /** The buried outer ring is this far out from the last raised vertices, so it dives in at a few degrees and its normals match the hill. */
  edgeRun: 3,
  /** The drawn top sits this far above the physics top. */
  proud: 0.04,
  /** Face tint at its deepest, so a lip reads from above and below without shadows: cool and a little darker. */
  faceTint: [0.66, 0.75, 0.9] as const,
  /** The tint starts where the drift is this much steeper than the hill under it and is full by tintFull (radians). */
  tintFrom: 0.25,
  tintFull: 0.8,
  /** The face's ripple is smoothed over this many metres across (the lip itself keeps the physics shape). */
  faceSmooth: 1.5,
}

const smooth = (t: number) => {
  const s = Math.min(1, Math.max(0, t))
  return s * s * (3 - 2 * s)
}

export function createSnowFormView(outcrops: Outcrop[], heightAt: (x: number, z: number) => number, terrainMaterial: THREE.ShaderMaterial) {
  const positions: number[] = []
  const shades: number[] = []
  /** Vertices where the drift has met the hill: they take the hill's normal so the seam does not show. */
  const seams: number[] = []
  const indices: number[] = []

  for (const o of outcrops) {
    const half = o.width / 2
    const world = (across: number, back: number, y: number) => [o.x - o.dirZ * across - o.dirX * back, y, o.z + o.dirX * across - o.dirZ * back]
    const ground = (across: number, back: number) => {
      const [x, , z] = world(across, back, 0)
      const h = heightAt(x, z)
      return Number.isFinite(h) ? h : o.lipGround
    }
    if (o.round) {
      roundPillow(o, world, ground)
      continue
    }
    // Same lip and back edges as the physics footprint (outcropTop).
    const lipBack = (across: number) => {
      if (o.round) return lipBackAt(o, across)
      for (let b = -1; b <= o.depth; b += 0.1) {
        const [x, , z] = world(across, b, 0)
        if (outcropTop(o, x, z) !== null) return b
      }
      return 0
    }
    const backEdge = (across: number) => backEdgeAt(o, across)

    const edgeHeight = faceHeight(o, half)
    const sideReach = SNOW_FORM.sideReach + SNOW_FORM.sideReachPerHeight * edgeHeight
    const step = Math.min(3, Math.max(0.9, o.width / 40))
    const inner = Math.max(4, Math.round(o.width / step))
    const skirt = 3
    const us: number[] = []
    us.push(-half - sideReach - SNOW_FORM.edgeRun)
    for (let i = skirt; i >= 1; i--) us.push(-half - (sideReach * i) / skirt)
    for (let i = 0; i <= inner; i++) us.push(-half + (o.width * i) / inner)
    for (let i = 1; i <= skirt; i++) us.push(half + (sideReach * i) / skirt)
    us.push(half + sideReach + SNOW_FORM.edgeRun)

    const topRows = Math.max(3, Math.round(o.depth / 3))
    const faceRows = 7
    const rows = topRows + faceRows + 1
    const start = positions.length / 3
    for (const u of us) {
      const uc = Math.max(-half, Math.min(half, u))
      const side = Math.abs(u) > half ? 1 - smooth((Math.abs(u) - half) / sideReach) : 1
      const b0 = lipBack(uc)
      const b1 = backEdge(uc)
      const lipTop = topHeight(o, b0, uc)
      const lift0 = Math.max(0, lipTop - ground(uc, b0))
      // The face below the lip without the lip's short ripple, so it reads as one wall of snow, not flutes.
      let smoothLift = 0
      for (let k = -2; k <= 2; k++) {
        const a = Math.max(-half, Math.min(half, uc + (k * SNOW_FORM.faceSmooth) / 2))
        const ab = lipBack(a)
        smoothLift += Math.max(0, topHeight(o, ab, a) - ground(a, ab)) / 5
      }
      const reach = Math.max(SNOW_FORM.faceReachMin, SNOW_FORM.faceReach * faceHeight(o, uc))
      // The outer ring (back edge, outermost skirt column, last face row) sinks into the hill; the rest sits just proud.
      const outerColumn = u === us[0] || u === us[us.length - 1]
      const put = (b: number, lift: number, edge = false) => {
        shades.push(0)
        if (edge || outerColumn || lift * side < 0.05) seams.push(positions.length / 3)
        const g = ground(u, b)
        positions.push(...world(u, b, g + lift * side + (edge || outerColumn ? -SNOW_FORM.bury : SNOW_FORM.proud)))
      }
      // The top: back edge down to the lip, on the physics plane.
      for (let j = 0; j <= topRows; j++) {
        const b = b1 + ((b0 - b1) * j) / topRows
        put(b, Math.max(0, topHeight(o, b, uc) - ground(uc, b)), j === 0)
      }
      // The face: rounds over the lip, steepest halfway, flares into the landing.
      for (let k = 1; k <= faceRows; k++) {
        const s = (k / faceRows) ** 1.25
        const lift = lift0 + (smoothLift - lift0) * smooth(s * 3)
        put(b0 - s * reach, lift * (1 - smooth(s)))
      }
      put(b0 - reach - SNOW_FORM.edgeRun, 0, true)
    }
    for (let i = 0; i < us.length - 1; i++) {
      for (let r = 0; r < rows - 1; r++) {
        const a = start + i * rows + r
        const b = a + rows
        // Counter-clockwise from above: rows run downhill, columns run to the rider's right.
        indices.push(a, b, a + 1, b, b + 1, a + 1)
      }
    }
  }

  /**
   * A pillow: rings round its middle. The dome is the physics top out to the rim; past the rim
   * the snow falls away all round, steep where the rim stands proud (the downhill side) and
   * flush where the top meets the hill (uphill).
   */
  function roundPillow(o: Outcrop, world: (a: number, b: number, y: number) => number[], ground: (a: number, b: number) => number) {
    const half = o.width / 2
    const mid = o.depth / 2
    const segments = 28
    const top = [0, 0.3, 0.55, 0.75, 0.88, 0.96, 1]
    const face = [0.15, 0.35, 0.55, 0.75, 1]
    const rings = top.length + face.length + 1
    const start = positions.length / 3
    for (let j = 0; j < segments; j++) {
      const a = (j / segments) * Math.PI * 2
      const ca = Math.cos(a), sa = Math.sin(a)
      const rimU = half * ca, rimB = mid + mid * sa
      const rimLift = Math.max(0, topHeight(o, rimB, rimU) - ground(rimU, rimB))
      // Outward on the ellipse, metres.
      const nl = Math.hypot(ca / half, sa / mid) || 1
      const ou = ca / half / nl, ob = sa / mid / nl
      const reach = Math.max(SNOW_FORM.faceReachMin, SNOW_FORM.faceReach * rimLift)
      const put = (u: number, b: number, lift: number, edge: boolean) => {
        shades.push(0)
        if (edge || lift < 0.05) seams.push(positions.length / 3)
        positions.push(...world(u, b, ground(u, b) + lift + (edge ? -SNOW_FORM.bury : SNOW_FORM.proud)))
      }
      for (const t of top) {
        const u = rimU * t, b = mid + (rimB - mid) * t
        put(u, b, Math.max(0, topHeight(o, b, u) - ground(u, b)), false)
      }
      for (const f of face) put(rimU + ou * reach * f, rimB + ob * reach * f, rimLift * (1 - smooth(f)), false)
      put(rimU + ou * (reach + SNOW_FORM.edgeRun), rimB + ob * (reach + SNOW_FORM.edgeRun), 0, true)
    }
    for (let j = 0; j < segments; j++) {
      const k = (j + 1) % segments
      for (let r = 0; r < rings - 1; r++) {
        const a = start + j * rings + r
        const b = start + k * rings + r
        indices.push(a, b, a + 1, b, b + 1, a + 1)
      }
    }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const normal = geometry.getAttribute('normal') as THREE.BufferAttribute
  // Tint by how much steeper than the hill each point is: faces and sides read as walls of snow, the top as the slope.
  for (let v = 0; v < shades.length; v++) {
    const x = positions[v * 3], z = positions[v * 3 + 2]
    const hill = Math.hypot(heightAt(x - 1, z) - heightAt(x + 1, z), heightAt(x, z - 1) - heightAt(x, z + 1)) / 2
    const steeper = Math.acos(Math.min(1, normal.getY(v))) - Math.atan(Number.isFinite(hill) ? hill : 0)
    shades[v] = smooth((steeper - SNOW_FORM.tintFrom) / (SNOW_FORM.tintFull - SNOW_FORM.tintFrom))
  }
  for (const v of seams) shades[v] = 0
  geometry.setAttribute('aShade', new THREE.Float32BufferAttribute(shades, 1))
  for (const v of seams) {
    const x = positions[v * 3], z = positions[v * 3 + 2]
    const nx = heightAt(x - 1, z) - heightAt(x + 1, z)
    const nz = heightAt(x, z - 1) - heightAt(x, z + 1)
    const length = Math.hypot(nx, 2, nz)
    if (Number.isFinite(length)) normal.setXYZ(v, nx / length, 2 / length, nz / length)
  }
  geometry.computeBoundingSphere()
  // The terrain's snow with its uniforms shared (sun, fog, tracks follow along), rock on steeps off.
  const material = terrainMaterial.clone()
  material.uniforms = { ...terrainMaterial.uniforms, uSlopeRockEnabled: { value: 0 } }
  const [r, g, b] = SNOW_FORM.faceTint
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'attribute float aShade;\nvarying float vFormShade;\nvoid main() {\n  vFormShade = aShade;')
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'varying float vFormShade;\nvoid main() {')
      .replace('albedo = mix(albedo, rockCol, rockMix);', `albedo = mix(albedo, rockCol, rockMix);\n  albedo *= mix(vec3(1.0), vec3(${r.toFixed(3)}, ${g.toFixed(3)}, ${b.toFixed(3)}), vFormShade);`)
  }
  material.customProgramCacheKey = () => 'snow-forms'
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'snow-forms'
  mesh.castShadow = true
  mesh.receiveShadow = true
  return { mesh, triangles: indices.length / 3 }
}
