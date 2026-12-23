import * as THREE from 'three'
import { ModelKit, roundRect, type P3 } from './modelKit'

/** The three shapes parked around the village. All face +Z, wheels on y = 0. */
export type CarBody = 'sedan' | 'suv' | 'pickup'
export const CAR_BODIES: CarBody[] = ['sedan', 'suv', 'pickup']

interface Plan {
  length: number
  width: number
  /** Height of the sill, the waistline under the windows, and the roof. */
  sill: number
  waist: number
  roof: number
  wheel: number
  axles: [number, number]
  /** Along the car: windscreen foot, windscreen top, rear window top, rear window foot. */
  cabin: [number, number, number, number]
  /** Upper outline of the body from tail to nose: [z, height, half-width share]. */
  deck: [number, number, number][]
}

const PLANS: Record<CarBody, Plan> = {
  sedan: {
    length: 4.55, width: 1.8, sill: 0.24, waist: 0.9, roof: 1.44, wheel: 0.33, axles: [-1.36, 1.36],
    cabin: [0.78, 0.12, -1.12, -1.68],
    deck: [[-2.275, 0.8, 0.84], [-2.2, 0.93, 0.93], [-1.7, 0.96, 0.985], [-0.6, 0.92, 1], [0.7, 0.9, 1], [1.5, 0.8, 0.98], [2.1, 0.68, 0.92], [2.275, 0.56, 0.8]],
  },
  suv: {
    length: 4.7, width: 1.9, sill: 0.32, waist: 1.04, roof: 1.76, wheel: 0.38, axles: [-1.4, 1.42],
    cabin: [0.92, 0.36, -1.98, -2.26],
    deck: [[-2.35, 0.98, 0.9], [-2.3, 1.06, 0.95], [-1.7, 1.06, 0.99], [-0.6, 1.05, 1], [0.85, 1.03, 1], [1.6, 0.98, 0.98], [2.2, 0.88, 0.94], [2.35, 0.7, 0.84]],
  },
  pickup: {
    length: 5.5, width: 2.0, sill: 0.4, waist: 1.12, roof: 1.86, wheel: 0.42, axles: [-1.72, 1.76],
    cabin: [1.08, 0.55, -0.78, -0.98],
    deck: [[-2.75, 1.08, 0.94], [-2.7, 1.12, 0.98], [-1.7, 1.12, 1], [-0.9, 1.12, 1], [1.0, 1.12, 1], [1.8, 1.1, 0.99], [2.6, 1.02, 0.96], [2.75, 0.8, 0.88]],
  },
}

const PAINT = { tint: 1, gloss: 0.85 }
const GLASS = '#18222c'
const TRIM = '#1a1d21'
const TYRE = '#14161a'
const SNOW = '#eef4f9'

/** A parked car with last night's snow on it. One geometry; the paint is the instance colour. */
export function parkedCar(body: CarBody): THREE.BufferGeometry {
  const plan = PLANS[body]
  const k = new ModelKit()
  const half = plan.width / 2
  shell(k, plan, half, 1)
  wheels(k, plan, half)
  cabin(k, plan, half, body)
  face(k, plan, half, body)
  if (body === 'pickup') bed(k, plan, half)
  if (body === 'suv') roofBox(k, plan)
  snowCaps(k, plan, half, body)
  return k.build((p, n) => {
    // Dark under the sills, a little road salt low on the doors.
    const low = THREE.MathUtils.smoothstep(p.y, 0.1, 0.75)
    return n.y < -0.5 ? 0.45 : 0.74 + 0.26 * low
  })
}

