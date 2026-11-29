/**
 * Backpack shoulder straps that lie on the skinned jacket.
 *
 * Each jacket style has its own chest shape (a puffer is deeper than a racer)
 * and the torso bends between the spine and chest bones, so a rigid strap
 * floats off some jackets and sinks into others. Instead the straps are
 * shrink-wrapped once per jacket: rays from outside the body find the jacket
 * surface along each strap's path in the bind pose, the ribbon sits just
 * outside it, and every strap vertex takes the skin weights of the jacket
 * vertex it lies on. Bound to the jacket's own skeleton, the straps then bend
 * with the jacket in every pose.
 */
import * as THREE from 'three'

/** How far the strap's underside sits off the jacket, metres (clears the garment's cloth ripple). */
const LIFT = 0.007
const THICK = 0.009
const WIDTH = 0.046

interface Hit {
  point: THREE.Vector3
  normal: THREE.Vector3
  skinIndex: THREE.Vector4
  skinWeight: THREE.Vector4
}

type Ray = { origin: THREE.Vector3; direction: THREE.Vector3 }

/** Strap paths in bind-pose rig space (metres; +Y up, +Z forward), as rays aimed at the body. */
function strapRays(side: number): Ray[] {
  const rays: Ray[] = []
  // Front: from the lower ribs up to the top of the chest, a little wider at the bottom.
  const front = 11
  for (let i = 0; i < front; i++) {
    const t = i / (front - 1)
    const y = 1.33 + t * 0.33
    const x = side * THREE.MathUtils.lerp(0.13, 0.118, t)
    rays.push({ origin: new THREE.Vector3(x, y, 0.6), direction: new THREE.Vector3(0, 0, -1) })
  }
  // Over the shoulder: rays around a hoop at the shoulder top, from the front to behind it.
  const hoop = new THREE.Vector3(side * 0.118, 1.62, -0.03)
  const over = 9
  for (let i = 1; i <= over; i++) {
    const a = (i / over) * Math.PI * 0.72
    const dir = new THREE.Vector3(0, Math.sin(a), Math.cos(a))
    rays.push({ origin: hoop.clone().addScaledVector(dir, 0.6), direction: dir.negate() })
  }
  return rays
}

/** The sternum strap, across the chest between the two shoulder straps. */
function sternumRays(): Ray[] {
  const rays: Ray[] = []
  for (let i = 0; i <= 8; i++) {
    const x = THREE.MathUtils.lerp(0.124, -0.124, i / 8)
    rays.push({ origin: new THREE.Vector3(x, 1.49, 0.6), direction: new THREE.Vector3(0, 0, -1) })
  }
  return rays
}

/**
 * Straps follow the torso and the shoulders' blend into the arms, as the
 * jacket under them does, but not the collar's head weights or the loose
 * cloth bones: those would stretch a strap as the head turns or a hem swings.
 */
const FOLLOW = (name: string) => !/^(head|hood|pack|pom|cord_|hem_)/.test(name)

function torsoWeights(index: THREE.Vector4, weight: THREE.Vector4, bones: THREE.Bone[]) {
  const keep = [0, 1, 2, 3].map((k) => (FOLLOW(bones[index.getComponent(k)]?.name ?? 'head') ? weight.getComponent(k) : 0))
  const total = keep.reduce((a, b) => a + b, 0)
  if (total > 1e-4) {
    weight.set(keep[0] / total, keep[1] / total, keep[2] / total, keep[3] / total)
    return
  }
  const chest = Math.max(0, bones.findIndex((bone) => bone.name === 'chest'))
  index.set(chest, 0, 0, 0)
  weight.set(1, 0, 0, 0)
}

function castAll(rays: Ray[], target: THREE.Mesh, skinIndex: THREE.BufferAttribute, skinWeight: THREE.BufferAttribute, bones: THREE.Bone[]): Hit[] {
  const raycaster = new THREE.Raycaster()
  const hits: Hit[] = []
  for (const ray of rays) {
    raycaster.set(ray.origin, ray.direction)
    raycaster.far = 1.2
    const hit = raycaster.intersectObject(target, false)[0]
    if (!hit?.face) continue
    // Weights from the face corner nearest the hit (the jacket is dense enough for that).
    const bary = hit.barycoord ?? new THREE.Vector3(1, 0, 0)
    const corners = [hit.face.a, hit.face.b, hit.face.c]
    const nearest = corners[bary.x >= bary.y && bary.x >= bary.z ? 0 : bary.y >= bary.z ? 1 : 2]
    const normal = hit.face.normal.clone()
    // Keep the normal facing back along the ray, out of the body.
    if (normal.dot(ray.direction) > 0) normal.negate()
    const index = new THREE.Vector4().fromBufferAttribute(skinIndex, nearest)
    const weight = new THREE.Vector4().fromBufferAttribute(skinWeight, nearest)
    torsoWeights(index, weight, bones)
    hits.push({ point: hit.point.clone(), normal, skinIndex: index, skinWeight: weight })
  }
  // Smooth the normals along the path so the ribbon does not twist on single facets.
  return hits.map((hit, i) => {
    const n = hit.normal.clone()
    if (hits[i - 1]) n.add(hits[i - 1].normal)
    if (hits[i + 1]) n.add(hits[i + 1].normal)
    return { ...hit, normal: n.normalize() }
  })
}

