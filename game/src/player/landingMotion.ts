import { MathUtils } from 'three'

export function landingWeight(normalSpeed: number) {
  return MathUtils.smoothstep(normalSpeed, 0.8, 8)
}

/** Peak one quarter of the way through compression and recovery.
 * Use contact time in seconds so short and long frames sample the same pose. */
export function landingPulse(age: number, weight: number) {
  const phase = age / (0.27 + 0.14 * weight)
  if (phase <= 0 || phase >= 1) return 0
  return weight * 4 * phase * ((1 - phase) / 0.75) ** 3
}
