import * as THREE from 'three'
import { ModelKit, oval, type P3 } from './modelKit'

const IRON = '#2a2d31'

/** Village street lamp, 4.8 m: a cast iron post with a four-sided lantern under a snow cap. The glowing panes come apart. */
export function streetLamp(): { post: THREE.BufferGeometry; glow: THREE.BufferGeometry } {
  const k = new ModelKit()
  const ring = (r: number, y: number) => oval(r, r, y, 5)
  k.loft(IRON, [ring(0.19, -0.6), ring(0.18, 0.32), ring(0.075, 0.95), ring(0.052, 4.1)], { crease: 0.7, gloss: 0.35 })
  // Ladder bar, and arms that cradle the lantern.
  k.bar(IRON, [-0.3, 3.78, 0], [0.3, 3.78, 0], 0.018, 0.018, 4, { open: true })
  const square = (half: number, y: number): P3[] => [[half, y, half], [half, y, -half], [-half, y, -half], [-half, y, half]]
  k.loft(IRON, [square(0.06, 4.0), square(0.15, 4.2)], { caps: true })
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.bar(IRON, [sx * 0.145, 4.2, sz * 0.145], [sx * 0.215, 4.66, sz * 0.215], 0.014, 0.014, 3, { open: true })
  k.loft(IRON, [square(0.25, 4.65), square(0.25, 4.7)], { caps: 'start' })
  k.loft('#f1f5f8', [square(0.25, 4.7), square(0.23, 4.78), square(0.06, 4.93)], { caps: 'end', crease: 1.2 })
  k.bar(IRON, [0, 4.9, 0], [0, 5.04, 0], 0.03, 0.008, 4, { open: true })
  const glow = new ModelKit()
  glow.loft('#ffffff', [square(0.14, 4.2), square(0.208, 4.655)], { caps: true })
  return { post: k.build(), glow: glow.build() }
}
