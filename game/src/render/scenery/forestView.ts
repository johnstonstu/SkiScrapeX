import * as THREE from 'three'
import { Species, type Forest, type Tree } from '../../world/forest'
import { nearTreePool } from './nearTrees'
import { ridgeWind } from './ridgeWind'
import { compactTreeShapes, distantTree, treeShapes } from './treeShapes'
import { cardFor, cardGeometry, cardMaterial, TREE_CARDS, type CardZone } from './treeCards'

/** Metres a chunk must move past the near distance before it drops back to stand-ins. */
const NEAR_HYSTERESIS = 30
/**
 * Side of the square tiles that merge far chunks, metres (4 x 4 forest chunks,
 * 2 x 2 apron chunks). A tile whose chunks are all past `mid` draws as one batch.
 */
const FAR_TILE = 768

export interface ForestDetail {
  /** Full conifer inside this radius, metres. */
  near: number
  /** Simple cone out to here at `midShare` of the trees. */
  mid: number
  midShare: number
  /** Share of trees drawn past `mid`. */
  farShare: number
  compact?: boolean
  /** Two-cone stand-ins without a trunk (8 triangles instead of 20) between `near` and `mid`. */
  leanStandIns?: boolean
  /**
   * Full conifers only in chunks whose nearest edge is within this distance (m)
   * of the camera; the rest of the `near` ring uses the compact shapes (about a
   * third of the triangles), so no compact tree is ever closer than this.
   * Unset: full to `near`.
   */
  fullNear?: number
  /** Past this distance (m) stand-ins drop to the lean two-cone shape even when `leanStandIns` is off. */
  leanFrom?: number
}


/**
 * Instanced trees. Far away each chunk is one batch of a two-cone stand-in,
 * tinted by species and thinned with distance. Chunks inside `near` hand their
 * trees to instanced pools per species. Dense desktop stands have separate
 * bounds for camera and shadow culling. Low keeps one draw per species.
 * Past `mid`, chunks are drawn together a tile at a time (FAR_TILE),
 * the same trees in one draw call instead of one per chunk.
 */
/**
 * Camera and skier positions for the sight-line fade, shared by every forest
 * material. main.ts writes them once per frame.
 */
export const SIGHT_LINE = { from: { value: new THREE.Vector3() }, to: { value: new THREE.Vector3(0, -1e6, 0) } }

