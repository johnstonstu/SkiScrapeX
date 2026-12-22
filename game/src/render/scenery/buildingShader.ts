import type * as THREE from 'three'
import { STOREY } from '../../world/buildingStyle'

const STOREY_GLSL = STOREY.toFixed(2)
/** Extra light on walls from the sunlit snow around them, as a share of the sky light's ground colour. */
const BOUNCE = 0.9

/**
 * Wall dressing for the building shells, drawn in the fragment shader so a
 * whole cluster of buildings stays one draw call. Per-vertex attributes:
 *
 * - `aWall` (u, v, L, g): metres along the wall from its first corner, height
 *   above the wall's base, the wall's full length, local ground above the base.
 * - `aFace` (kind, siding, windows, doorU): kind 0 plain colour, 1 wall, 2
 *   gable or dormer front, 3 railing, 4 stone, 5 lamp glass (lit), 6 firewood
 *   ends (KIND in buildingShell.ts); siding 0-3 (+4 two-tone); window pattern
 *   (world/buildingStyle WINDOWS); door centre along the wall or -1.
 * - `aBuild` (seed, floor, doorV, top): per building random, the main floor
 *   level (window rows are level, counted from it), the door sill, the wall top
 *   (for a gable or dormer: its apex).
 *
 * Fine lines (siding, frames, mullions) fade to their average colour once a
 * pixel covers more than a few centimetres, so distant walls do not crawl.
 * With `lite` (Low, for phones) they are left out of the shader altogether,
 * along with stone joints, log ends and the side windows on gables: the walls
 * keep their colours, windows, doors and shop fronts at less cost per pixel.
 *
 * With `hide` (the plain mesh of every shell), each vertex carries its cluster
 * in `aCluster` and the shader drops the clusters flagged in `hide` (four flags
 * per vec4), so the clusters drawn dressed nearby are not drawn twice and the
 * rest stay one draw call.
 */
