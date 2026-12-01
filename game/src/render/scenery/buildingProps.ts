import * as THREE from 'three'
import type { VillageProp } from '../../world/villageProps'
import { makeRandom } from '../../world/forest'
import { KIND, Shell, v3, type Attr4, type V3 } from './buildingShell'

/**
 * Props and wall lights drawn into a building cluster's dressed mesh (see
 * buildingView.ts): ski racks with skis and boards, benches, red picnic
 * tables, woodpiles, propane tanks, door lamps and café string lights. All of
 * it is plain boxes and a few cylinders with vertex colours, so a whole
 * village of props adds triangles but no draw calls.
 */
const SNOW = new THREE.Color('#eef3f7')
const WOOD = new THREE.Color('#6b4a32')
const WOOD_DARK = new THREE.Color('#4a3324')
const PAINT_RED = new THREE.Color('#a3352a')
const PAINT_RED_DARK = new THREE.Color('#7a271f')
const METAL = new THREE.Color('#3c4248')
const TANK = new THREE.Color('#e4e1d8')
const LOG_ENDS = new THREE.Color('#9a7550')
const BULB = new THREE.Color('#ffd49a')
const WIRE = new THREE.Color('#1d1a17')
const SNOWMAN = new THREE.Color('#f4f7fa')
const COAL = new THREE.Color('#1b1c1e')
const CARROT = new THREE.Color('#e5711d')
const TOQUE = new THREE.Color('#c0262d')
const SKIS = ['#d93a2b', '#1f5fbf', '#f2f2f0', '#18191b', '#f08a1c', '#7cc242', '#6b3fa0', '#14a3a8', '#e8c21e'].map((c) => new THREE.Color(c))

const GLOW: { face: Attr4; build: Attr4 } = { face: [KIND.glow, 0, 0, -1], build: [0, 0, 0, 0] }

/** Local frame of a prop: x along it, y up, z out from the wall it stands by. */
function frame(prop: VillageProp, ground: number) {
  const ax = v3(prop.axis[0], 0, prop.axis[1])
  const ay = v3(0, 1, 0)
  const az = v3(prop.facing[0], 0, prop.facing[1])
  const at = (x: number, y: number, z: number) => v3(prop.x + ax.x * x + az.x * z, ground + y, prop.z + ax.z * x + az.z * z)
  return { ax, ay, az, at }
}

export function addProp(shell: Shell, prop: VillageProp, ground: number) {
  const { ax, ay, az, at } = frame(prop, ground)
  const axes: [V3, V3, V3] = [ax, ay, az]
  const box = (x: number, y: number, z: number, hx: number, hy: number, hz: number, color: THREE.Color, top = color) =>
    shell.obox(at(x, y, z), axes, [hx, hy, hz], color, top)
  // A box leaning from `from` to `to` in the y-z plane (skis, table legs).
  const lean = (x: number, from: [number, number], to: [number, number], hx: number, hz: number, color: THREE.Color) => {
    const a = at(x, from[0], from[1])
    const b = at(x, to[0], to[1])
    const dir = new THREE.Vector3().subVectors(b, a)
    const length = dir.length()
    dir.divideScalar(length)
    const across = new THREE.Vector3().crossVectors(ax, dir).normalize()
    shell.obox(a.clone().add(b).multiplyScalar(0.5), [ax, dir, across], [hx, length / 2, hz], color)
  }
  const random = makeRandom(Math.floor(prop.seed * 2 ** 31) + 101)
  switch (prop.kind) {
    case 'rack': {
      for (const s of [-1, 1]) box(s * 1.28, 0.55, 0, 0.035, 0.55, 0.035, METAL)
      box(0, 1.05, 0, 1.32, 0.03, 0.03, METAL)
      box(0, 1.1, 0, 1.3, 0.025, 0.05, SNOW)
      box(0, 0.2, 0.1, 1.3, 0.03, 0.16, METAL, SNOW)
      // Skis in pairs and the odd snowboard, leaning on the front of the rail.
      for (let slot = -3; slot <= 3; slot++) {
        if (random() < 0.3) continue
        const x = slot * 0.36
        const colour = SKIS[Math.floor(random() * SKIS.length)]
        if (random() < 0.22) {
          lean(x, [0.04, 0.36], [1.55, -0.04], 0.14, 0.012, colour)
        } else {
          for (const side of [-1, 1]) lean(x + side * 0.055, [0.04, 0.34], [1.74, 0.0], 0.043, 0.012, colour)
        }
      }
      break
    }
    case 'bench': {
      box(0, 0.45, 0, 0.8, 0.025, 0.19, WOOD)
      box(0, 0.5, 0, 0.76, 0.035, 0.17, SNOW)
      box(0, 0.75, -0.2, 0.8, 0.16, 0.02, WOOD)
      box(0, 0.93, -0.2, 0.78, 0.02, 0.035, SNOW)
      for (const s of [-1, 1]) box(s * 0.68, 0.22, -0.02, 0.03, 0.22, 0.19, WOOD_DARK)
      break
    }
    case 'table': {
      box(0, 0.74, 0, 0.9, 0.025, 0.36, PAINT_RED)
      box(0, 0.8, 0, 0.88, 0.05, 0.35, SNOW)
      for (const s of [-1, 1]) {
        box(0, 0.45, s * 0.6, 0.9, 0.02, 0.13, PAINT_RED)
        box(0, 0.49, s * 0.6, 0.87, 0.03, 0.12, SNOW)
      }
      for (const x of [-0.62, 0.62]) {
        for (const s of [-1, 1]) lean(x, [0, s * 0.72], [0.73, s * 0.12], 0.03, 0.05, PAINT_RED_DARK)
        box(x, 0.42, 0, 0.03, 0.03, 0.75, PAINT_RED_DARK)
      }
      break
    }
    case 'woodpile': {
      shell.box(at(0, 0.5, 0), v3(1.0, 0.5, 0.27), prop.axis, LOG_ENDS, SNOW, { face: [KIND.logs, 0, 0, -1], build: [prop.seed, 0, 0, 0] })
      box(0, 1.04, 0.01, 1.03, 0.06, 0.3, SNOW)
      break
    }
    case 'snowman': {
      // Three balls of packed snow, a carrot, coal eyes and buttons, stick arms and a red toque.
      shell.sphere(at(0, 0.38, 0), 0.45, SNOWMAN, 9, 5)
      shell.sphere(at(0, 0.98, 0), 0.32, SNOWMAN, 8, 5)
      shell.sphere(at(0, 1.42, 0), 0.23, SNOWMAN, 8, 4)
      lean(0, [1.41, 0.2], [1.38, 0.42], 0.025, 0.025, CARROT)
      for (const s of [-1, 1]) box(s * 0.08, 1.49, 0.2, 0.025, 0.025, 0.02, COAL)
      for (const y of [0.86, 1.0, 1.13]) box(0, y, Math.sqrt(0.32 ** 2 - (y - 0.98) ** 2) + 0.004, 0.03, 0.03, 0.02, COAL)
      for (const s of [-1, 1]) {
        const a = at(s * 0.28, 1.02, 0)
        const b = at(s * 0.78, 1.3, 0.05)
        const dir = new THREE.Vector3().subVectors(b, a)
        const length = dir.length()
        dir.divideScalar(length)
        const across = new THREE.Vector3().crossVectors(dir, ay).normalize()
        shell.obox(a.clone().add(b).multiplyScalar(0.5), [dir, new THREE.Vector3().crossVectors(across, dir), across], [length / 2, 0.02, 0.02], WOOD_DARK)
      }
      shell.cylinder(at(0, 1.55, 0), at(0, 1.72, 0), 0.2, 8, TOQUE)
      shell.sphere(at(0, 1.77, 0), 0.06, SNOWMAN, 6, 3)
      break
    }
    case 'propane': {
      shell.cylinder(at(-0.44, 0.6, 0), at(0.44, 0.6, 0), 0.36, 10, TANK)
      for (const s of [-1, 1]) shell.cylinder(at(s * 0.44, 0.6, 0), at(s * 0.58, 0.6, 0), 0.26, 10, TANK)
      for (const s of [-1, 1]) box(s * 0.3, 0.14, 0, 0.05, 0.14, 0.26, METAL)
      box(0, 0.98, 0, 0.42, 0.03, 0.15, SNOW)
      box(0, 1.03, 0, 0.07, 0.05, 0.07, METAL)
      break
    }
  }
}

