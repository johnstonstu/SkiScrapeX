import * as THREE from 'three'
import { exposureAt, SCOUR, WIND } from '../../world/exposure'
import { SurfaceId, type SurfaceField } from '../../world/surface'
import type { TerrainGrid } from '../../world/terrainGrid'

// Time, integrated travel, gust strength and motion scale.
export const ridgeWind = { value: new THREE.Vector4(0, 0, 0.2, 1) }
const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)')
export function stepWind(dt: number, east: number, south: number, gust: number) {
  const w = ridgeWind.value
  const speed = Math.hypot(east, south)
  w.w = reduced && reduced.matches ? 0 : 1
  w.z = Math.min(1, speed * 0.26 + gust * 0.85)
  w.x += dt * w.w
  w.y += dt * (1.55 + speed * 1.9 + gust * 3) * w.w
}

/** Sparse curtains of loose snow crossing exposed slopes. Rebuild only
 * on a cell crossing. Sites and phases stay fixed in world space. */
export function createSpindrift(grid: Pick<TerrainGrid, 'heightAt'>, surface: SurfaceField, lite: boolean) {
  const ring = lite ? 3 : 5
  const cell = 13
  const geo = new THREE.PlaneGeometry(1, 1, 8, 1)
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { windState: ridgeWind, reach: { value: ring * cell - 5 } },
    vertexShader: /* glsl */ `
      uniform vec4 windState;
      uniform float reach;
      varying vec2 st;
      varying float alpha;
      void main() {
        vec3 site = instanceMatrix[3].xyz;
        float phase = dot(site.xz, vec2(0.17, 0.39));
        float age = fract(phase + windState.y * 0.095);
        float gust = windState.z;
        float s = position.x * 0.84 + (age - 0.5) * 1.14;
        vec3 p = site + instanceMatrix[0].xyz * s;
        p.y += instanceMatrix[1].y * s * s;
        float curl = sin(phase + windState.x * 2.4 + position.x * 8.0);
        float h = uv.y * (0.55 + 0.47 * gust + 0.18 * curl);
        p.y += h + 0.035;
        p.xz += vec2(-0.49, 0.87) * h * 0.65;
        float d = distance(site, cameraPosition);
        alpha = smoothstep(6.0, 14.0, d) * (1.0 - smoothstep(reach * 0.72, reach, d))
          * smoothstep(0.0, 0.24, age) * (1.0 - smoothstep(0.6, 1.0, age))
          * (0.4 + 0.48 * gust) * instanceMatrix[2].z;
        st = uv;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 st;
      varying float alpha;
      void main() {
        float edge = 4.0 * st.x * (1.0 - st.x);
        float veil = smoothstep(0.0, 0.11, st.y) * (1.0 - st.y);
        float threads = 0.83 + 0.17 * sin(st.y * 42.0 - st.x * 5.0);
        gl_FragColor = vec4(1.1, 1.18, 1.3, alpha * edge * edge * veil * veil * threads);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  material.forceSinglePass = true
  const mesh = new THREE.InstancedMesh(geo, material, (ring * 2 + 1) ** 2)
  mesh.name = 'ridge-spindrift'
  mesh.frustumCulled = false
  mesh.visible = false
  const matrix = new THREE.Matrix4()
  let cx = Infinity, cz = Infinity
  function site(x: number, z: number) {
    const exposure = exposureAt(surface.exposure!, x, z)
    if (exposure < 0.055 || exposure > SCOUR.rock) return
    const i = Math.floor(z / surface.texel) * surface.width + Math.floor(x / surface.texel)
    if (surface.mask[i * 4] > SurfaceId.powder * 32) return
    const dx = WIND.x * 5, dz = WIND.z * 5
    const y = grid.heightAt(x, z)
    const a = grid.heightAt(x - dx, z - dz), b = grid.heightAt(x + dx, z + dz)
    const curve = (a + b) / 2 - y
    if (!Number.isFinite(curve) || Math.abs(curve) > 0.55 || Math.abs(a - b) > 6) return
    // Pack the sampled slope, curvature and snow supply into the instance.
    matrix.makeTranslation(x, y, z)
    matrix.elements[0] = dx
    matrix.elements[1] = (b - a) / 2
    matrix.elements[2] = dz
    matrix.elements[5] = curve
    matrix.elements[10] = Math.min(1, exposure * 4)
    mesh.setMatrixAt(mesh.count++, matrix)
  }
  return {
    mesh,
    update(camera: THREE.Vector3) {
      if (!surface.exposure || !ridgeWind.value.w) { mesh.visible = false; return }
      const x = Math.round(camera.x / cell), z = Math.round(camera.z / cell)
      if (x !== cx || z !== cz) {
        cx = x
        cz = z
        mesh.count = 0
        for (let i = x - ring; i <= x + ring; i++) for (let j = z - ring; j <= z + ring; j++) {
          site(i * cell + 4 * Math.sin(i * 12 + j), j * cell + 4 * Math.cos(j * 7 + i))
        }
        mesh.instanceMatrix.needsUpdate = true
      }
      mesh.visible = mesh.count > 0
    },
  }
}