/** Cross-sections from tail to nose, rounded at the waist and tucked in at the sill. */
function shell(k: ModelKit, plan: Plan, half: number, detail: number) {
  const sections = plan.deck.map(([z, top, share], i) => {
    const w = half * share
    const end = i === 0 || i === plan.deck.length - 1
    const sill = plan.sill + (end ? 0.12 : 0)
    const side: [number, number][] = detail
      ? [[w * 0.86, sill], [w * 0.97, sill + 0.08], [w, sill + (top - sill) * 0.52], [w * 0.985, top - 0.13], [w * 0.93, top - 0.035], [w * 0.8, top], [w * 0.4, top + 0.018]]
      : [[w * 0.95, sill], [w, sill + (top - sill) * 0.6], [w * 0.88, top]]
    return [...side.map(([x, y]) => [x, y, z] as P3), ...side.slice().reverse().map(([x, y]) => [-x, y, z] as P3)]
  })
  k.loft('#ffffff', sections, { ...PAINT, caps: true, crease: 0.75 })
}

function wheels(k: ModelKit, plan: Plan, half: number) {
  const r = plan.wheel
  for (const z of plan.axles) {
    for (const s of [-1, 1]) {
      const out = s * half
      // The arch: a dark opening in the side with a painted lip standing round it.
      const arch: P3[] = [], lip: P3[][] = [[], [], []]
      const steps = 10
      for (let i = 0; i <= steps; i++) {
        const a = -0.28 + ((Math.PI + 0.56) * i) / steps
        const c = Math.cos(a), d = Math.sin(a)
        arch.push([out + s * 0.004, r + d * (r + 0.075), z + c * (r + 0.075)])
        lip[0].push([out - s * 0.03, r + d * (r + 0.07), z + c * (r + 0.07)])
        lip[1].push([out + s * 0.03, r + d * (r + 0.075), z + c * (r + 0.075)])
        lip[2].push([out - s * 0.005, r + d * (r + 0.135), z + c * (r + 0.135)])
      }
      k.face('#07080a', s > 0 ? arch.slice().reverse() : arch)
      k.loft('#ffffff', lip, { ...PAINT, open: true, flip: s > 0, crease: 1 })
      // Tyre with a rounded shoulder, a dished rim and five spokes.
      const x0 = out - s * 0.2, x1 = out + s * 0.05
      const ring = (x: number, radius: number): P3[] => Array.from({ length: 14 }, (_, i) => {
        const a = (i / 14) * Math.PI * 2
        return [x, r + Math.cos(a) * radius, z + Math.sin(a) * radius] as P3
      })
      k.loft(TYRE, [ring(x0, r), ring(x1 - s * 0.03, r), ring(x1, r * 0.93), ring(x1, r * 0.7), ring(x1 - s * 0.035, r * 0.66)], { flip: s < 0, crease: 0.9 })
      k.loft('#33383e', [ring(x1 - s * 0.034, r * 0.68)], { caps: 'end', flip: s < 0 })
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + 0.3
        const c = Math.cos(a), d = Math.sin(a), t = 0.045
        const at = (q: number, side: number): P3 => [x1 - s * (q > 0.3 ? 0.02 : 0.008), r + c * r * q - d * side * t, z + d * r * q + c * side * t]
        const quad = [at(0.05, 1), at(0.68, 0.8), at(0.68, -0.8), at(0.05, -1)]
        k.face('#aab1b8', s > 0 ? quad.reverse() : quad, { gloss: 0.8 })
      }
    }
  }
}