/** A lamp over a door: wall plate, warm glass, a cap with snow on it. */
export function addDoorLamp(shell: Shell, x: number, z: number, nx: number, nz: number, y: number) {
  const out = v3(nx, 0, nz)
  const along = v3(-nz, 0, nx)
  const up = v3(0, 1, 0)
  const at = (o: number, dy: number) => v3(x + nx * o, y + dy, z + nz * o)
  shell.obox(at(0.03, 0), [along, up, out], [0.09, 0.13, 0.03], METAL)
  shell.obox(at(0.13, -0.02), [along, up, out], [0.065, 0.09, 0.065], BULB, BULB, GLOW)
  shell.obox(at(0.13, 0.09), [along, up, out], [0.09, 0.02, 0.09], METAL, SNOW)
}

/**
 * Café lights along a wall under the eave: a wire sagging between hooks about
 * every 3.5 m with a warm bulb every 0.45 m.
 */
export function addStringLights(shell: Shell, a: V3, b: V3, nx: number, nz: number) {
  const length = a.distanceTo(b)
  if (length < 3) return
  const spans = Math.max(1, Math.round(length / 3.5))
  const out = v3(nx, 0, nz)
  const up = v3(0, 1, 0)
  const along = new THREE.Vector3().subVectors(b, a).normalize()
  const point = (s: number) => {
    const span = length / spans
    const t = (s % span) / span
    const sag = 0.32 * 4 * t * (1 - t)
    return v3(a.x + along.x * s + nx * 0.14, a.y + (b.y - a.y) * (s / length) - sag, a.z + along.z * s + nz * 0.14)
  }
  const steps = Math.max(2, Math.round(length / 0.45))
  let prev = point(0)
  for (let k = 1; k <= steps; k++) {
    const s = (length * k) / steps
    const p = k === steps ? v3(b.x + nx * 0.14, b.y, b.z + nz * 0.14) : point(s)
    // The wire: a thin ribbon facing out from the wall.
    shell.poly([v3(prev.x, prev.y - 0.012, prev.z), v3(p.x, p.y - 0.012, p.z), v3(p.x, p.y + 0.012, p.z), v3(prev.x, prev.y + 0.012, prev.z)], WIRE, out)
    if (k < steps) shell.obox(v3(p.x, p.y - 0.06, p.z), [along, up, out], [0.04, 0.05, 0.04], BULB, BULB, GLOW)
    prev = p
  }
}
