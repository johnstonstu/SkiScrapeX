import * as THREE from 'three'
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'

/**
 * A small workshop for models written in code. Every part goes into one
 * geometry with vertex colours, so an object is one draw call however many
 * pieces it has. Each vertex also carries `surface`:
 * x: how much of the instance colour it takes (a jacket or car paint is 1, a tyre 0);
 * y: gloss, 0 matt to 1 polished.
 */
export type P3 = [number, number, number]
export interface Finish {
  /** Share of the instance colour, 0..1. */
  tint?: number
  /** 0 matt, 1 polished. */
  gloss?: number
  /** Angle (radians) under which neighbouring faces shade as one curve. */
  crease?: number
}
export interface Placed extends Finish {
  /** Turn about X, then Y, then Z, before moving into place. */
  turn?: P3
}

const UP = new THREE.Vector3(0, 1, 0)

export class ModelKit {
  private parts: THREE.BufferGeometry[] = []

  /** Take any geometry, paint it and add it. The kit owns it from here. */
  add(geometry: THREE.BufferGeometry, colour: THREE.ColorRepresentation, finish: Finish = {}): this {
    let g = geometry.index ? geometry.toNonIndexed() : geometry
    if (g !== geometry) geometry.dispose()
    for (const name of Object.keys(g.attributes)) if (name !== 'position') g.deleteAttribute(name)
    g = toCreasedNormals(g, finish.crease ?? 0.7)
    const n = g.getAttribute('position').count
    const c = new THREE.Color(colour)
    const colours = new Float32Array(n * 3)
    const surface = new Float32Array(n * 2)
    for (let i = 0; i < n; i++) {
      c.toArray(colours, i * 3)
      surface[i * 2] = finish.tint ?? 0
      surface[i * 2 + 1] = finish.gloss ?? 0
    }
    g.setAttribute('color', new THREE.BufferAttribute(colours, 3))
    g.setAttribute('surface', new THREE.BufferAttribute(surface, 2))
    this.parts.push(g)
    return this
  }

  /** A box whose edges are cut back by `bevel` metres (0 keeps them sharp). */
  box(colour: THREE.ColorRepresentation, size: P3, at: P3, bevel = 0, o: Placed = {}): this {
    const g = bevel > 0 ? bevelledBox(...size, Math.min(bevel, ...size.map((s) => s * 0.49))) : new THREE.BoxGeometry(...size)
    if (o.turn) g.rotateX(o.turn[0]).rotateY(o.turn[1]).rotateZ(o.turn[2])
    return this.add(g.translate(...at), colour, { crease: 0.2, ...o })
  }

  /** A round bar or cone between two points. */
  bar(colour: THREE.ColorRepresentation, from: P3, to: P3, r0: number, r1 = r0, sides = 8, o: Finish & { open?: boolean } = {}): this {
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to)
    const length = a.distanceTo(b)
    const g = new THREE.CylinderGeometry(r1, r0, length, sides, 1, o.open)
    g.translate(0, length / 2, 0)
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, b.sub(a).normalize()))
    return this.add(g.translate(...from), colour, { crease: Math.PI / Math.min(sides, 8) + 0.35, ...o })
  }

  /** A pipe bent along points, its radius changing along them if `radii` is given. */
  pipe(colour: THREE.ColorRepresentation, points: P3[], radius: number | number[], sides = 8, steps = points.length * 3, o: Finish & { closed?: boolean; tension?: number; flat?: number } = {}): this {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), o.closed ?? false, 'catmullrom', o.tension ?? 0.35)
    const frames = curve.computeFrenetFrames(steps, o.closed ?? false)
    const rings: P3[][] = []
    const at = new THREE.Vector3()
    for (let i = 0; i <= steps; i++) {
      const t = i / steps
      curve.getPoint(t, at)
      // getPoint runs evenly over the control points, so radii line up with them.
      const f = Array.isArray(radius) ? t * (radius.length - 1) : 0
      const k = Math.min(Math.floor(f), Array.isArray(radius) ? radius.length - 2 : 0)
      const r = Array.isArray(radius) ? THREE.MathUtils.lerp(radius[k], radius[k + 1], f - k) : radius
      const N = frames.normals[i], B = frames.binormals[i]
      const ring: P3[] = []
      for (let s = 0; s < sides; s++) {
        const a = (s / sides) * Math.PI * 2
        const c = Math.cos(a) * r, d = Math.sin(a) * r * (o.flat ?? 1)
        ring.push([at.x + N.x * c + B.x * d, at.y + N.y * c + B.y * d, at.z + N.z * c + B.z * d])
      }
      rings.push(ring)
    }
    return this.loft(colour, rings, { crease: 1.1, ...o, caps: !o.closed })
  }

  /** Skin over a run of outlines with the same number of points. `caps` closes both ends. */
  loft(colour: THREE.ColorRepresentation, rings: P3[][], o: Finish & { caps?: boolean | 'start' | 'end'; open?: boolean; flip?: boolean } = {}): this {
    const n = rings[0].length
    const v: number[] = []
    const tri = (a: P3, b: P3, c: P3) => (o.flip ? v.push(...a, ...c, ...b) : v.push(...a, ...b, ...c))
    for (let r = 0; r + 1 < rings.length; r++) {
      for (let i = 0; i < (o.open ? n - 1 : n); i++) {
        const j = (i + 1) % n
        const a = rings[r][i], b = rings[r][j], c = rings[r + 1][j], d = rings[r + 1][i]
        tri(a, b, c)
        tri(a, c, d)
      }
    }
    const cap = (ring: P3[], reverse: boolean) => {
      const m: P3 = [0, 0, 0]
      for (const p of ring) for (let k = 0; k < 3; k++) m[k] += p[k] / n
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n
        if (reverse) tri(m, ring[j], ring[i])
        else tri(m, ring[i], ring[j])
      }
    }
    if (o.caps && o.caps !== 'end') cap(rings[0], true)
    if (o.caps && o.caps !== 'start') cap(rings[rings.length - 1], false)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3))
    return this.add(g, colour, o)
  }

  /** A single flat face, wound counter-clockwise as seen. */
  face(colour: THREE.ColorRepresentation, points: P3[], o: Finish = {}): this {
    const v: number[] = []
    for (let i = 1; i + 1 < points.length; i++) v.push(...points[0], ...points[i], ...points[i + 1])
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3))
    return this.add(g, colour, o)
  }

  /**
   * One geometry, ready to instance or place. `shade` may darken each vertex
   * (1 leaves it alone): the crevices and undersides a lamp would not reach.
   */
  build(shade?: (p: THREE.Vector3, n: THREE.Vector3) => number): THREE.BufferGeometry {
    const merged = mergeGeometries(this.parts)
    for (const part of this.parts) part.dispose()
    this.parts = []
    if (!merged) throw new Error('A model part does not match the others')
    if (shade) {
      const p = merged.getAttribute('position'), n = merged.getAttribute('normal'), c = merged.getAttribute('color')
      const at = new THREE.Vector3(), normal = new THREE.Vector3()
      for (let i = 0; i < p.count; i++) {
        const k = shade(at.fromBufferAttribute(p, i), normal.fromBufferAttribute(n, i))
        c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k)
      }
    }
    merged.computeBoundingSphere()
    return merged
  }
}

