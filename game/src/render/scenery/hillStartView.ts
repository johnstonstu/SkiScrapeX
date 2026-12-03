/**
 * Start banners over the hill starts (app/hillStarts.ts): blue "TIMED RUN"
 * over the top of each featured timed run, orange "PARK ATTACK" over each
 * park's drop-in, each on two posts. Instanced, so every banner of a kind and
 * every post are one draw each.
 */
import * as THREE from 'three'
import { HILL_START, type HillStart } from '../../app/hillStarts'

type HeightAt = (x: number, z: number) => number

const LOOK: Record<HillStart['kind'], { text: string; colour: string }> = {
  time: { text: 'TIMED RUN · START', colour: '#1f5fbf' },
  park: { text: 'PARK ATTACK · START', colour: '#e0661c' },
}
/** Banner bottom above the snow, metres, and its height. */
const CLEAR = 2.7
const TALL = 0.95

function bannerTexture(text: string, colour: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 96
  const g = canvas.getContext('2d')!
  g.fillStyle = colour
  g.fillRect(0, 0, 1024, 96)
  g.fillStyle = '#ffffff'
  g.fillRect(0, 0, 1024, 6)
  g.fillRect(0, 90, 1024, 6)
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.font = '900 60px system-ui, sans-serif'
  g.fillText(text, 512, 50)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

export function createHillStartView(starts: readonly HillStart[], heightAt: HeightAt) {
  const group = new THREE.Group()
  group.name = 'hill-starts'
  const owned: { dispose(): void }[] = []
  const keep = <T extends { dispose(): void }>(thing: T) => (owned.push(thing), thing)
  const span = HILL_START.halfWidth * 2
  const matrix = new THREE.Matrix4()
  const turn = new THREE.Quaternion()
  const up = new THREE.Vector3(0, 1, 0)
  const scale = new THREE.Vector3(1, 1, 1)
  const at = new THREE.Vector3()

  const postGeometry = keep(new THREE.CylinderGeometry(0.08, 0.1, 1, 8).translate(0, 0.5, 0))
  const posts = new THREE.InstancedMesh(postGeometry, keep(new THREE.MeshLambertMaterial({ color: 0x2a2d31 })), starts.length * 2)
  posts.castShadow = true
  let post = 0
  for (const kind of ['time', 'park'] as const) {
    const mine = starts.filter((start) => start.kind === kind)
    if (!mine.length) continue
    const { text, colour } = LOOK[kind]
    const banners = new THREE.InstancedMesh(
      keep(new THREE.PlaneGeometry(span, TALL)),
      keep(new THREE.MeshLambertMaterial({ map: keep(bannerTexture(text, colour)), side: THREE.DoubleSide })),
      mine.length,
    )
    mine.forEach((start, i) => {
      const ends = [-1, 1].map((k) => ({ x: start.x - start.dirZ * k * (span / 2), z: start.z + start.dirX * k * (span / 2) }))
      const base = Math.max(...ends.map((end) => heightAt(end.x, end.z)))
      // Face up the hill, toward the rider coming to the start.
      turn.setFromAxisAngle(up, Math.atan2(-start.dirX, -start.dirZ))
      banners.setMatrixAt(i, matrix.compose(at.set(start.x, base + CLEAR + TALL / 2, start.z), turn, scale.set(1, 1, 1)))
      for (const end of ends) {
        const y = heightAt(end.x, end.z) - 0.2
        posts.setMatrixAt(post++, matrix.compose(at.set(end.x, y, end.z), turn.identity(), scale.set(1, base + CLEAR + TALL - y, 1)))
      }
    })
    banners.computeBoundingSphere()
    group.add(banners)
  }
  posts.count = post
  posts.computeBoundingSphere()
  group.add(posts)

  return {
    object: group,
    dispose() {
      for (const thing of owned) thing.dispose()
    },
  }
}
