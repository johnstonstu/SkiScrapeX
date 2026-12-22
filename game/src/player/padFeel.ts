/** Precision around centre without delaying reversals or softening full edges. */
export function edgeResponse(x: number): number {
  const centre = Math.max(0, 1 - Math.abs(x) / 0.65)
  return x * (1 - 0.44 * centre * centre)
}

/** A smaller release gate keeps a held tuck or brake steady through a turn.
 * Crossing directly to the other side always requires a fresh full push. */
export function verticalIntent(x: number, y: number, previous: number, threshold: number, share: number): number {
  const gate = previous * y > 0 ? 0.84 : 1
  return Math.abs(y) > threshold * gate && Math.abs(y) >= share * Math.abs(x) * gate ? Math.sign(y) : 0
}