/** Screen-door fade near the camera and on the camera-to-skier sight line (see SIGHT_LINE). */
export function patchSightFade(material: THREE.Material, crownShade: boolean) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSightFrom = SIGHT_LINE.from
    shader.uniforms.uSightTo = SIGHT_LINE.to
    shader.uniforms.uRidgeWind = ridgeWind
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vCamDist;\nvarying vec3 vWorld;\nvarying float vTreeHeight;')
      .replace(
        '#include <project_vertex>',
        `vTreeKeep = 1.0;
        #ifdef USE_INSTANCING
          // Bend the crown and its snow together. Rotate the prevailing wind
          // into each tree's local frame, leaving the trunk foot stationary.
          vec2 foot = instanceMatrix[3].xz;
          vec2 delta = foot - cameraPosition.xz;
          float r2 = dot(delta, delta);
          // Fade a close tree as a unit so the back of a bough doesn't
          // hang in midair after the front snow has dissolved.
          if (r2 < 225.0) {
            vec3 line = uSightTo - cameraPosition;
            float span = dot(line.xz, line.xz);
            if (span > 1.0 && span < 400.0) {
              float along = dot(delta, line.xz) / span;
              float t = clamp(along, 0.0, 1.0);
              float height = cameraPosition.y + t * line.y - instanceMatrix[3].y;
              if (height > -0.5 && height < instanceMatrix[1].y + 0.5) {
                float separation = length(delta - t * line.xz);
                // Let the whole crown return across the rider plane instead
                // of snapping solid at the feet while the centre is cut out.
                float ahead = (along - 1.0) * sqrt(span);
                vTreeKeep = max(smoothstep(2.1, 3.2, separation), smoothstep(-0.45, 1.25, ahead));
              }
            }
          }
          if (r2 < 10000.0 && position.y > 0.14) {
            float phase = dot(foot, vec2(0.27, 0.19));
            float sway = sin(uRidgeWind.x * 1.75 - phase) + 0.34 * sin(uRidgeWind.x * 3.9 + phase * 2.8);
            float bend = (0.007 + 0.022 * uRidgeWind.z) * (0.7 + sway) * uRidgeWind.w;
            float crown = max(0.0, position.y - 0.14);
            vec2 wind = vec2(0.87, 0.49);
            vec2 localWind = vec2(dot(instanceMatrix[0].xz, wind), dot(instanceMatrix[2].xz, wind));
            transformed.xz += localWind / max(1.0, instanceMatrix[1].y) * bend * crown * crown
              * (1.0 - smoothstep(1600.0, 10000.0, r2));
          }
        #endif
        #include <project_vertex>
        vTreeHeight = position.y;
        vCamDist = -mvPosition.z;
        vec4 worldPoint = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          worldPoint = instanceMatrix * worldPoint;
        #endif
        vWorld = (modelMatrix * worldPoint).xyz;`,
      )
    shader.vertexShader = 'uniform vec4 uRidgeWind; uniform vec3 uSightTo; varying float vTreeKeep;\n' + shader.vertexShader
    let fragment = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vCamDist;\nvarying vec3 vWorld;\nvarying float vTreeHeight;\nuniform vec3 uSightFrom;\nuniform vec3 uSightTo;')
    // Crowns are darker inside and low down, where branches shade each other (shapes are unit height).
    if (crownShade) fragment = fragment
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb *= mix(0.72, 1.06, smoothstep(0.08, 0.95, vTreeHeight));`)
      .replace('#include <opaque_fragment>', `// Snow reflects sky even on the shaded side of a bough.
        float frost = smoothstep(0.21, 0.78, diffuseColor.b);
        outgoingLight += frost * vec3(0.095, 0.135, 0.18) * diffuseColor.rgb;
        // Cool reflected light in the lower canopy keeps the needle tips
        // distinct from the spaces between tiers, even in flat weather.
        float bounce = (1.0 - frost) * (1.0 - smoothstep(0.45, 1.0, vTreeHeight));
        outgoingLight += bounce * vec3(0.008, 0.018, 0.025);
        #include <opaque_fragment>`)
    shader.fragmentShader = 'varying float vTreeKeep;\n' + fragment.replace(
      '#include <clipping_planes_fragment>',
      `#include <clipping_planes_fragment>
        // Beyond the last fade distance the entire fragment is opaque.
        if (vCamDist < 18.0 || vTreeKeep < 1.0) {
          vec3 sight = uSightTo - uSightFrom;
          float along = dot(vWorld - uSightFrom, sight) / max(dot(sight, sight), 1e-4);
          float off = length(vWorld - (uSightFrom + sight * clamp(along, 0.0, 1.0)));
          // 1 where the fragment is clear of the sight line (or past the skier).
          float clear = max(smoothstep(1.6, 3.6, off), step(0.96, along));
          // Shorten the speckled transition and leave a clear channel over the rider.
          float keep = mix(smoothstep(4.5, 7.5, vCamDist), 1.0, clear);
          // A fast chase shot can trail more than 7.5 m. Protect the rider's
          // silhouette at that distance too, without cutting into the backdrop.
          // Protect the helmet and feet right up to the rider. Let the
          // canopy return just beyond them, without erasing trees ahead.
          float core = max(smoothstep(1.12, 1.85, off), smoothstep(0.995, 1.04, along));
          if (dot(sight, sight) < 1.0) core = 1.0;
          keep = min(keep, max(core, smoothstep(12.0, 18.0, vCamDist)));
          keep = min(vTreeKeep, smoothstep(0.2, 0.8, keep)) * smoothstep(1.0, 1.55, vCamDist);
          float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          if (keep < 1.0 && dither > keep) discard;
        }`,
    )
  }
  material.customProgramCacheKey = () => `forest-fade${crownShade ? '-crown' : ''}`
}

/**
 * `cards`: the forest card trial (treeCards.ts). Near trees inside the zone are
 * drawn as painted cut-outs once the atlas has loaded; null leaves the forest as it was.
 */
