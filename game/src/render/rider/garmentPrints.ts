/**
 * Printed fabric for the jacket's base panels: flannel check, camo, knit, 90s
 * and 80s prints, houndstooth, tie-dye, leopard, topo lines and pixel camo. Each print is a small greyscale tile (models/rider/patterns/,
 * generated with Codex imagegen and made seamless by tools/assets/tile_texture.py;
 * prompts in tools/assets/prompts/). Grey picks between the outfit's base colour
 * (white) and the print's ink (black), so prints follow the player's colours.
 *
 * The garments' UVs are smart-projected islands (rotated, cut at many seams),
 * so the print is laid on in the rest pose instead: three planar projections
 * blended by the rest-pose normal, at `tile` metres per repeat.
 *
 * Tiles load the first time a rider wears them; until then the jacket is plain.
 */
import * as THREE from 'three'
import { applyTextureBudget } from '../textureBudget'

export type GarmentPrint = 'none' | 'buffalo' | 'camo' | 'knit' | 'retro' | 'houndstooth' | 'tiedye' | 'stripes80' | 'leopard' | 'topo' | 'pixelcamo'
export const GARMENT_PRINTS: GarmentPrint[] = ['none', 'buffalo', 'camo', 'knit', 'retro', 'houndstooth', 'tiedye', 'stripes80', 'leopard', 'topo', 'pixelcamo']
export const PRINT_LABELS: Record<GarmentPrint, string> = {
  none: 'Plain', buffalo: 'Check', camo: 'Camo', knit: 'Knit', retro: '90s',
  houndstooth: 'Houndstooth', tiedye: 'Tie-dye', stripes80: '80s', leopard: 'Leopard', topo: 'Topo', pixelcamo: 'Pixel camo',
}

/** Which colour the dark parts of a tile print in. */
type Ink = 'dark' | 'light' | 'accent'

interface PrintSpec {
  file: string
  /** Metres of fabric per repeat of the tile. */
  tile: number
  ink: Ink
  /** Swap black and white first (the knit tile is white stitches on black). */
  invert?: boolean
  /** How far the ink goes toward its colour, 0..1. */
  strength: number
}

const SPECS: Record<Exclude<GarmentPrint, 'none'>, PrintSpec> = {
  buffalo: { file: 'buffalo.jpg', tile: 0.26, ink: 'dark', strength: 0.88 },
  camo: { file: 'camo.jpg', tile: 0.55, ink: 'accent', strength: 1 },
  knit: { file: 'knit.jpg', tile: 0.22, ink: 'light', invert: true, strength: 0.9 },
  retro: { file: 'retro.jpg', tile: 0.4, ink: 'accent', invert: true, strength: 1 }, // shapes on a black ground: the ground is the jacket colour
  houndstooth: { file: 'houndstooth.jpg', tile: 0.3, ink: 'dark', strength: 0.85 },
  tiedye: { file: 'tiedye.jpg', tile: 0.6, ink: 'accent', strength: 1 },
  stripes80: { file: 'stripes80.jpg', tile: 0.5, ink: 'accent', strength: 1 },
  leopard: { file: 'leopard.jpg', tile: 0.35, ink: 'dark', strength: 0.9 },
  topo: { file: 'topo.jpg', tile: 0.5, ink: 'dark', strength: 0.85 },
  pixelcamo: { file: 'pixelcamo.jpg', tile: 0.45, ink: 'accent', strength: 1 },
}

const INK_DARK = new THREE.Color('#1b1f24')
const INK_LIGHT = new THREE.Color('#f2f5f8')

/** Shared stand-in while nothing is printed: never resized, so it never hits "Texture is immutable". */
export const NO_PRINT = (() => {
  const texture = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1)
  texture.needsUpdate = true
  return texture
})()

const loaded = new Map<string, Promise<THREE.Texture | null>>()

function loadTile(file: string): Promise<THREE.Texture | null> {
  let pending = loaded.get(file)
  if (!pending) {
    pending = new THREE.TextureLoader()
      .loadAsync(`${import.meta.env.BASE_URL}models/rider/patterns/${file}`)
      .then((texture) => {
        texture.colorSpace = THREE.NoColorSpace // data: how much ink, not a colour
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping
        texture.minFilter = THREE.LinearMipmapLinearFilter
        texture.generateMipmaps = true
        applyTextureBudget(texture)
        return texture
      })
      .catch((error: unknown) => {
        loaded.delete(file) // try again next time
        console.warn(`Fabric print ${file} failed to load; the jacket stays plain.`, error)
        return null
      })
    loaded.set(file, pending)
  }
  return pending
}

/** The print uniforms one garment material carries. */
export function createPrintUniforms() {
  return {
    uPrint: { value: NO_PRINT as THREE.Texture },
    uPrintOn: { value: 0 },
    /** Repeats per metre. */
    uPrintScale: { value: 1 },
    uPrintInk: { value: new THREE.Color() },
    uPrintInvert: { value: 0 },
    uPrintStrength: { value: 1 },
  }
}
export type PrintUniforms = ReturnType<typeof createPrintUniforms>

/**
 * Point `slot` at `print` in these colours. Returns once the tile is on (at
 * once for 'none'); a later call wins if the player changes their mind first.
 */
export function applyPrint(slot: PrintUniforms, print: GarmentPrint | undefined, accent: THREE.ColorRepresentation): Promise<void> {
  const token = {}
  printTokens.set(slot, token)
  if (!print || print === 'none') {
    slot.uPrintOn.value = 0
    slot.uPrint.value = NO_PRINT
    return Promise.resolve()
  }
  const spec = SPECS[print]
  slot.uPrintScale.value = 1 / spec.tile
  slot.uPrintInk.value.copy(spec.ink === 'dark' ? INK_DARK : spec.ink === 'light' ? INK_LIGHT : new THREE.Color(accent))
  slot.uPrintInvert.value = spec.invert ? 1 : 0
  slot.uPrintStrength.value = spec.strength
  return loadTile(spec.file).then((texture) => {
    if (printTokens.get(slot) !== token) return
    slot.uPrint.value = texture ?? NO_PRINT
    slot.uPrintOn.value = texture ? 1 : 0
  })
}
const printTokens = new WeakMap<PrintUniforms, object>()

/** GLSL: how much base colour shows through the print at a rest-pose point (1 = all base). */
export const PRINT_GLSL = /* glsl */ `
uniform sampler2D uPrint;
uniform float uPrintOn;
uniform float uPrintScale;
uniform vec3 uPrintInk;
uniform float uPrintInvert;
uniform float uPrintStrength;
vec3 garmentPrint( vec3 base, vec3 restPos, vec3 restNormal ) {
  if ( uPrintOn < 0.5 ) return base;
  vec3 w = pow( abs( normalize( restNormal ) ), vec3( 6.0 ) );
  w /= w.x + w.y + w.z;
  vec3 q = restPos * uPrintScale;
  float tone = texture2D( uPrint, q.zy ).r * w.x + texture2D( uPrint, q.xz ).r * w.y + texture2D( uPrint, q.xy ).r * w.z;
  tone = mix( tone, 1.0 - tone, uPrintInvert );
  return mix( base, uPrintInk, ( 1.0 - tone ) * uPrintStrength );
}
`