/** A flat ribbon (top and both edges) along the hits; each corner carries its hit's skin weights. */
function ribbon(hits: Hit[], out: { positions: number[]; normals: number[]; skinIndex: number[]; skinWeight: number[]; index: number[] }) {
  if (hits.length < 2) return
  const base = out.positions.length / 3
  const tangent = new THREE.Vector3()
  const across = new THREE.Vector3()
  const p = new THREE.Vector3()
  const push = (v: THREE.Vector3, n: THREE.Vector3, hit: Hit) => {
    out.positions.push(v.x, v.y, v.z)
    out.normals.push(n.x, n.y, n.z)
    out.skinIndex.push(hit.skinIndex.x, hit.skinIndex.y, hit.skinIndex.z, hit.skinIndex.w)
    out.skinWeight.push(hit.skinWeight.x, hit.skinWeight.y, hit.skinWeight.z, hit.skinWeight.w)
  }
  hits.forEach((hit, i) => {
    const a = hits[Math.max(0, i - 1)].point
    const b = hits[Math.min(hits.length - 1, i + 1)].point
    tangent.subVectors(b, a).normalize()
    across.crossVectors(tangent, hit.normal).normalize()
    const sideNormal = across.clone()
    // Four corners per station: outer left/right (top face), inner left/right (on the jacket).
    for (const [s, h] of [[-1, LIFT + THICK], [1, LIFT + THICK], [-1, LIFT], [1, LIFT]] as const) {
      p.copy(hit.point).addScaledVector(across, (s * WIDTH) / 2).addScaledVector(hit.normal, h)
      push(p, h > LIFT ? hit.normal : sideNormal.clone().multiplyScalar(s), hit)
    }
  })
  for (let i = 0; i < hits.length - 1; i++) {
    const o = base + i * 4
    const n = o + 4
    // Top face, then each edge (top corner to inner corner).
    out.index.push(o, o + 1, n, o + 1, n + 1, n)
    out.index.push(o + 2, o, n + 2, o, n, n + 2)
    out.index.push(o + 1, o + 3, n + 1, o + 3, n + 3, n + 1)
  }
}

/**
 * Builds the straps for one jacket. `jacket` must hold bind-pose (rig space)
 * geometry with skinIndex/skinWeight; the result shares its skeleton and bind
 * matrix, so call it after the jacket has been bound.
 */
export function buildPackStraps(jacket: THREE.SkinnedMesh, material: THREE.Material): THREE.SkinnedMesh | null {
  const geometry = jacket.geometry
  const skinIndex = geometry.getAttribute('skinIndex') as THREE.BufferAttribute | undefined
  const skinWeight = geometry.getAttribute('skinWeight') as THREE.BufferAttribute | undefined
  if (!skinIndex || !skinWeight) return null
  // A plain mesh over the same geometry raycasts the bind pose, not the current pose.
  const target = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))
  target.updateMatrixWorld(true)
  const out = { positions: [] as number[], normals: [] as number[], skinIndex: [] as number[], skinWeight: [] as number[], index: [] as number[] }
  const bones = jacket.skeleton.bones
  for (const side of [1, -1]) ribbon(castAll(strapRays(side), target, skinIndex, skinWeight, bones), out)
  ribbon(castAll(sternumRays(), target, skinIndex, skinWeight, bones), out)
  ;(target.material as THREE.Material).dispose()
  if (!out.index.length) return null
  const strapGeometry = new THREE.BufferGeometry()
  strapGeometry.setAttribute('position', new THREE.Float32BufferAttribute(out.positions, 3))
  strapGeometry.setAttribute('normal', new THREE.Float32BufferAttribute(out.normals, 3))
  strapGeometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(out.skinIndex, 4))
  strapGeometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(out.skinWeight, 4))
  strapGeometry.setIndex(out.index)
  const straps = new THREE.SkinnedMesh(strapGeometry, material)
  straps.name = 'pack-straps'
  straps.castShadow = true
  straps.bind(jacket.skeleton, jacket.bindMatrix)
  straps.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 1.5)
  return straps
}