function cabin(k: ModelKit, plan: Plan, half: number, body: CarBody) {
  const [screen, roofFront, roofBack, back] = plan.cabin
  const low = plan.waist - 0.03, high = plan.roof - 0.07
  const wl = half * 0.88, wh = half * 0.73
  const base = roundRect(wl, back, screen, low, 0.16, 3)
  const top = roundRect(wh, roofBack, roofFront, high, 0.14, 3)
  k.loft(GLASS, [base, top], { gloss: 1, crease: 0.9 })
  // Roof: a shallow painted crown.
  k.loft('#ffffff', [
    roundRect(wh + 0.012, roofBack - 0.02, roofFront + 0.02, high - 0.012, 0.15, 3),
    roundRect(wh + 0.012, roofBack - 0.02, roofFront + 0.02, high + 0.025, 0.15, 3),
    roundRect(wh - 0.07, roofBack + 0.08, roofFront - 0.08, plan.roof - 0.01, 0.12, 3),
  ], { ...PAINT, caps: 'end', crease: 0.9 })
  // Pillars lie on the glass.
  const on = (t: number, u: number, s: number): P3 => {
    // t: 0 waist to 1 roof; u: 0 back to 1 front along the side.
    const z0 = THREE.MathUtils.lerp(back, roofBack, t), z1 = THREE.MathUtils.lerp(screen, roofFront, t)
    return [s * (THREE.MathUtils.lerp(wl, wh, t) + 0.008), THREE.MathUtils.lerp(low, high, t), THREE.MathUtils.lerp(z0, z1, u)]
  }
  const pillar = (u: number, width: number, colour: string, finish: { tint?: number; gloss?: number }) => {
    for (const s of [-1, 1]) {
      const quad = [on(0, u - width, s), on(0, u + width, s), on(1, u + width, s), on(1, u - width, s)]
      k.face(colour, s > 0 ? quad.reverse() : quad, finish)
    }
  }
  const posts = body === 'sedan' ? [0.42] : body === 'suv' ? [0.3, 0.62] : [0.4]
  for (const u of posts) pillar(u, 0.018, '#0c0f12', { gloss: 0.4 })
  pillar(0.945, 0.022, '#ffffff', PAINT)
  pillar(0.05, body === 'suv' ? 0.05 : 0.035, '#ffffff', PAINT)
  // Mirrors, door shuts, handles.
  for (const s of [-1, 1]) {
    k.box('#ffffff', [0.17, 0.12, 0.1], [s * (half * 0.88 + 0.1), plan.waist + 0.07, screen - 0.26], 0.03, PAINT)
    k.box(TRIM, [0.1, 0.04, 0.06], [s * (half * 0.88 + 0.02), plan.waist + 0.03, screen - 0.26])
    const doorZ = posts.map((u) => THREE.MathUtils.lerp(back, screen, u))
    for (const z of [...doorZ, screen - 0.16]) k.box('#0b0d10', [0.012, plan.waist - plan.sill - 0.24, 0.012], [s * (half - 0.002), (plan.waist + plan.sill) / 2 + 0.02, z])
    for (const z of doorZ) k.box('#c9ced3', [0.02, 0.028, 0.15], [s * (half + 0.004), plan.waist - 0.17, z + 0.14], 0, { gloss: 0.8 })
    k.box(TRIM, [0.03, 0.09, plan.axles[1] - plan.axles[0] - 2 * plan.wheel - 0.24], [s * (half * 0.985), plan.sill + 0.05, 0])
  }
}

/** Nose and tail: bumpers, lights, grille, plates. */
function face(k: ModelKit, plan: Plan, half: number, body: CarBody) {
  const nose = plan.length / 2
  const headY = plan.waist - (body === 'sedan' ? 0.27 : 0.2)
  const w = half * 0.8
  k.box(TRIM, [half * 1.66, 0.2, 0.16], [0, plan.sill + 0.1, nose - 0.04], 0.04)
  k.box(TRIM, [half * 1.7, 0.22, 0.14], [0, plan.sill + 0.12, -nose + 0.04], 0.04)
  k.box('#0d0f12', [half * (body === 'sedan' ? 0.8 : 1.0), body === 'sedan' ? 0.12 : 0.2, 0.05], [0, headY - 0.05, nose - 0.02], 0.015)
  for (let i = 0; i < 2; i++) k.box('#9aa2aa', [half * (body === 'sedan' ? 0.74 : 0.92), 0.014, 0.02], [0, headY - (body === 'sedan' ? 0.075 : 0.09) + i * (body === 'sedan' ? 0.05 : 0.075), nose + 0.005], 0, { gloss: 0.8 })
  for (const s of [-1, 1]) {
    k.box('#f3f1e2', [0.34, 0.13, 0.12], [s * (w - 0.12), headY, nose - 0.09], 0.03, { gloss: 1, turn: [0, s * 0.32, 0] })
    k.box('#99201d', [body === 'sedan' ? 0.36 : 0.15, body === 'sedan' ? 0.13 : 0.36, 0.1], [s * (w - (body === 'sedan' ? 0.1 : 0.0)), plan.waist - (body === 'sedan' ? 0.12 : 0.2), -nose + 0.045], 0.025, { gloss: 0.9, turn: [0, -s * 0.22, 0] })
  }
  k.box('#e7eaec', [0.32, 0.16, 0.02], [0, plan.sill + 0.16, nose + 0.05])
  k.box('#e7eaec', [0.32, 0.16, 0.02], [0, plan.waist - 0.34, -nose - 0.012])
}

