import { expect, it } from 'vitest'
import { distantParkSnow } from '../src/render/scenery/parkView'

it('restores full detail on approach and avoids toggling on the boundary', () => {
  let far = false
  const results = [0, 175, 196, 190, 161, 160, 175].map(distance => {
    far = distantParkSnow(distance, far)
    return far
  })
  expect(results).toEqual([false, false, true, true, true, false, false])
})
