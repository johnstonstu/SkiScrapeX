/**
 * Encode a 5 m height grid as `plane-delta16-gzip-v1` residuals (before gzip): the inverse of
 * `unpackHeights(…, coarse = true)` in ../heightPacking.ts. Heights must already be multiples of 1/8192 m.
 */
export function packHeights(heights: Float32Array, columns: number, rows: number): Uint8Array {
  const out = new DataView(new ArrayBuffer(heights.length * 6))
  const previousRow = new Int32Array(columns)
  let cursor = 0
  for (let row = 0; row < rows; row++) {
    let left = 0
    let upperLeft = 0
    for (let column = 0; column < columns; column++) {
      const height = heights[row * columns + column]
      const scaled = height * 8192
      const upper = previousRow[column]
      const exact = Number.isInteger(scaled) && Math.abs(scaled) < 2 ** 31 && !Object.is(scaled, -0)
      const delta = scaled - (left + upper - upperLeft)
      let units: number
      if (exact && delta > -32768 && delta <= 32767) {
        out.setInt16(cursor, delta, true)
        cursor += 2
        units = scaled
      } else {
        out.setInt16(cursor, -32768, true)
        out.setFloat32(cursor + 2, height, true)
        cursor += 6
        units = exact ? scaled : 0
      }
      previousRow[column] = left = units
      upperLeft = upper
    }
  }
  return new Uint8Array(out.buffer, 0, cursor)
}