/** A box with flat 45 degree edges: 44 triangles, and its edges catch the light. */
function bevelledBox(w: number, h: number, d: number, b: number): THREE.BufferGeometry {
  const X = w / 2, Y = h / 2, Z = d / 2
  // Four outlines, bottom to top, each an octagon in plan.
  const ring = (inset: number, y: number): P3[] => {
    const x = X - inset, z = Z - inset
    return [
      [x - b, y, z], [x, y, z - b], [x, y, -z + b], [x - b, y, -z],
      [-x + b, y, -z], [-x, y, -z + b], [-x, y, z - b], [-x + b, y, z],
    ]
  }
  const rings = [ring(b * 0.999, -Y), ring(0, -Y + b), ring(0, Y - b), ring(b * 0.999, Y)]
  const v: number[] = []
  for (let r = 0; r < 3; r++) {
    for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8
      v.push(...rings[r][i], ...rings[r][j], ...rings[r + 1][j], ...rings[r][i], ...rings[r + 1][j], ...rings[r + 1][i])
    }
  }
  for (let i = 1; i < 7; i++) {
    v.push(...rings[0][0], ...rings[0][i + 1], ...rings[0][i])
    v.push(...rings[3][0], ...rings[3][i], ...rings[3][i + 1])
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3))
  return g
}

/** An outline in the XZ plane at height y: a rectangle with rounded corners, `n` points a corner. */
export function roundRect(halfX: number, z0: number, z1: number, y: number, radius: number, n = 3, x = 0): P3[] {
  const r = Math.min(radius, halfX * 0.98, (z1 - z0) * 0.49)
  const out: P3[] = []
  const corner = (cx: number, cz: number, from: number) => {
    for (let i = 0; i < n; i++) {
      const a = from + (i / (n - 1)) * (Math.PI / 2)
      out.push([x + cx + Math.sin(a) * r, y, cz + Math.cos(a) * r])
    }
  }
  corner(halfX - r, z1 - r, 0)
  corner(halfX - r, z0 + r, Math.PI / 2)
  corner(-halfX + r, z0 + r, Math.PI)
  corner(-halfX + r, z1 - r, Math.PI * 1.5)
  return out
}

/** An oval outline in the XZ plane, for limbs and torsos. `square` above 1 fills out the corners. */
export function oval(rx: number, rz: number, y: number, n: number, x = 0, z = 0, square = 1): P3[] {
  const out: P3[] = []
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2
    const s = Math.sin(a), c = Math.cos(a)
    const k = (v: number) => Math.sign(v) * Math.abs(v) ** (1 / square)
    out.push([x + k(s) * rx, y, z + k(c) * rz])
  }
  return out
}

/**
 * The material for kit models. Instance colours reach only the parts that ask
 * for them, and gloss varies across one mesh, so nothing needs splitting up.
 */
export function modelMaterial(o: { roughness?: number; polish?: number; metalness?: number } = {}): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: o.roughness ?? 0.85, metalness: o.metalness ?? 0 })
  const polish = (o.polish ?? 0.18).toFixed(3)
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 surface;\nvarying float vGloss;')
      .replace('#include <color_vertex>', `#include <color_vertex>
        vGloss = surface.y;
        #ifdef USE_INSTANCING_COLOR
          vColor.rgb = color * mix(vec3(1.0), instanceColor.rgb, surface.x);
        #endif`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGloss;')
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, ${polish}, clamp(vGloss, 0.0, 1.0));`)
  }
  material.customProgramCacheKey = () => `model-kit-${polish}`
  return material
}
