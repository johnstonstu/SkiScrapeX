/** Seeded value noise for the mountain generator. Pure functions of (seed, x, z): the same seed always gives the same mountain. */

function hash(seed: number, ix: number, iz: number): number {
  let h = (seed ^ Math.imul(ix, 0x27d4eb2d) ^ Math.imul(iz, 0x165667b1)) | 0
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39)
  h ^= h >>> 15
  return (h >>> 0) / 4294967296
}

/** 0 to 1, for scattering things on a cell grid. */
export function cellRandom(seed: number, ix: number, iz: number, salt = 0): number {
  return hash(seed + Math.imul(salt + 1, 0x9e3779b1), ix, iz)
}

/** Smooth noise, 0 to 1, one feature per unit. */
export function valueNoise(seed: number, x: number, z: number): number {
  const ix = Math.floor(x)
  const iz = Math.floor(z)
  const fx = x - ix
  const fz = z - iz
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10)
  const uz = fz * fz * fz * (fz * (fz * 6 - 15) + 10)
  const a = hash(seed, ix, iz)
  const b = hash(seed, ix + 1, iz)
  const c = hash(seed, ix, iz + 1)
  const d = hash(seed, ix + 1, iz + 1)
  return (a * (1 - ux) + b * ux) * (1 - uz) + (c * (1 - ux) + d * ux) * uz
}

/** Fractal noise, about -1 to 1. */
export function fbm(seed: number, x: number, z: number, octaves = 4): number {
  let sum = 0
  let amplitude = 1
  let total = 0
  let frequency = 1
  for (let i = 0; i < octaves; i++) {
    sum += (valueNoise(seed + i * 101, x * frequency, z * frequency) * 2 - 1) * amplitude
    total += amplitude
    frequency *= 2.03
    amplitude *= 0.5
  }
  return sum / total
}

/** Ridged noise, 0 in the troughs to 1 on sharp crests. */
export function ridged(seed: number, x: number, z: number): number {
  return 1 - Math.abs(valueNoise(seed, x, z) * 2 - 1)
}

export function smoothstep(a: number, b: number, v: number): number {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** 1 inside [a, b], fading to 0 over `feather` outside it. */
export function windowed(v: number, a: number, b: number, feather: number): number {
  return smoothstep(a - feather, a, v) * (1 - smoothstep(b, b + feather, v))
}
