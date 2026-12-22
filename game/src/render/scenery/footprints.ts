import * as THREE from 'three'
import type { GuestLane } from '../../world/villageGuests'

export const STEP = 0.63
export function walkingCycle(length: number, seed: number) {
  const speed = 1.04 + (seed % 5) * 0.07
  const duration = length / speed
  return { speed, duration, leg: duration + 1.8, offset: seed * 5.37 }
}

/** Stamp each boot at heel strike. A whole walk repeats on the same clock as
 * the guest, so there is no growing trail buffer or dependence on frame rate. */
export function createFootprints(lanes: GuestLane[], ground: (x: number, z: number) => number, lite: boolean) {
  const vertices: number[] = [], colors: number[] = [], timing: number[] = [], indices: number[] = []
  const rim = new THREE.Color('#f9fcff'), sole = new THREE.Color('#6584a4'), heel = new THREE.Color('#547292')
  const walks = lanes.filter(l => !l.queue)
  const reach = lite ? 22 : 34
  const boot = outline(lite, rim, sole, heel)
  lanes.forEach((lane, index) => {
    if (lane.queue) return
    const { speed, leg, offset } = walkingCycle(lane.length, index + 1)
    const dx = Math.sin(lane.yaw), dz = Math.cos(lane.yaw)
    for (const returning of [false, true]) {
      const sign = returning ? -1 : 1
      for (let step = 1; step * STEP < lane.length; step++) {
        const side = step % 2 ? 1 : -1
        const along = (returning ? lane.length : 0) + sign * (step * STEP + 0.04)
        const across = side * 0.108 * sign
        const x = lane.x + dx * along + dz * across, z = lane.z + dz * along - dx * across
        const at = (returning ? leg : 0) + (step - 0.5) * STEP / speed - offset
        const base = vertices.length / 3
        // The asymmetrical border reads as light catching the compressed snow.
        for (const [u, v, color] of boot) {
          const a = sign * (u + v * side * 0.09)
          const px = x + dz * a + dx * v * sign, pz = z - dx * a + dz * v * sign
          vertices.push(px, ground(px, pz) + 0.023, pz)
          colors.push(color.r, color.g, color.b)
          timing.push(at, 2 * leg)
        }
        const end = vertices.length / 3
        for (let i = base; i < end - 2; i += 2) indices.push(i, i+2, i+1, i+2, i+3, i+1)
      }
    }
  })
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setAttribute('aStrike', new THREE.Float32BufferAttribute(timing, 2))
  geometry.setIndex(indices)
  const clock = { value: 0 }
  const material = new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true,
    polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  })
  material.onBeforeCompile = shader => {
    shader.uniforms.uWalkTime = clock
    shader.vertexShader = 'uniform float uWalkTime; attribute vec2 aStrike; varying float vPrint;\n' +
      shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
        float age = mod(uWalkTime - aStrike.x, aStrike.y);
        float life = min(14.0, aStrike.y * 0.48);
        vPrint = smoothstep(0.0, 0.08, age) * (1.0 - smoothstep(life * 0.36, life, age))
          * (1.0 - smoothstep(${reach * 0.6}, ${reach}.0, length(mvPosition.xyz)));
        if (age >= life) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);`)
    shader.fragmentShader = 'varying float vPrint;\n' + shader.fragmentShader.replace(
      '#include <color_fragment>', '#include <color_fragment>\n diffuseColor.a *= vPrint * 0.65;')
  }
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'boot-prints'
  mesh.visible = false
  return {
    mesh,
    update(camera: { x: number; z: number }, time: number) {
      clock.value = time
      mesh.visible = walks.some(l => {
        const dx = camera.x - l.x, dz = camera.z - l.z
        const u = Math.sin(l.yaw), v = Math.cos(l.yaw)
        const along = THREE.MathUtils.clamp(dx*u + dz*v, 0, l.length)
        return (dx - along*u)**2 + (dz - along*v)**2 < reach**2
      })
    },
    dispose() { geometry.dispose(); material.dispose() },
  }
}

function outline(lite: boolean, rim: THREE.Color, sole: THREE.Color, heel: THREE.Color) {
  const rows: [number, number, THREE.Color][] = []
  const row = (width: number, z: number, color: THREE.Color) => rows.push([-width, z, color], [width, z, color])
  row(0.05, -0.164, rim)
  row(0.073, -0.123, heel)
  if (!lite) {
    row(0.072, -0.052, heel)
    row(0.052, -0.03, rim)
    row(0.068, -0.008, sole)
  }
  row(0.082, 0.098, sole)
  row(0.045, 0.16, rim)
  return rows
}