function bed(k: ModelKit, plan: Plan, half: number) {
  const back = -plan.length / 2 + 0.12, front = plan.cabin[3] - 0.08
  // Rails stand round the load bed; the snow in it is added with the rest.
  for (const s of [-1, 1]) k.box(TRIM, [0.09, 0.05, front - back], [s * (half * 0.93), plan.waist + 0.02, (front + back) / 2], 0.015)
  k.box(TRIM, [half * 1.8, 0.05, 0.08], [0, plan.waist + 0.02, back], 0.015)
}

/** Bars and a ski box: half the cars at a ski hill have one. */
function roofBox(k: ModelKit, plan: Plan) {
  const y = plan.roof
  for (const z of [-1.35, -0.1]) k.box(TRIM, [1.36, 0.035, 0.06], [0, y + 0.075, z], 0.012)
  for (const s of [-1, 1]) k.box(TRIM, [0.04, 0.05, 1.9], [s * 0.64, y + 0.03, -0.75], 0.012)
  const at = (hw: number, z0: number, z1: number, yy: number) => roundRect(hw, z0, z1, yy, 0.14, 3, 0.28)
  k.loft('#22262b', [at(0.3, -1.62, 0.34, y + 0.1), at(0.35, -1.7, 0.45, y + 0.2), at(0.34, -1.68, 0.38, y + 0.33), at(0.25, -1.55, 0.12, y + 0.4)], { gloss: 0.7, caps: true, crease: 0.9 })
}

/** Soft mounds: deepest in the middle, thin and wavy at the edge. */
function snowCaps(k: ModelKit, plan: Plan, half: number, body: CarBody) {
  const [screen, roofFront, roofBack] = plan.cabin
  const high = plan.roof - 0.045
  const wave = (ring: P3[], by: number, seed: number) => ring.map(([x, y, z], i) => {
    const w = 1 + by * Math.sin(i * 2.1 + seed) + by * 0.6 * Math.sin(i * 3.7 + seed * 2)
    return [x * w, y, z + by * 0.5 * Math.cos(i * 1.7 + seed)] as P3
  })
  const mound = (hx: number, z0: number, z1: number, y0: number, y1: number, depth: number, seed: number, x = 0) => {
    // y0 at the back edge, y1 at the front, so a cap can lie on a sloping bonnet.
    const tilt = (ring: P3[]) => ring.map(([px, py, z]) => [px, py + THREE.MathUtils.lerp(y0, y1, (z - z0) / (z1 - z0)), z] as P3)
    const ring = (inset: number, y: number) => tilt(wave(roundRect(hx - inset, z0 + inset, z1 - inset, y, 0.22, 3, x), 0.03, seed))
    k.loft(SNOW, [ring(0.03, -0.05), ring(-0.02, depth * 0.35), ring(0.06, depth * 0.8), ring(0.2, depth)], { caps: 'end', crease: 1.4 })
  }
  if (body === 'suv') mound(0.32, -1.6, 0.18, plan.roof + 0.385, plan.roof + 0.37, 0.12, 4, 0.28)
  mound(half * 0.71, roofBack + 0.02, roofFront - 0.04, high, high, body === 'suv' ? 0.12 : 0.17, 1)
  const nose = plan.length / 2
  mound(half * 0.8, screen - 0.02, nose - 0.42, plan.waist + 0.02, deckAt(plan, nose - 0.42) + 0.005, 0.1, 2)
  // The boot lid of a sedan, the bed of a pickup.
  if (body === 'sedan') mound(half * 0.78, -nose + 0.1, plan.cabin[3] + 0.16, plan.waist + 0.03, plan.waist + 0.05, 0.13, 3)
  if (body === 'pickup') mound(half * 0.86, -nose + 0.16, plan.cabin[3] - 0.1, plan.waist, plan.waist, 0.2, 5)
  // Snow swept to the foot of the windscreen.
  k.bar(SNOW, [-half * 0.72, plan.waist + 0.02, screen - 0.06], [half * 0.72, plan.waist + 0.02, screen - 0.06], 0.075, 0.06, 6, { crease: 1.4 })
}

