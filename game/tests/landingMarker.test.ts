import { expect, it } from 'vitest'
import { createLandingMarker } from '../src/render/rider/landingMarker'

it('uses a single open warning and closes it with a dot for a lined landing', () => {
  const marker = createLandingMarker()
  const prediction = { x: 2, y: 3, z: 4, normal: { x: 0, y: 1, z: 0 }, time: 1, lined: false }
  const { object } = marker
  marker.update(prediction, 0.2, 1 / 60)
  expect(object.visible).toBe(false)
  marker.update(prediction, 0.4, 1 / 60)
  expect(object.visible).toBe(true)
  expect(object.geometry.drawRange.count).toBe(30 * 6)
  marker.update({ ...prediction, lined: true, time: 0.25 }, 1, 1 / 60)
  expect(object.geometry.drawRange.count).toBe(object.geometry.index!.count)
  expect(object.scale.x).toBe(1)
  marker.update(null, 0, 0.5)
  expect(object.visible).toBe(false)
})