export function createForestView(forest: Forest, detail: ForestDetail, zone: CardZone | null = null) {
  // Compact trees mean Low, which has no MSAA: the cut-outs' needle and branch edges alias
  // into flicker there (about 4x the mesh forest in a slow pan), so Low keeps its meshes.
  const cards = detail.compact ? null : zone
  const group = new THREE.Group()
  group.name = 'forest'
  const shapes = detail.compact ? compactTreeShapes() : treeShapes()
  // Near trees past `fullNear` use the compact shapes (when the full ones are in use).
  // (`detail` is live: the view distance setting rescales it.)
  const outerShapes = !detail.compact && detail.fullNear !== undefined ? compactTreeShapes() : null
  const fullNear = () => (outerShapes && detail.fullNear !== undefined ? detail.fullNear : Infinity)
  const simple = detail.leanStandIns ? distantTree(2) : distantTree(3, true)
  const lean = detail.leanStandIns ? simple : distantTree(2)
  const leanFrom = () => (detail.leanStandIns ? 0 : (detail.leanFrom ?? Infinity))
  // Past `mid`, a single cone (4 triangles instead of 12) is plenty.
  const lowest = distantTree(1)
  // Boughs are single sheets of needles, seen from above and from underneath.
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })
  // Trees dissolve (screen-door dither) only where they would hide the skier:
  // within a few metres of the camera-to-skier sight line, between the two.
  // Trees beside the camera stay solid, so orbit and aerial views keep their
  // forest. Anything closer than about 1.5 m still fades so the camera never
  // sits inside a crown.
  patchSightFade(material, true)
  // Card trial: one instanced pool per cut-out, filled with the zone's near trees once the atlas is in.
  let cardsReady = false
  let refill = false
  const cardMat = cards
    ? cardMaterial(() => {
      cardsReady = true
      refill = true
    })
    : null
  if (cardMat) patchSightFade(cardMat, false)
  const cardShapes = cardMat ? TREE_CARDS.map(cardGeometry) : []
  const cardPools = cardShapes.map((shape) => {
    const mesh = new THREE.InstancedMesh(shape, cardMat!, 1)
    // Compile the same per-instance colour variant we use on the chair ride,
    // even when the initial camera has no painted trees in range.
    mesh.setColorAt(0, new THREE.Color(0xffffff))
    mesh.name = 'tree-cards'
    mesh.count = 0
    mesh.visible = false
    mesh.castShadow = true
    mesh.frustumCulled = false
    group.add(mesh)
    return mesh
  })
  /** The card this tree is drawn as now, or -1. */
  const cardOf = (tree: Tree) => (cardsReady ? cardFor(tree, cards) : -1)
  const transform = new THREE.Object3D()
  const color = new THREE.Color()
  const matrixOf = (tree: Tree) => {
    transform.position.set(tree.x, tree.y - 0.3, tree.z)
    transform.rotation.set(0, tree.rotation, 0)
    const girth = 1 + 0.12 * Math.sin(tree.rotation * 2)
    transform.scale.set(tree.height * girth, tree.height, tree.height * girth)
    transform.updateMatrix()
    return transform.matrix
  }
  // Distant stand-ins take a species tint; near shapes carry their own colours.
  const farTint = (tree: Tree) => {
    color.setScalar(tree.tone)
    if (tree.species === Species.Ghost) color.setRGB(1.5, 1.55, 1.6)
    else if (tree.species === Species.Snag) color.setRGB(1.1, 1.05, 1)
    else if (tree.species === Species.Fir) color.multiplyScalar(1.05)
    else {
      // Soft frost lift so distant spruce/pine/krummholz aren't pure dark green.
      color.r = color.r * 0.78 + 0.22 * 0.78
      color.g = color.g * 0.78 + 0.22 * 0.85
      color.b = color.b * 0.78 + 0.22 * 0.9
    }
    return color
  }
  /** `ring`: 0 stand-ins, 1 full near trees, 2 compact near trees. */
  interface Batch { far: THREE.InstancedMesh; trees: Tree[]; cx: number; cz: number; y: number; n: number; near: boolean; ring: 0 | 1 | 2; distant: boolean }
  const batches: Batch[] = []
  for (const chunk of forest.chunks) {
    const n = chunk.trees.length
    if (!n) continue
    const far = new THREE.InstancedMesh(simple, material, n)
    let y = 0
    chunk.trees.forEach((tree, i) => {
      // Snags and pines read thinner from afar.
      const m = matrixOf(tree)
      if (tree.species === Species.Snag || tree.species === Species.Pine) m.scale(new THREE.Vector3(0.6, 1, 0.6))
      far.setMatrixAt(i, m)
      far.setColorAt(i, farTint(tree))
      y += tree.y
    })
    far.instanceMatrix.needsUpdate = true
    if (far.instanceColor) far.instanceColor.needsUpdate = true
    far.computeBoundingSphere()
    far.castShadow = true
    far.count = 0
    group.add(far)
    batches.push({ far, trees: chunk.trees, cx: chunk.cx, cz: chunk.cz, y: y / n, n, near: false, ring: 0, distant: false })
  }

  // Far tiles: each holds the `farShare` of every member chunk's stand-ins, copied
  // from the chunks' own instance buffers, so a merged tile draws exactly what its
  // chunks would. Rebuilt only when the share changes (the view distance setting).
  const tileMembers = new Map<string, Batch[]>()
  for (const batch of batches) {
    const key = `${Math.floor(batch.cx / FAR_TILE)},${Math.floor(batch.cz / FAR_TILE)}`
    const list = tileMembers.get(key) ?? []
    list.push(batch)
    tileMembers.set(key, list)
  }
  const tiles: { members: Batch[]; mesh: THREE.InstancedMesh | null; share: number }[] = []
  for (const members of tileMembers.values()) if (members.length > 1) tiles.push({ members, mesh: null, share: -1 })
  const buildTile = (tile: (typeof tiles)[number]) => {
    const keep = (batch: Batch) => Math.ceil(batch.n * detail.farShare)
    const total = tile.members.reduce((sum, batch) => sum + keep(batch), 0)
    if (!tile.mesh || tile.mesh.instanceMatrix.count < total) {
      if (tile.mesh) {
        group.remove(tile.mesh)
        tile.mesh.dispose()
      }
      tile.mesh = new THREE.InstancedMesh(lowest, material, total)
      tile.mesh.castShadow = true
      tile.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(total * 3), 3)
      group.add(tile.mesh)
    }
    const matrices = tile.mesh.instanceMatrix.array as Float32Array
    const colours = tile.mesh.instanceColor!.array as Float32Array
    let at = 0
    for (const batch of tile.members) {
      const k = keep(batch)
      matrices.set((batch.far.instanceMatrix.array as Float32Array).subarray(0, k * 16), at * 16)
      colours.set((batch.far.instanceColor!.array as Float32Array).subarray(0, k * 3), at * 3)
      at += k
    }
    tile.mesh.count = total
    tile.mesh.instanceMatrix.needsUpdate = true
    tile.mesh.instanceColor!.needsUpdate = true
    tile.mesh.computeBoundingSphere()
    tile.share = detail.farShare
  }

  const rings = (outerShapes ? [shapes, outerShapes] : [shapes]).map((set, index) =>
    set.map(shape => nearTreePool(group, shape, material, index === 0 && !!outerShapes, matrixOf)))
  const fillPools = () => {
    rings.forEach((pools, r) => {
      const bySpecies: Tree[][] = pools.map(() => [])
      for (const batch of batches) {
        if (batch.ring !== r + 1) continue
        for (const tree of batch.trees) {
          if (cardOf(tree) < 0) bySpecies[tree.species].push(tree)
        }
      }
      pools.forEach((pool, species) => pool.fill(bySpecies[species]))
    })
    if (!cardPools.length) return
    const picked: Tree[][] = cardPools.map(() => [])
    for (const batch of batches) {
      if (!batch.near) continue
      for (const tree of batch.trees) {
        const card = cardOf(tree)
        if (card >= 0) picked[card].push(tree)
      }
    }
    cardPools.forEach((pool, card) => {
      let mesh = pool
      if (picked[card].length > mesh.instanceMatrix.count) {
        mesh = new THREE.InstancedMesh(cardShapes[card], cardMat!, Math.ceil(picked[card].length * 1.4))
        mesh.name = 'tree-cards'
        mesh.castShadow = true
        mesh.frustumCulled = false
        group.remove(pool)
        pool.dispose()
        group.add(mesh)
        cardPools[card] = mesh
      }
      picked[card].forEach((tree, i) => {
        // Cut-outs are painted at their own proportions: no girth wobble.
        transform.position.set(tree.x, tree.y - 0.3, tree.z)
        transform.rotation.set(0, tree.rotation, 0)
        transform.scale.setScalar(tree.height)
        transform.updateMatrix()
        mesh.setMatrixAt(i, transform.matrix)
        // Per-tree tone like the mesh trees (the card material's glow does the brightness match).
        mesh.setColorAt(i, color.setScalar(1 + 0.6 * (tree.tone - 0.75)))
      })
      mesh.count = picked[card].length
      mesh.visible = mesh.count > 0
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    })
  }

  let drawn = 0
  return {
    object: group,
    get drawn() {
      return drawn
    },
    update(camera: THREE.Vector3) {
      drawn = 0
      let changed = false
      const fullTo = fullNear()
      const leanPast = leanFrom()
      for (const batch of batches) {
        const d = Math.hypot(batch.cx - camera.x, batch.cz - camera.z, (batch.y - camera.y) * 0.5)
        // Hysteresis: a camera hovering at the boundary (lift bob, orbit sway) must not
        // flip a chunk every frame, because each flip refills and re-uploads every near tree.
        const near = batch.near ? d < detail.near + NEAR_HYSTERESIS : d < detail.near
        // Measured to the chunk's nearest edge: chunks are wide, and a tree near the camera must be full.
        const half = forest.chunkSize / 2
        const gap = Math.hypot(Math.max(0, Math.abs(batch.cx - camera.x) - half), Math.max(0, Math.abs(batch.cz - camera.z) - half))
        const full = batch.ring === 1 ? gap < fullTo + NEAR_HYSTERESIS : gap < fullTo
        const ring = near ? (full ? 1 : 2) : 0
        if (near !== batch.near || ring !== batch.ring) {
          batch.near = near
          batch.ring = ring
          changed = true
        }
        const skier = SIGHT_LINE.to.value
        const playerGap = Math.hypot(Math.max(0, Math.abs(batch.cx - skier.x) - forest.chunkSize / 2),
          Math.max(0, Math.abs(batch.cz - skier.z) - forest.chunkSize / 2))
        const closeToSkier = playerGap < 40
        if (near) {
          batch.far.count = 0
          drawn += batch.n
        } else if (closeToSkier) {
          batch.far.count = batch.n
        } else if (d < detail.mid) {
          const t = (d - detail.near) / (detail.mid - detail.near)
          batch.far.count = Math.ceil(batch.n * (1 - t * (1 - detail.midShare)))
        } else {
          batch.far.count = Math.ceil(batch.n * detail.farShare)
        }
        batch.distant = !near && !closeToSkier && d >= detail.mid
        const geometry = batch.distant ? lowest : d > leanPast ? lean : simple
        if (batch.far.geometry !== geometry) batch.far.geometry = geometry
        batch.far.visible = batch.far.count > 0
        drawn += batch.far.count
      }
      for (const tile of tiles) {
        const merged = tile.members.every((batch) => batch.distant)
        if (merged) {
          if (tile.share !== detail.farShare) buildTile(tile)
          for (const batch of tile.members) batch.far.visible = false
        }
        if (tile.mesh) tile.mesh.visible = merged && tile.mesh.count > 0
      }
      if (changed || refill) {
        refill = false
        fillPools()
      }
    },
    dispose() {
      for (const shape of shapes) shape.dispose()
      for (const shape of outerShapes ?? []) shape.dispose()
      simple.dispose()
      if (lean !== simple) lean.dispose()
      lowest.dispose()
      material.dispose()
      for (const batch of batches) batch.far.dispose()
      for (const tile of tiles) tile.mesh?.dispose()
      for (const pools of rings) for (const pool of pools) pool.dispose()
      for (const shape of cardShapes) shape.dispose()
      for (const mesh of cardPools) mesh.dispose()
      cardMat?.map?.dispose()
      cardMat?.dispose()
    },
  }
}

