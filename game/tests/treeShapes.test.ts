import { expect, it } from 'vitest'
import { compactTreeShapes, distantTree, treeShapes } from '../src/render/scenery/treeShapes'

it('joins compact snow caps and their undersides at every tip with rounded upper normals', () => {
  const shapes = compactTreeShapes()
  try {
    for (const index of [0, 1, 2, 4, 5]) {
      const p = shapes[index].getAttribute('position')
      const n = shapes[index].getAttribute('normal')
      for (let i = 24; i < p.count; i += 9) {
        for (const axis of ['getX', 'getY', 'getZ'] as const) {
          expect(p[axis](i + 7)).toBe(p[axis](i + 2))
          expect(p[axis](i + 7)).toBe(p[axis](i + 4))
          expect(n[axis](i + 2)).toBe(n[axis](i + 4))
        }
        expect(n.getY(i)).toBeGreaterThan(0.9)
        expect(n.getY(i + 2)).toBeGreaterThan(0)
      }
    }
  } finally {
    shapes.forEach(g => g.dispose())
  }
})

it('shades the snow shelves without adding triangles to the Low forest', () => {
  const compact = compactTreeShapes()
  const distant = [distantTree(1), distantTree(2)]
  const full = treeShapes()
  try {
    expect([...compact, ...distant].map(g => g.getAttribute('position').count / 3))
      .toEqual([68, 83, 53, 28, 53, 68, 4, 8])
    expect(full[2].getAttribute('position').count / 3).toBe(113)
    for (const shape of [compact[0], compact[1], full[0], full[1], ...distant]) {
      const colors = shape.getAttribute('color')
      const branch = shape === full[0] || shape === full[1] ? 30 : distant.includes(shape) ? 0 : 24
      const crown = colors.getY(branch)
      const rim = colors.getY(branch + 1)
      if (distant.includes(shape)) expect(crown).toBeGreaterThan(rim)
      else expect(rim).toBeGreaterThan(crown)
    }
  } finally {
    for (const shape of [...compact, ...full, ...distant]) shape.dispose()
  }
})
