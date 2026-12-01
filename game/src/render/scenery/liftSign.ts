/**
 * The enamel "Quickdraw Quad" panel on the nose of the Quickdraw top terminal,
 * facing the chairs as they come up the line (and the opening film's ride).
 * Art: winter-resort-02/quickdraw-quad.webp from the asset library, four riders
 * on one quad chair; tools/assets/game_textures.py makes the 1024 px game copy.
 */
import * as THREE from 'three'
import { applyTextureBudget } from '../textureBudget'

/** Panel size in metres: the art is 3:1. */
export const QUICKDRAW_SIGN = { width: 3, height: 1, depth: 0.06 } as const
/**
 * Where it hangs in the terminal's frame (tools/blender/build_lifts.py: +Z down
 * the line, housing band from y 5.0 to 5.85 and nose at z 10). It stands just
 * proud of the curved nose and covers the small maker's plate there.
 */
export const QUICKDRAW_SIGN_AT = { y: 5.6, z: 10.16 } as const

const FILE = 'textures/signs/quickdraw-quad.webp'

export function quickdrawSign(mirroredParent: boolean) {
  const face = new THREE.MeshStandardMaterial({ color: 0x1b2a6b, roughness: 0.55 })
  const geometry = new THREE.BoxGeometry(QUICKDRAW_SIGN.width, QUICKDRAW_SIGN.height, QUICKDRAW_SIGN.depth)
  // BoxGeometry face order: +X, -X, +Y, -Y, +Z, -Z, four vertices each. The art goes on
  // +Z, toward the chairs; the edges and back sample one texel of the enamel rim, so the
  // whole panel is one material and one draw call.
  const uv = geometry.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) if (Math.floor(i / 4) !== 4) uv.setXY(i, 0.004, 0.5)
  geometry.clearGroups()
  const mesh = new THREE.Mesh(geometry, face)
  mesh.name = 'hood_quickdraw_sign'
  mesh.userData.hood = true
  // A 6 cm panel under the housing's own shadow: not worth a shadow pass of its own.
  mesh.userData.noShadow = true
  mesh.position.set(0, QUICKDRAW_SIGN_AT.y, QUICKDRAW_SIGN_AT.z)
  // The top terminal is mirrored (liftView.ts); mirror the panel back so the words read.
  if (mirroredParent) mesh.scale.x = -1
  let texture: THREE.Texture | null = null
  let disposed = false
  new THREE.TextureLoader()
    .loadAsync(`${import.meta.env.BASE_URL}${FILE}`)
    .then((loaded) => {
      if (disposed) {
        loaded.dispose()
        return
      }
      loaded.colorSpace = THREE.SRGBColorSpace
      applyTextureBudget(loaded)
      texture = loaded
      face.map = loaded
      face.color.set(0xffffff)
      face.needsUpdate = true
    })
    .catch((error: unknown) => console.warn(`Quickdraw sign ${FILE} failed to load; the panel stays plain navy.`, error))
  return {
    object: mesh,
    dispose() {
      disposed = true
      texture?.dispose()
      face.dispose()
      geometry.dispose()
    },
  }
}
