import { expect, it } from 'vitest'
import { Vector3 } from 'three'
import { createSpindrift, ridgeWind, stepWind } from '../src/render/scenery/ridgeWind'
import { SurfaceId, type SurfaceField } from '../src/world/surface'

function field(): SurfaceField {
  return {
    width: 200, height: 200, texel: 1, mask: new Uint8Array(200 * 200 * 4),
    clear: new Uint8Array(200 * 200), runNameAt: () => '',
    exposure: { columns: 41, rows: 41, step: 5, values: new Float32Array(41 * 41).fill(0.3) },
  }
}

it('anchors wind trails to the slope, reuses nearby sites and caps phone work', () => {
  const grid = { heightAt: (x: number, z: number) => 620 - x / 5 + z / 8 }
  const snow = field()
  const phone = createSpindrift(grid, snow, true)
  const desktop = createSpindrift(grid, snow, false)
  const camera = new Vector3(104, 620, 104)
  phone.update(camera)
  desktop.update(camera)
  expect(phone.mesh.count).toBe(49)
  expect(desktop.mesh.count).toBe(121)
  const version = phone.mesh.instanceMatrix.version
  phone.update(camera.setX(105))
  expect(phone.mesh.instanceMatrix.version).toBe(version)
  const data = phone.mesh.instanceMatrix.array
  for (let i = 0; i < phone.mesh.count * 16; i += 16) {
    expect(data[i + 13]).toBeCloseTo(grid.heightAt(data[i + 12], data[i + 14]), 3)
    expect(data[i + 1]).toBeCloseTo(-data[i] / 5 + data[i + 2] / 8)
  }
  snow.exposure!.values.fill(0)
  phone.update(camera.setX(120))
  expect(phone.mesh.visible).toBe(false)
  snow.exposure!.values.fill(0.32)
  snow.mask.fill(SurfaceId.park * 32)
  phone.update(camera.setX(104))
  expect(phone.mesh.count).toBe(0)
})

it('integrates gust speed without rewinding the wind when it subsides', () => {
  const start = ridgeWind.value.clone()
  try {
    stepWind(1, 1, 1, 0.7)
    const fast = ridgeWind.value.y
    stepWind(1, 0.2, 0, 0)
    expect(ridgeWind.value.y).toBeGreaterThan(fast)
    expect(ridgeWind.value.y - fast).toBeLessThan(fast - start.y)
  } finally {
    ridgeWind.value.copy(start)
  }
})
