import * as THREE from 'three'

/**
 * The paint on every sign face: lit like the snow around it, plus a little
 * of its own colour so a board in the shade of its posts still reads (the
 * summit board faces away from the afternoon sun). One material recipe for
 * trail heads, the summit board, park boards, notices and banners, so no
 * sign glows while the next one sits grey.
 */
export const SIGN_GLOW = 0.32

export function signPaint(map: THREE.Texture, options: { doubleSide?: boolean } = {}): THREE.MeshLambertMaterial {
  return new THREE.MeshLambertMaterial({
    map,
    emissive: 0xffffff,
    emissiveMap: map,
    emissiveIntensity: SIGN_GLOW,
    side: options.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
  })
}
