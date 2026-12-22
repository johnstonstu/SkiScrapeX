import * as THREE from 'three'
import { ATMOSPHERE } from '../../fx/atmosphere'

/** One batch of soft steam wisps. Origins come from the actual chimney caps.
 * The last wisp disappears before the detailed roof switches out at 260 m. */
export function chimneyDrift(vents: THREE.Vector3[], lite: boolean) {
  if (!vents.length) return null
  const count = lite ? 6 : 10
  const reach = lite ? 145 : 235
  const geometry = new THREE.PlaneGeometry(1, 1)
  const time = { value: 0 }
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { seconds: time, wind: { value: ATMOSPHERE.wind }, reach: { value: reach }, layers: { value: count } },
    vertexShader: /* glsl */ `
      uniform float seconds, reach, layers;
      uniform vec2 wind;
      varying vec2 coord;
      varying float opacity;
      void main() {
        vec3 origin = instanceMatrix[3].xyz;
        float dist = distance(origin.xz, cameraPosition.xz);
        float seed = dot(origin.xz, vec2(0.13, 0.37));
        float age = fract(seconds * 0.19 + seed + float(gl_InstanceID) / layers);
        float curl = sin(seed + seconds * 1.4 - age * 5.0);
        float radius = 0.35 + age * (1.65 + 0.25 * curl);
        vec3 centre = origin;
        centre.y += 6.5 * age;
        centre.xz += age * (wind * age * 4.4 + vec2(curl, cos(seed + seconds - age * 3.0)) * 0.52);
        vec4 view = viewMatrix * vec4(centre, 1.0);
        view.xy += position.xy * radius * 2.0;
        coord = position.xy * 2.0;
        opacity = smoothstep(0.0, 0.12, age) * (1.0 - smoothstep(0.16, 1.0, age))
          * (1.0 - smoothstep(reach * 0.66, reach, dist)) * (1.85 / layers);
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 coord;
      varying float opacity;
      void main() {
        float alpha = opacity * (1.0 - smoothstep(0.0, 1.0, dot(coord, coord)));
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(vec3(0.73, 0.79, 0.84), alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new THREE.InstancedMesh(geometry, material, vents.length * count)
  mesh.name = 'chimney-drift'
  mesh.visible = false
  mesh.frustumCulled = false
  const matrix = new THREE.Matrix4()
  vents.forEach((v, i) => {
    matrix.makeTranslation(v.x, v.y, v.z)
    for (let j = 0; j < count; j++) mesh.setMatrixAt(i * count + j, matrix)
  })
  return {
    mesh,
    update(camera: { x: number; z: number }) {
      mesh.visible = vents.some(v => (v.x - camera.x) ** 2 + (v.z - camera.z) ** 2 < reach * reach)
      time.value = (performance.now() * 0.001) % 10000
    },
    dispose() {
      mesh.dispose()
      geometry.dispose()
      material.dispose()
    },
  }
}