export function patchBuildingMaterial(material: THREE.MeshLambertMaterial, lite = false, hide: Float32Array | null = null) {
  const slots = hide ? hide.length / 4 : 0
  material.onBeforeCompile = (shader) => {
    if (hide) shader.uniforms.uHide = { value: hide }
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec4 aWall;
attribute vec4 aFace;
attribute vec4 aBuild;
varying vec4 vWall;
flat varying vec4 vFace;
flat varying vec4 vBuild;
varying float vCamDist;
${hide ? `attribute float aCluster;\nuniform vec4 uHide[${slots}];` : ''}`,
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWall = aWall;\nvFace = aFace;\nvBuild = aBuild;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
vCamDist = -mvPosition.z;
${hide ? '{ int c = int(aCluster + 0.5); if (uHide[c / 4][c % 4] > 0.5) gl_Position = vec4(0.0, 0.0, 2.0, 1.0); }' : ''}`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
${lite ? '#define BUILDING_LITE' : ''}
varying vec4 vWall;
flat varying vec4 vFace;
flat varying vec4 vBuild;
varying float vCamDist;
float bHash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
// 1 inside [a, b] with antialiased edges of half-width w.
float bBox(float x, float a, float b, float w) { return smoothstep(a - w, a + w, x) - smoothstep(b - w, b + w, x); }
// Coverage of a centred rectangle with half extents h at offset p.
float bRect(vec2 p, vec2 h, vec2 w) { return bBox(p.x, -h.x, h.x, w.x) * bBox(p.y, -h.y, h.y, w.y); }
// A framed window: returns colour in rgb and coverage in a.
vec4 bWindow(vec2 p, vec2 h, vec2 w, vec3 trim, float lit, float mullions) {
  float outer = bRect(p, h, w);
  if (outer <= 0.0 && (p.y > -h.y + 0.02 || p.y < -h.y - 0.1 || abs(p.x) > h.x + 0.1)) return vec4(0.0);
  float pane = bRect(p, h - vec2(0.085), w);
#ifndef BUILDING_LITE
  float split = mullions > 0.5 ? 1.0 - bBox(p.x, -0.03, 0.03, w.x) : 1.0;
  float transom = 1.0 - bBox(p.y, h.y * 0.28 - 0.03, h.y * 0.28 + 0.03, w.y) * step(0.9, h.y);
  pane *= split * transom;
#endif
  // A ledge of snow on the sill.
  float ledge = bBox(p.y, -h.y - 0.075, -h.y + 0.01, w.y) * bBox(p.x, -h.x - 0.07, h.x + 0.07, w.x);
  if (outer <= 0.0 && ledge > 0.0) return vec4(vec3(0.93, 0.95, 0.97), ledge);
  float sky = smoothstep(-h.y, h.y, p.y);
  vec3 glass = mix(vec3(0.045, 0.06, 0.085), vec3(0.24, 0.32, 0.42), sky * 0.65);
  // Keep the reflected sky over the top of a lit room. A dark reveal at
  // the lintel gives the pane depth even on the mobile material.
  float reveal = smoothstep(0.0, 0.17, h.y - p.y);
  vec3 interior = mix(vec3(0.45, 0.16, 0.044), vec3(1.0, 0.65, 0.25), sky);
  glass = mix(glass, interior, lit * (0.95 - sky * 0.35)) * (0.59 + 0.41 * reveal);
  return vec4(mix(trim, glass, pane / max(outer, 1e-3)), outer);
}`,
      )
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
        float keep = smoothstep(2.0, 6.0, vCamDist);
        if (keep < 1.0 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) > keep) discard;`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        float bKind = floor(vFace.x + 0.5);
        if (bKind > 0.5) {
          vec3 wallColour = diffuseColor.rgb;
          float u = vWall.x, v = vWall.y, L = vWall.z, g = vWall.w;
          float seed = vBuild.x, floor0 = vBuild.y, doorV = vBuild.z, top = vBuild.w;
          // Hash keys from whole numbers only: an interpolated length wobbles in its last
          // bits from pixel to pixel, and the hash turns that into speckle.
          float wallKey = floor(L * 8.0 + 0.5) + floor(seed * 997.0);
          vec2 fw = max(vec2(fwidth(u), fwidth(v)), vec2(1e-4));
          float px = max(fw.x, fw.y);
          // Siding lines need about 4 px per board, windows about 4 px per frame.
#ifdef BUILDING_LITE
          float fine = 0.0;
#else
          float fine = 1.0 - smoothstep(0.035, 0.09, px);
#endif
          float coarse = 1.0 - smoothstep(0.12, 0.4, px);
          float lum = dot(wallColour, vec3(0.299, 0.587, 0.114));
          vec3 trim = lum > 0.22 ? vec3(0.05, 0.034, 0.022) : vec3(0.62, 0.56, 0.44);
          vec3 col = wallColour;
          if (bKind > 2.5 && bKind < 3.5) {
            // Railing: top and bottom rails and balusters; the gaps are see-through up close.
            float rail = max(step(0.93, v), step(v, 0.09));
            float baluster = bBox(fract(u / 0.16), 0.0, 0.3, fw.x / 0.16);
            float solid = max(rail, baluster);
            if (coarse > 0.5 && solid < 0.5) discard;
            col = wallColour * mix(0.75, 1.0, solid);
          } else if (bKind > 4.5 && bKind < 5.5) {
            // Lamps and bulbs: lit from inside.
            totalEmissiveRadiance += wallColour * 0.85;
          } else if (bKind > 5.5) {
            // Stacked firewood: log ends in staggered rows, dark gaps between.
#ifdef BUILDING_LITE
            col = wallColour * 0.68;
#else
            float row = floor(v / 0.19);
            vec2 cell = vec2(fract((u + row * 0.095) / 0.19), fract(v / 0.19)) - 0.5;
            float r = length(cell) * 0.19;
            float wobble = 0.07 + 0.02 * bHash(vec3(floor((u + row * 0.095) / 0.19), row, 5.0));
            float logEnd = 1.0 - smoothstep(wobble - fw.x, wobble + fw.x, r);
            float growth = bBox(r, wobble * 0.45, wobble * 0.55, fw.x) * 0.25;
            col = mix(wallColour * 0.28, wallColour * (1.0 - growth), logEnd * fine + 0.55 * (1.0 - fine));
#endif
          } else if (bKind > 3.5) {
            // Stone: staggered blocks with dark mortar.
#ifndef BUILDING_LITE
            float row = floor(v / 0.28);
            float bx = fract((u + row * 0.37) / 0.55);
            float by = fract(v / 0.28);
            float mortar = (1.0 - bBox(bx, 0.06, 0.94, fw.x / 0.55)) + (1.0 - bBox(by, 0.08, 0.92, fw.y / 0.28));
            float tone = 0.8 + 0.4 * bHash(vec3(floor((u + row * 0.37) / 0.55), row, 3.1));
            col = mix(wallColour * mix(1.0, tone, fine), wallColour * 0.45, min(mortar, 1.0) * fine);
#endif
          } else {
            float code = floor(vFace.y + 0.5);
            float siding = mod(code, 4.0);
            float twoTone = step(3.5, code);
            float windows = floor(vFace.z + 0.5);
            float doorU = vFace.w;
            bool gable = bKind > 1.5;
            // Two-tone: darker stained lower storey under a lighter upper wall, with a trim band.
            if (twoTone > 0.5 && !gable) {
              float split = floor0 + ${STOREY_GLSL};
              float upper = smoothstep(split - fw.y, split + fw.y, v);
              col = mix(wallColour * 0.55, mix(wallColour, vec3(0.62, 0.55, 0.42), 0.45), upper);
              col = mix(col, trim, bBox(v, split - 0.09, split + 0.09, fw.y) * coarse);
            }
            // Cladding.
            float shade = 1.0;
#ifdef BUILDING_LITE
            shade = siding > 0.5 && siding < 1.5 ? 0.95 : siding > 2.5 ? 0.9 : 1.0;
#else
            if (siding > 0.5 && siding < 1.5) {
              float f = fract(v / 0.22);
              shade = mix(0.95, 0.84 + 0.18 * smoothstep(0.0, 0.3, f), fine);
            } else if (siding > 1.5 && siding < 2.5) {
              float f = fract(u / 0.5);
              shade = mix(1.0, 1.0 + 0.08 * bBox(f, 0.0, 0.13, fw.x / 0.5) - 0.22 * bBox(f, 0.13, 0.19, fw.x / 0.5), fine);
            } else if (siding > 2.5) {
              float f = fract(v / 0.31);
              float logShade = (0.7 + 0.34 * sin(3.14159 * f)) * (0.5 + 0.5 * smoothstep(0.0, 0.09, f));
              shade = mix(0.9, logShade, fine);
            }
#endif
            col *= shade;
            if (!gable) {
              // Corner boards (log walls show their crossed ends instead).
              float corner = 1.0 - bBox(u, 0.18, L - 0.18, fw.x);
              col = mix(col, siding > 2.5 ? col * 0.7 : trim, corner * coarse);
              // Stone plinth following the ground.
              float plinth = 1.0 - smoothstep(g + 0.78 - fw.y, g + 0.78 + fw.y, v);
              if (plinth > 0.0) {
#ifdef BUILDING_LITE
                vec3 stone = vec3(0.16, 0.152, 0.136);
#else
                float row = floor(v / 0.27);
                float bx = fract((u + row * 0.31) / 0.5);
                float by = fract(v / 0.27);
                float mortar = (1.0 - bBox(bx, 0.07, 0.93, fw.x / 0.5)) + (1.0 - bBox(by, 0.09, 0.91, fw.y / 0.27));
                vec3 stone = vec3(0.2, 0.19, 0.17) * (0.8 + 0.45 * bHash(vec3(floor((u + row * 0.31) / 0.5), row, wallKey)) * fine);
                stone = mix(stone, vec3(0.08, 0.075, 0.07), min(mortar, 1.0) * fine);
#endif
                col = mix(col, stone, plinth);
                // A cap board on the plinth.
                col = mix(col, trim * 0.9, bBox(v, g + 0.78, g + 0.86, fw.y) * coarse);
              }
            }
            // Windows, doors and shop fronts.
            vec4 opening = vec4(0.0);
            float lit = 0.0;
            if (!gable && windows > 0.5) {
              float bayWidth = windows < 1.5 ? 3.6 : windows > 3.5 && windows < 4.5 ? 100.0 : windows > 4.5 ? 4.6 : 3.0;
              float bays = max(1.0, floor((L - 0.8) / bayWidth));
              float bw = L / bays;
              float bay = clamp(floor(u / bw), 0.0, bays - 1.0);
              float cx = (bay + 0.5) * bw;
              float row = floor((v - floor0) / ${STOREY_GLSL});
              float level = floor0 + row * ${STOREY_GLSL};
              float pick = bHash(vec3(bay, row, wallKey));
              lit = step(0.71, fract(pick * 7.31));
              bool atGrade = level < g + 1.3;
              vec2 h = windows < 1.5 ? vec2(0.6, 0.68) : vec2(0.66, 0.72);
              float sill = level + 0.95;
              float open = step(windows < 1.5 ? 0.2 : 0.1, pick) * step(g + 0.5, sill) * step(sill + 2.0 * h.y, top - 0.25);
              if (windows > 3.5 && windows < 4.5) {
                // Shed: one small window per wall, no rows.
                h = vec2(0.36, 0.3);
                sill = max(floor0, g) + 1.25;
                open = step(2.6, L) * step(sill + 0.6, top - 0.3);
                row = 0.0;
              }
              // Keep clear of the door.
              if (doorU >= 0.0) open *= 1.0 - step(abs(cx - doorU), h.x + 0.85) * step(sill, doorV + 2.3) * step(doorV, sill + 2.0 * h.y);
              vec2 p = vec2(u - cx, v - sill - h.y);
              if (windows > 2.5 && windows < 3.5 && atGrade) {
                // Shop front: tall glass across the bay, mullions every 1.2 m.
                vec2 sh = vec2(bw * 0.5 - 0.35, 1.2);
                vec2 sp = vec2(u - cx, v - (level + 0.35) - sh.y);
                float glass = bRect(sp, sh, fw) * step(g - 0.2, level + 0.35);
                if (doorU >= 0.0) glass *= 1.0 - step(abs(cx - doorU), bw * 0.5);
                float frame = 1.0 - bRect(sp, sh - vec2(0.07), fw) + bBox(fract((u - cx) / 1.2 + 0.5), 0.47, 0.53, fw.x / 1.2);
                // Big panes: sky reflected at the top, a warm room seen through the bottom.
                float up = smoothstep(-sh.y, sh.y, sp.y);
                vec3 glassCol = mix(vec3(0.3, 0.2, 0.11), vec3(0.06, 0.08, 0.11), smoothstep(0.0, 0.55, up));
                glassCol = mix(glassCol, vec3(0.34, 0.42, 0.52), smoothstep(0.55, 1.0, up) * 0.7);
                opening = vec4(mix(glassCol, trim, min(frame, 1.0) * coarse), glass);
                // Pools of pendant light behind the glass. Keep the frames dark.
                float lamp = max(0.0, 1.0 - length((sp - vec2(0.0, 0.38)) * vec2(1.2, 1.65)));
                float clearPane = glass * (1.0 - clamp(frame, 0.0, 1.0)) * coarse;
                totalEmissiveRadiance += vec3(1.0, 0.47, 0.12) * clearPane * (0.07 + lamp * lamp * 0.85);
                lit = 0.45;
              } else if (windows > 4.5 && atGrade) {
                // Fire hall: wide garage doors with panel lines and a row of small lights.
                vec2 gh = vec2(min(1.7, bw * 0.5 - 0.45), 1.75);
                vec2 gp = vec2(u - cx, v - (level + 0.05) - gh.y);
                float door = bRect(gp, gh, fw);
                float panels = bBox(fract(gp.y / 0.5), 0.0, 0.08, fw.y / 0.5);
                float lights = bRect(vec2(fract((gp.x + gh.x) / 0.85) - 0.5, gp.y - 1.15), vec2(0.32, 0.12), fw / 0.85);
                vec3 dc = mix(vec3(0.62, 0.62, 0.6) * (1.0 - 0.25 * panels * fine), vec3(0.08, 0.1, 0.13), lights * coarse);
                dc = mix(trim, dc, bRect(gp, gh - vec2(0.1), fw));
                opening = vec4(dc, door);
              } else if (open > 0.5) {
                opening = bWindow(p, h, fw, trim, lit, windows > 1.5 ? 1.0 : 0.0);
              }
              // The front door: painted panel in a trim frame with a small light.
              if (doorU >= 0.0) {
                float shop = step(2.5, windows) * step(windows, 3.5);
                vec2 dh = vec2(shop > 0.5 ? 0.85 : 0.5, 1.07);
                vec2 dp = vec2(u - doorU, v - doorV - dh.y);
                float door = bRect(dp, dh, fw);
                if (door > 0.0) {
                  vec3 paint = seed < 0.25 ? vec3(0.28, 0.035, 0.025) : seed < 0.5 ? vec3(0.03, 0.08, 0.045) : seed < 0.75 ? vec3(0.16, 0.085, 0.04) : vec3(0.03, 0.05, 0.11);
                  float glass = bRect(dp - vec2(0.0, shop > 0.5 ? 0.0 : 0.5), shop > 0.5 ? dh - vec2(0.12) : vec2(0.24, 0.22), fw);
                  vec3 dcol = mix(paint, vec3(0.1, 0.12, 0.15), glass);
                  dcol = mix(trim, dcol, bRect(dp, dh - vec2(0.08), fw));
                  opening = vec4(mix(opening.rgb, dcol, door), max(opening.a, door));
                }
              }
            } else if (gable && top > 1.6) {
              // Gable end or dormer: a centred window, side windows on wide gables.
              float dormer = step(L, 3.2);
              vec2 h = dormer > 0.5 ? vec2(0.5, max(0.2, (top - 0.55) * 0.5)) : vec2(0.48, clamp(top * 0.3, 0.4, 1.0));
              float base = dormer > 0.5 ? 0.35 : 0.5;
              float pick = bHash(vec3(7.0, 3.0, wallKey));
              lit = step(0.8, pick);
              opening = bWindow(vec2(u - L * 0.5, v - base - h.y), h, fw, trim, lit, 0.0);
#ifndef BUILDING_LITE
              if (dormer < 0.5 && L > 8.0) {
                for (int s = 0; s < 2; s++) {
                  float x = L * 0.5 + (s == 0 ? -2.2 : 2.2);
                  float roofAt = top * (1.0 - abs(x - L * 0.5) / (L * 0.5));
                  vec2 sh = vec2(0.42, clamp((roofAt - 1.0) * 0.5, 0.0, 0.7));
                  if (sh.y > 0.25) {
                    vec4 side = bWindow(vec2(u - x, v - 0.5 - sh.y), sh, fw, trim, 0.0, 0.0);
                    opening = mix(opening, side, side.a);
                  }
                }
              }
#endif
            }
            col = mix(col, opening.rgb, opening.a * mix(0.85, 1.0, coarse));
            // Lit windows glow a little in shade and bad weather.
            totalEmissiveRadiance += opening.rgb * lit * opening.a * vec3(0.38, 0.26, 0.14);
          }
          diffuseColor.rgb = col;
        }`,
      )
    // Snow bounce: walls stand on open, sunlit snow, which lights them from below and the
    // side far more than the grey ground term of the sky light allows. Follows the weather
    // through the hemisphere light's ground colour.
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
      #if NUM_HEMI_LIGHTS > 0
        float bUp = dot(geometryNormal, hemisphereLights[0].direction);
        reflectedLight.indirectDiffuse += BRDF_Lambert(material.diffuseColor) * hemisphereLights[0].groundColor * (${BOUNCE.toFixed(2)} * (1.0 - abs(bUp)) + 0.2 * max(-bUp, 0.0));
      #endif`,
    )
  }
  material.customProgramCacheKey = () => `building-walls-v5${lite ? '-lite' : ''}${hide ? `-hide${slots}` : ''}`
}