function deckAt(plan: Plan, z: number): number {
  for (let i = 1; i < plan.deck.length; i++) {
    const [z0, y0] = plan.deck[i - 1], [z1, y1] = plan.deck[i]
    if (z <= z1) return THREE.MathUtils.lerp(y0, y1, (z - z0) / (z1 - z0))
  }
  return plan.waist
}

/** The same car from across the car park: silhouette, windows, wheels, snow. */
export function distantCar(body: CarBody): THREE.BufferGeometry {
  const plan = PLANS[body]
  const k = new ModelKit()
  const half = plan.width / 2, nose = plan.length / 2
  const slim: Plan = { ...plan, deck: [plan.deck[0], plan.deck[4], plan.deck[7]] }
  shell(k, slim, half, 0)
  const [screen, roofFront, roofBack, back] = plan.cabin
  const rect = (hx: number, z0: number, z1: number, y: number): P3[] => [[hx, y, z1], [hx, y, z0], [-hx, y, z0], [-hx, y, z1]]
  k.loft(GLASS, [rect(half * 0.88, back, screen, plan.waist - 0.05), rect(half * 0.74, roofBack, roofFront, plan.roof - 0.06)], { gloss: 1, crease: 0.1 })
  k.loft(SNOW, [rect(half * 0.76, roofBack - 0.03, roofFront + 0.03, plan.roof - 0.07), rect(half * 0.66, roofBack + 0.08, roofFront - 0.08, plan.roof + 0.12)], { caps: 'end' })
  k.loft(SNOW, [rect(half * 0.82, screen, nose - 0.4, plan.waist - 0.06), rect(half * 0.7, screen + 0.1, nose - 0.6, plan.waist + 0.06)], { caps: 'end' })
  if (body === 'pickup') k.loft(SNOW, [rect(half * 0.86, -nose + 0.15, back - 0.1, plan.waist), rect(half * 0.7, -nose + 0.3, back - 0.25, plan.waist + 0.16)], { caps: 'end' })
  for (const s of [-1, 1]) {
    for (const z of plan.axles) {
      const ring = (x: number): P3[] => Array.from({ length: 7 }, (_, i) => {
        const a = (i / 7) * Math.PI * 2
        return [x, plan.wheel + Math.cos(a) * plan.wheel, z + Math.sin(a) * plan.wheel] as P3
      })
      k.loft(TYRE, [ring(s * (half - 0.2)), ring(s * (half + 0.015))], { caps: 'end', flip: s < 0 })
    }
    k.face('#f3f1e2', [[s * half * 0.8 - 0.15, plan.waist - 0.32, nose + 0.01], [s * half * 0.8 + 0.02, plan.waist - 0.32, nose - 0.02], [s * half * 0.8 + 0.02, plan.waist - 0.18, nose - 0.02], [s * half * 0.8 - 0.15, plan.waist - 0.18, nose + 0.01]], { gloss: 1 })
    k.face('#99201d', [[s * half * 0.8 + 0.08, plan.waist - 0.3, -nose - 0.01], [s * half * 0.8 - 0.12, plan.waist - 0.3, -nose - 0.01], [s * half * 0.8 - 0.12, plan.waist - 0.1, -nose - 0.01], [s * half * 0.8 + 0.08, plan.waist - 0.1, -nose - 0.01]], { gloss: 0.9 })
  }
  return k.build((_, n) => (n.y < -0.5 ? 0.45 : 1))
}
