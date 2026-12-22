import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export interface PatioSign { name: string; width: number; frame: THREE.Matrix4 }

const timber = 0x69422b, dark = 0x342821, snow = 0xe7f2fa
const jackets = [0xc62f24, 0x1a7284, 0xe78c23, 0x465192, 0x578249]

/** All patio furniture and diners join the deck's single batch. Local +Z faces the hill. */
export function dressPatio(parts: THREE.BufferGeometry[], frame: THREE.Matrix4, length: number,
  lite: boolean, name: string, signs: PatioSign[]) {
  const add = (g: THREE.BufferGeometry, color: number, x: number, y: number, z: number) => {
    const c = new THREE.Color(color)
    const data = new Float32Array(g.getAttribute('position').count * 3)
    for (let i = 0; i < data.length; i += 3) c.toArray(data, i)
    g.setAttribute('color', new THREE.BufferAttribute(data, 3))
    parts.push(g.translate(x, y, z).applyMatrix4(frame))
  }
  // Store the pivot on the moving pieces only. The merged deck stays a single draw.
  const animate = (first: number, x: number, y: number, z: number, amplitude: number) => {
    const pivot = new THREE.Vector3(x, y, z).applyMatrix4(frame)
    for (let i = first; i < parts.length; i++) parts[i].userData.turn = [pivot.x, pivot.z, amplitude]
  }
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, color: number) =>
    add(new THREE.BoxGeometry(w, h, d), color, x, y, z)
  const round = (x: number, y: number, z: number, r: number, h: number, color: number) =>
    add(new THREE.CylinderGeometry(r * 0.9, r, h, lite ? 6 : 9), color, x, y, z)
  const accent = /inn/i.test(name) ? 0x164a48 : /saloon/i.test(name) ? 0x77311d : 0xab3025
  const span = Math.min(11, length - 0.6)
  const width = Math.min(span - 0.15, 5.8)
  // Braced log posts, brass lanterns and a snow-covered gable over the sign.
  for (const side of [-1, 1]) {
    const post = side * span / 2
    box(post, 1.53, 1.32, 0.19, 3.06, 0.19, dark)
    box(post, 0.39, 1.32, 0.32, 0.78, 0.32, 0x574d46)
    box(post, 0.81, 1.32, 0.37, 0.08, 0.37, snow)
    add(new THREE.BoxGeometry(1.38, 0.15, 0.15).rotateZ(side * -0.78), timber, post - side * 0.48, 2.44, 1.32)
    box(post, 2.12, 1.51, 0.18, 0.31, 0.18, 0xffc568)
    box(post, 2.31, 1.51, 0.26, 0.08, 0.26, dark)
    box(post, 1.93, 1.51, 0.24, 0.07, 0.24, dark)
    const half = width * 0.54
    const slope = -side * Math.atan2(0.84, half)
    const beam = Math.hypot(half, 0.84)
    add(new THREE.BoxGeometry(beam + 0.12, 0.16, 0.62).rotateZ(slope), dark, side * half / 2, 3.52, 1.32)
    add(new THREE.BoxGeometry(beam + 0.22, 0.18, 0.74).rotateZ(slope), snow, side * half / 2, 3.68, 1.32)
    add(new THREE.BoxGeometry(0.14, 0.82, 0.14).rotateZ(side * 0.84), timber, side * 0.36, 3.39, 1.32)
  }
  box(0, 3.48, 1.32, 0.17, 0.89, 0.17, dark)
  box(0, 2.95, 1.32, span + 0.3, 0.2, 0.24, timber)
  box(0, 3.1, 1.32, span + 0.4, 0.12, 0.32, snow)
  box(0, 2.6, 1.32, width + 0.12, 0.68, 0.12, dark)
  box(0, 2.6, 1.39, width, 0.58, 0.04, accent)
  signs.push({ name, width, frame: frame.clone().multiply(new THREE.Matrix4().makeTranslation(0, 2.6, 1.42)) })
  for (let i = 0; i <= 12; i++) {
    const x = (i / 12 - 0.5) * span
    if (Math.abs(x) < width / 2 + 0.12) continue
    box(x, 2.84, 1.32, 0.12, 0.19, 0.12, 0xffbf59)
  }
  // Striped pennants along the railing, clear of the sight line to the guests.
  const flags = Math.floor(length / 0.72)
  for (let i = 0; i < flags; i++) {
    const x = (i - (flags - 1) / 2) * 0.72
    const flag = new THREE.BufferGeometry()
    flag.setAttribute('position', new THREE.Float32BufferAttribute([-0.19, 0, 0, 0.04, -0.43, 0.08, 0.19, 0, 0], 3))
    flag.setAttribute('uv', new THREE.Float32BufferAttribute([0,1,0.5,0,1,1], 2))
    flag.setIndex([0, 1, 2])
    flag.computeVertexNormals()
    add(flag, [accent, 0xffbf52, 0x1e7781, snow][i % 4], x, 0.81, 1.52)
    animate(parts.length - 1, x, 0.81, 1.52, -1)
  }

  function diner(x: number, side: number, id: number) {
    const coat = jackets[id % jackets.length]
    const z = side * 0.63
    const boots = 0x1e2c40
    for (const s of [-1, 1]) {
      box(x + s * 0.1, 0.28, z - side * 0.27, 0.13, 0.47, 0.16, boots)
      box(x + s * 0.1, 0.51, z - side * 0.13, 0.15, 0.14, 0.37, boots)
      box(x + s * 0.21, 0.9, z - side * 0.12, 0.13, 0.16, 0.38, coat)
    }
    round(x, 0.8, z, 0.22, 0.58, coat)
    const head = parts.length
    round(x, 1.19, z - side * 0.035, 0.13, 0.25, id % 2 ? 0xbe8157 : 0xf0bd93)
    round(x, 1.32, z - side * 0.035, 0.15, 0.15, id % 2 ? 0x283753 : 0xf2b42c)
    box(x, 1.23, z - side * 0.155, 0.22, 0.09, 0.055, 0x243e50)
    animate(head, x, 1.19, z - side * 0.035, 0.52)
    round(x + 0.15, 0.86, side * 0.21, 0.052, 0.13, snow)
  }

  const seats = Math.floor(length / 3.3)
  for (let i = 0; i < seats; i++) {
    const x = (i - (seats - 1) / 2) * 3.3
    box(x, 0.75, 0, 1.65, 0.08, 0.78, timber)
    for (const s of [-1, 1]) {
      box(x, 0.42, s * 0.63, 1.65, 0.08, 0.32, timber)
      box(x + s * 0.65, 0.37, 0, 0.09, 0.74, 0.67, dark)
      box(x + s * 0.65, 0.33, 0, 0.1, 0.1, 1.53, dark)
    }
    if ((i + 1) % 3 === 0) {
      box(x, 0.83, 0, 1.64, 0.08, 0.76, snow)
      continue
    }
    diner(x - 0.3, -1, i + name.length)
    if (!lite || i % 2 === 0) diner(x + 0.29, 1, i + 2)
    if (i % 2 === 0) {
      round(x, 1.06, 0, 0.035, 2.12, dark)
      add(new THREE.CylinderGeometry(0.11, 1.22, 0.4, 10), accent, x, 2.15, 0)
      add(new THREE.CylinderGeometry(1.22, 1.22, 0.075, 10), snow, x, 1.94, 0)
    }
  }
}

export function patioMotion(parts: THREE.BufferGeometry[], material: THREE.MeshStandardMaterial) {
  const clock = { value: 0 }
  for (const part of parts) {
    const data = new Float32Array(part.getAttribute('position').count * 3)
    if (part.userData.turn) for (let i = 0; i < data.length; i += 3) data.set(part.userData.turn, i)
    part.setAttribute('aTurn', new THREE.BufferAttribute(data, 3))
  }
  material.onBeforeCompile = shader => {
    shader.uniforms.patioTime = clock
    shader.vertexShader = 'attribute vec3 aTurn; uniform float patioTime;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', `#include <begin_vertex>
      if (aTurn.z != 0.0) {
        float phase = dot(aTurn.xy, vec2(1.37, 2.21));
        if (aTurn.z < 0.0) {
          transformed.xz += vec2(0.085, 0.045) * (1.0 - uv.y) * (1.0 + sin(patioTime * 3.2 + phase));
        } else {
          float angle = aTurn.z * sin(patioTime * 0.91 + phase) * smoothstep(-0.65, 0.35, sin(patioTime * 1.7 + phase));
          mat2 turn = mat2(cos(angle), sin(angle), -sin(angle), cos(angle));
          transformed.xz = aTurn.xy + turn * (position.xz - aTurn.xy);
        }
      }`)
  }
  return clock
}

/** A single atlas for the names on the timber pergolas, using local resort data. */
export function patioSigns(signs: PatioSign[]) {
  if (!signs.length || typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = 768
  canvas.height = 96 * signs.length
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff1cb'
  ctx.font = 'bold 58px Georgia, serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const panels = signs.map(({ name, width, frame }, i) => {
    ctx.fillText(name.toUpperCase(), 384, 96 * i + 50, 712)
    const panel = new THREE.PlaneGeometry(width, 0.58).applyMatrix4(frame)
    const uv = panel.getAttribute('uv')
    for (let j = 0; j < uv.count; j++) uv.setY(j, 1 - (i + 1 - uv.getY(j)) / signs.length)
    return panel
  })
  const atlas = new THREE.CanvasTexture(canvas)
  atlas.colorSpace = THREE.SRGBColorSpace
  const geometry = mergeGeometries(panels)!
  panels.forEach(p => p.dispose())
  const material = new THREE.MeshBasicMaterial({ map: atlas, transparent: true, depthWrite: false })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'patio-signs'
  return { mesh, dispose() { geometry.dispose(); material.dispose(); atlas.dispose() } }
}
