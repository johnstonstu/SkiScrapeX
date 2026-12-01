import * as THREE from 'three'
import { SkiTracks, SnowPuff, SnowSpray, Snowfall, Snowballs, SpeedStreaks, type BallGround, type SnowMaterial, type SprayInput } from '../fx'
import { skiFrame, type SkiState, type SurfaceSample } from '../sim'
import type { Lighting } from '../render/lighting'
import { Species, type Tree, type TrunkIndex } from '../world/forest'
import type { SnowDeform } from '../world/snowDeform'

/** Pool sizes per quality level (see QUALITY in app/settings.ts). */
export interface SnowEffectsBudget {
  sprayParticles: number
  snowflakes: number
  trackResolution: number
  /** Powder clouds for landings, crashes and deep turns. Large and transparent, so kept small. */
  powderClouds: number
  /** Speed streaks at the edges of the view; 0 turns them off. */
  speedStreaks: number
  /** Snowballs and clumps (turns in deep snow, deep landings, snow off branches). */
  snowballs: number
}

/**
 * Spray, powder clouds, ski tracks, speed streaks and light snowfall, all
 * read from the sim state. Nothing here writes back to the sim.
 */
export function createSnowEffects(
  scene: THREE.Scene,
  lighting: Lighting,
  pixelRatio: number,
  budget: SnowEffectsBudget,
) {
  const spray = new SnowSpray({ maxParticles: budget.sprayParticles })
  const puffs = new SnowPuff({ maxPuffs: budget.powderClouds })
  const streaks = budget.speedStreaks > 0 ? new SpeedStreaks({ count: budget.speedStreaks }) : null
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')
  const snowfall = new Snowfall({ count: budget.snowflakes, boxMetres: 60, pixelRatio })
  snowfall.setDensity(0.55)
  snowfall.setWind(0.6, 0.3)
  const tracks = new SkiTracks({ windowMetres: 112, resolution: budget.trackResolution })
  const shadow = makeContactShadow()
  const linearSun = new THREE.Vector3(lighting.sunColor.r, lighting.sunColor.g, lighting.sunColor.b)
  const linearSky = new THREE.Vector3(lighting.skyColor.r, lighting.skyColor.g, lighting.skyColor.b)
  tracks.setSun(lighting.sunDirection, linearSun, linearSky)
  tracks.setFog(lighting.fogDensity, new THREE.Vector3(lighting.fogColor.r, lighting.fogColor.g, lighting.fogColor.b))
  const balls = new Snowballs({ maxBalls: budget.snowballs })
  scene.add(spray.object, puffs.object, snowfall.object, tracks.object, shadow, balls.object)
  if (streaks) scene.add(streaks.object)
  lightParticles(lighting)

  const left = new THREE.Vector3()
  const right = new THREE.Vector3()
  const centre = new THREE.Vector3()
  const velocity = new THREE.Vector3()
  const lateral = new THREE.Vector3()
  const normal = new THREE.Vector3()
  const side = new THREE.Vector3()

  let wasAirborne = false
  let descent = 0
  let wasCrashed = false
  // The world the balls roll on, set each frame by the stage (see `setWorld`).
  let ballGround: BallGround | null = null
  let deform: SnowDeform | null = null
  let trunks: TrunkIndex | null = null
  let ballDebt = 0
  let craters = 0
  let shaken: Tree | null = null
  let shakenAge = 0
  const spot = new THREE.Vector3()
  const still = new THREE.Vector3()
  const along = new THREE.Vector3()
  // Velocity on the last frame in the air, to find how hard a landing goes into the slope.
  const airVelocity = new THREE.Vector3()

  // A ball's dot: shaded into the track stamp (every tier, out to 56 m) and
  // pressed into the deep-snow patch where that is drawn (Medium and High).
  balls.onDot = (x, z, r) => {
    tracks.paintMark(x, z, r * 0.9, 0.42)
    deform?.carve(x, z, x, z, r * 0.7, Math.min(0.07, r * 0.5), r * 0.12, r * 0.45)
  }
  // A clump breaking up: a small puff where it lands.
  balls.onBreak = (x, y, z, r, vx, vz) => {
    puffs.burst(spot.set(x, y, z), along.set(vx, 0, vz), { count: 1 + r * 14, size: 0.12 + r * 1.6, grow: 2.6, spread: 0.5 + r * 3, rise: 0.25, life: 0.9 + r * 4, opacity: 0.4, carry: 0.3 })
  }
  // Reused every frame: two skis, plus the body during a crash.
  const leftInput: SprayInput = { position: left, velocity, skid: 0, carving: 0, lateral }
  const rightInput: SprayInput = { position: right, velocity, skid: 0, carving: 0, lateral }
  const bodyInput: SprayInput = { position: centre, velocity, skid: 0, carving: 0, lateral }
  const twoContacts = [leftInput, rightInput]
  const threeContacts = [leftInput, rightInput, bodyInput]
  function setSpray(input: SprayInput, skid: number, carving: number, grounded: boolean, powder: number, impact: number) {
    input.skid = skid
    input.carving = carving
    input.grounded = grounded
    input.powder = powder
    input.impact = impact
  }

  /** Tint spray and clouds from the scene's sun and sky, relative to the default midday light. */
  function lightParticles(light: Lighting) {
    for (const [target, base, sunShare, skyShare] of [
      [lit, LIT_NOON, 0.6, 0.4],
      [shade, SHADE_NOON, 0.25, 0.75],
    ] as const) {
      target.setRGB(
        base.r * (light.sunColor.r * sunShare + light.skyColor.r * skyShare) / (NOON_SUN.r * sunShare + NOON_SKY.r * skyShare),
        base.g * (light.sunColor.g * sunShare + light.skyColor.g * skyShare) / (NOON_SUN.g * sunShare + NOON_SKY.g * skyShare),
        base.b * (light.sunColor.b * sunShare + light.skyColor.b * skyShare) / (NOON_SUN.b * sunShare + NOON_SKY.b * skyShare),
      )
    }
    spray.setLight(lit, shade)
    // Clouds need a deeper shade than flakes: white on white snow otherwise disappears.
    puffs.setLight(lit, puffShade.copy(shade).multiply(PUFF_SHADE_SCALE))
  }

  /**
   * Snowballs off the outside of a turn in deep snow on a steep slope; on a
   * hard carve down a groomer, the odd chunk of corduroy that rolls a few metres.
   */
  function shedBalls(dt: number, state: SkiState, ny: number, edge: number, skid: number, fast: number) {
    const slopeDeg = Math.acos(Math.min(1, ny)) * 57.2958
    const loose = state.surface.depth
    const deep = THREE.MathUtils.smoothstep(loose, 0.12, 0.35)
    const turn = Math.max(edge, skid) * fast
    const groomed = state.surface.kind === 'groomed' ? 1 : 0
    const powderRate = 7 * deep * THREE.MathUtils.smoothstep(slopeDeg, 16, 30) * turn * THREE.MathUtils.smoothstep(state.speed, 4, 11)
    const chunkRate = 1.2 * groomed * edge * THREE.MathUtils.smoothstep(state.speed, 8, 16) * THREE.MathUtils.smoothstep(slopeDeg, 10, 22)
    ballDebt += (powderRate + chunkRate) * Math.min(dt, 0.05)
    while (ballDebt >= 1) {
      ballDebt -= 1
      const chunk = Math.random() * (powderRate + chunkRate) < chunkRate
      const out = 0.3 + Math.random() * 0.35
      const shove = (0.8 + Math.random() * 1.6) * (0.6 + turn * 0.6)
      const keep = 0.15 + Math.random() * 0.15
      const r = chunk ? 0.02 + Math.random() * 0.015 : 0.035 + Math.random() * 0.05
      balls.spawn({
        x: centre.x + lateral.x * out + (Math.random() - 0.5) * 0.3,
        y: centre.y + 0.12,
        z: centre.z + lateral.z * out + (Math.random() - 0.5) * 0.3,
        vx: lateral.x * shove + velocity.x * keep,
        vy: 0.6 + Math.random() * 1.2,
        vz: lateral.z * shove + velocity.z * keep,
        radius: r,
        grow: chunk ? 0 : 0.012 + 0.013 * deep,
        maxRadius: chunk ? r : 0.14 + Math.random() * 0.14 * deep,
        life: chunk ? 2 + Math.random() : 6 + Math.random() * 4,
      })
    }
  }

  /**
   * A landing in deep snow: a crater stretched along the line of travel, with
   * clumps thrown out of it. Pressed into the deep-snow patch where it is drawn
   * and shaded into the track stamp, so on Low it reads from the shading, the
   * clumps and the bigger cloud.
   */
  function bombHole(state: SkiState, ny: THREE.Vector3, board: boolean) {
    // Speed into the slope, not straight down: a drop onto a steep landing barely craters.
    const into = Math.max(0, -airVelocity.dot(ny))
    const impact = Math.min(1, into / 8)
    const loose = state.surface.depth
    if (impact < 0.18 || loose < 0.12) return
    craters++
    const deep = THREE.MathUtils.smoothstep(loose, 0.12, 0.4)
    const radius = 0.45 + impact * 0.8 + (board ? 0.12 : 0)
    const depth = Math.min(loose * 1.15, 0.1 + impact * 0.5, 0.7)
    const flat = Math.hypot(state.vx, state.vz)
    const dx = flat > 0.1 ? state.vx / flat : 0
    const dz = flat > 0.1 ? state.vz / flat : 0
    const reach = Math.min(1, flat * 0.04) * impact
    deform?.carve(centre.x - dx * 0.2, centre.z - dz * 0.2, centre.x + dx * reach, centre.z + dz * reach, radius, depth, depth * 0.4, radius * 0.7)
    tracks.paintMark(centre.x, centre.z, radius * 1.15, 0.75 + deep * 0.25)
    tracks.paintMark(centre.x + dx * reach, centre.z + dz * reach, radius, 0.55 + deep * 0.3)
    const clumps = Math.round((3 + impact * 7) * deep)
    for (let k = 0; k < clumps; k++) {
      // Thrown mostly forward and out to the sides, the way a body ploughs in.
      const angle = Math.atan2(dz, dx) + (Math.random() - 0.5) * Math.PI * 1.6
      const cx = Math.cos(angle), cz = Math.sin(angle)
      const throwOut = (1.2 + Math.random() * 1.8) * (0.5 + impact)
      const r = 0.04 + Math.random() * 0.07
      balls.spawn({
        x: centre.x + cx * radius * 0.8,
        y: centre.y + 0.15,
        z: centre.z + cz * radius * 0.8,
        vx: cx * throwOut + state.vx * 0.25,
        vy: (1.5 + Math.random() * 2) * (0.5 + impact),
        vz: cz * throwOut + state.vz * 0.25,
        radius: r,
        grow: 0.008,
        maxRadius: r * 1.8,
        life: 5 + Math.random() * 2,
        fragile: true,
      })
    }
  }

  /** How much snow each kind of tree holds: rime ghosts are plastered, snags bare. */
  const treeLoad = (tree: Tree) =>
    tree.species === Species.Ghost ? 1.5
      : tree.species === Species.Snag ? 0.15
        : tree.species === Species.Pine ? 0.7
          : tree.species === Species.Krummholz ? 0.8
            : 1

  /**
   * Snow off the branches: a sifting cloud from a few heights in the crown on
   * the rider's side, and clumps that drop and burst on the snow. `strength` is
   * 0.25 for skiing past, about 0.5-1 for a brush and over 1 for a hit.
   */
  function shakeTree(tree: Tree, strength: number) {
    const load = treeLoad(tree)
    const toX = centre.x - tree.x, toZ = centre.z - tree.z
    const toLen = Math.hypot(toX, toZ) || 1
    const reach = Math.min(1.2, tree.height * 0.1)
    const bands = 1 + Math.round(Math.min(2, strength * 2))
    for (let k = 0; k < bands; k++) {
      const h = Math.max(1.6, tree.height * (0.28 + Math.random() * 0.45))
      const offset = reach * (1 - (h / tree.height) * 0.7)
      spot.set(tree.x + (toX / toLen) * offset, tree.y + h, tree.z + (toZ / toLen) * offset)
      puffs.burst(spot, still.set(0, 0, 0), {
        count: (3 + strength * 5) * load,
        size: 0.5 + 0.5 * Math.min(1.2, strength),
        grow: 2.4,
        spread: 0.8 + strength * 0.6,
        rise: -1,
        life: 2 + Math.random(),
        opacity: Math.min(0.85, 0.6 * load),
        carry: 0,
      })
    }
    const clumps = Math.round((2 + strength * 7) * load * Math.min(1, balls.free / 6 + 0.5))
    for (let k = 0; k < clumps; k++) {
      const h = Math.max(1.4, tree.height * (0.25 + Math.random() * 0.4))
      const angle = Math.atan2(toZ, toX) + (Math.random() - 0.5) * 2.2
      const out = reach * (0.4 + Math.random() * 0.8)
      balls.spawn({
        x: tree.x + Math.cos(angle) * out,
        y: tree.y + h,
        z: tree.z + Math.sin(angle) * out,
        vx: Math.cos(angle) * 0.6 * Math.random(),
        vy: -Math.random() * 0.8,
        vz: Math.sin(angle) * 0.6 * Math.random(),
        radius: 0.05 + Math.random() * 0.07 * Math.min(1.3, load),
        grow: 0.006,
        life: 4 + Math.random() * 2,
        fragile: true,
      })
    }
    shaken = tree
    shakenAge = 0
  }

  /** Riding close past a loaded tree knocks a little snow off it, once per tree. */
  function passTrees(dt: number, state: SkiState) {
    shakenAge += dt
    if (!trunks || !state.grounded || state.crashed > 0 || state.speed < 6) return
    const tree = trunks.hit(state.x, state.z, 1.25)
    if (!tree || (tree === shaken && shakenAge < 6)) return
    shakeTree(tree, 0.25 + THREE.MathUtils.smoothstep(state.speed, 6, 18) * 0.3)
  }

  /** Powder clouds: a landing bloom, a crash burst and a plume behind deep turns. */
  function updatePuffs(dt: number, state: SkiState, powder: number, skid: number, impact: number, crashStart: boolean, tumble: number) {
    const loose = Math.max(powder, state.surface.depth > 0.05 ? 0.4 : 0)
    if (impact > 0.12) {
      puffs.burst(centre, velocity, {
        count: 3 + impact * (6 + loose * 7),
        size: 0.35 + impact * 0.35 + loose * 0.25,
        spread: 1.2 + impact * 2.4 + state.speed * 0.06,
        rise: 0.8 + impact * 1.4,
        life: 0.9 + impact * 0.6 + loose * 0.6,
        opacity: 0.6 + impact * 0.3 + loose * 0.1,
        carry: 0.85,
      })
    }
    if (crashStart) {
      const hit = Math.min(1, state.crashSpeed / 14)
      puffs.burst(centre, velocity, {
        count: 6 + hit * 10,
        size: 0.65 + hit * 0.5,
        spread: 1.8 + hit * 2.8,
        rise: 0.9 + hit * 1.1,
        life: 1.4 + hit * 0.7,
        opacity: 0.75,
        carry: 0.5,
      })
    }
    // Plumes: deep snow at speed, the crash slide, and a little on a hard skidded stop.
    const fast = THREE.MathUtils.smoothstep(state.speed, 3, 14)
    const plume = state.grounded && state.crashed <= 0 ? powder * fast * (5 + skid * 6) + skid * fast * 1.5 : 0
    puffs.trail(dt, centre, velocity, plume + tumble * 12, 0.35 + powder * 0.3 + tumble * 0.25, 0.22 + powder * 0.18 + tumble * 0.2)
    puffs.update(dt)
  }

  // The snowmobile's roost: snow thrown up and back off the track, a fan off the skis in a drift, a bloom on landing.
  const roostAt = new THREE.Vector3()
  const roostV = new THREE.Vector3()
  let roostDebt = 0
  let sledWasAir = false
  function sledRoost(dt: number, sled: SledFx) {
    const fx = -Math.sin(sled.heading)
    const fz = Math.cos(sled.heading)
    if (!sled.grounded) {
      sledWasAir = true
      return
    }
    if (sledWasAir) {
      sledWasAir = false
      // Landing: a bloom, bigger in loose snow, and a crater where it buried itself.
      const v = Math.min(1, sled.speed / 20)
      const deep = THREE.MathUtils.smoothstep(sled.depth, 0.1, 0.4)
      puffs.burst(roostAt.set(sled.x, sled.y, sled.z), roostV.set(fx * sled.forward, 0, fz * sled.forward), { count: (6 + v * 10) * (0.7 + deep * 0.8), size: 0.7 + v * 0.6 + deep * 0.4, spread: 2 + v * 3 + deep, rise: 1 + v + deep, life: 1.3 + v * 0.8 + deep * 0.6, opacity: 0.7, carry: 0.6 })
      if (deep > 0.2) {
        craters++
        deform?.carve(sled.x - fx * 1.2, sled.z - fz * 1.2, sled.x + fx * 1.4, sled.z + fz * 1.4, 0.9, Math.min(sled.depth, 0.12 + sled.sink * 1.4), 0.08, 0.7)
        tracks.paintMark(sled.x, sled.z, 1.5, 0.75)
      }
    }
    // ROOST (first guesses): clouds per second from the track working and from a sideways drift;
    // loose snow throws more of it.
    const work = sled.spinning ? 1 : sled.load * Math.min(1, Math.abs(sled.forward) / 4)
    const drift = Math.min(1, Math.abs(sled.slip) / 4)
    roostDebt += (work * 14 + drift * 18) * (0.55 + 0.8 * sled.powder) * Math.min(dt, 0.05)
    while (roostDebt >= 1) {
      roostDebt -= 1
      const fromSkis = drift > work * 0.5 && Math.random() < 0.6
      const back = fromSkis ? -0.9 : 1.75
      const across = (Math.random() - 0.5) * (fromSkis ? 1.1 : 0.5)
      roostAt.set(sled.x - fx * back + fz * across, sled.y + 0.15, sled.z - fz * back - fx * across)
      // Thrown back off the track (faster when it spins), or out to the outside of the drift.
      const throwBack = fromSkis ? 0 : 2 + work * 5
      const side = fromSkis ? Math.sign(sled.slip) * (2 + drift * 4) : 0
      roostV.set(fx * (sled.forward - throwBack) - fz * side, 0, fz * (sled.forward - throwBack) + fx * side)
      puffs.burst(roostAt, roostV, { count: 1, size: 0.35 + work * 0.3, spread: 0.8, rise: 1.2 + work * 1.6, life: 0.8 + work * 0.6, opacity: 0.55, carry: 0.55 })
    }
  }

  // ---- The sled's snow while it is ridden ----
  let riddenSled: SledFx | null = null
  let boardStance = 0.28
  let boardSkiWidth = 0.11
  const sledFwd = new THREE.Vector3()
  const sledSide = new THREE.Vector3()
  const trackCentre = new THREE.Vector3()
  const skiContact: SprayInput = { position: left, velocity, skid: 0, carving: 0, lateral }
  const edgeContact: SprayInput = { position: right, velocity, skid: 0, carving: 0, lateral }
  const sledContacts = [skiContact, edgeContact]
  let bandX = Number.NaN
  let bandZ = Number.NaN
  let sledBallDebt = 0
  /**
   * The spray, tracks and clouds of a ridden sled: a fan off the outside of a carve in loose snow
   * (from the outside ski and the track's outside edge), two ski grooves and the track's wide band
   * in the track stamp, a plume behind deep turns and a spinning track, and clumps rolling off them.
   */
  function rideSnow(dt: number, sled: SledFx, material: SnowMaterial | null) {
    const fx = -Math.sin(sled.heading)
    const fz = Math.cos(sled.heading)
    normal.set(sled.up.x, sled.up.y, sled.up.z)
    sledFwd.set(fx, -(sled.up.x * fx + sled.up.z * fz) / Math.max(0.05, sled.up.y), fz).normalize()
    // forward × up: the rider's right.
    sledSide.crossVectors(sledFwd, normal).normalize()
    velocity.set(sled.vx, sled.vy, sled.vz)
    const out = sled.roll >= 0 ? -1 : 1
    lateral.copy(sledSide).multiplyScalar(out)
    centre.set(sled.x, sled.y, sled.z)
    left.copy(centre).addScaledVector(sledFwd, 1.25).addScaledVector(sledSide, out * 0.5)
    right.copy(centre).addScaledVector(sledFwd, -0.9).addScaledVector(sledSide, out * 0.24)
    const fast = Math.min(1, sled.speed / 6)
    const powder = Math.min(1, sled.powder * (0.45 + sled.sink * 2.5) + sled.carve * 0.4)
    const skid = Math.min(1, Math.abs(sled.slip) / 3) * fast
    spray.amount = 0.85 + powder * 0.55
    setSpray(skiContact, skid, sled.carve * 1.1, sled.grounded, powder, 0)
    setSpray(edgeContact, skid, sled.carve * 1.25, sled.grounded, powder, 0)
    spray.update(dt, sled.grounded ? sledContacts : [])
    if (sled.grounded) {
      tracks.stance = 1
      tracks.skiWidth = 0.15
      trackCentre.copy(centre).addScaledVector(sledFwd, 0.4)
      tracks.update(dt, { position: trackCentre, direction: velocity, normal, skid, carving: sled.carve, powder, grounded: true })
      // The track's band behind the skis: a row of marks every 25 cm.
      const bx = sled.x - fx * 0.6
      const bz = sled.z - fz * 0.6
      const gap = Math.hypot(bx - bandX, bz - bandZ)
      if (gap < 4) {
        const n = Math.floor(gap / 0.25)
        for (let k = 1; k <= n; k++) tracks.paintMark(bandX + ((bx - bandX) * k) / n, bandZ + ((bz - bandZ) * k) / n, 0.24, 0.5 + sled.powder * 0.3)
        if (n > 0) {
          bandX = bx
          bandZ = bz
        }
      } else {
        bandX = bx
        bandZ = bz
      }
    } else {
      tracks.update(dt, null)
      bandX = Number.NaN
    }
    material?.setTrackMap(tracks.stampTexture, tracks.originX, tracks.originZ, tracks.windowMetres, tracks.resolution)
    const plume = sled.grounded ? sled.powder * fast * (sled.carve * 7 + (sled.spinning ? 3 : 0)) : 0
    puffs.trail(dt, right, velocity, plume, 0.45 + sled.powder * 0.35, 0.25 + sled.powder * 0.15)
    puffs.update(dt)
    // Clumps off the outside of a deep carve and out of a spinning track.
    const deep = THREE.MathUtils.smoothstep(sled.depth, 0.12, 0.35)
    sledBallDebt += (10 * deep * sled.carve * fast + (sled.spinning && sled.grounded ? 3 * deep : 0)) * Math.min(dt, 0.05)
    while (sledBallDebt >= 1) {
      sledBallDebt -= 1
      const shove = 1.5 + Math.random() * 2.5
      const r = 0.04 + Math.random() * 0.06
      balls.spawn({
        x: right.x + lateral.x * 0.3 + (Math.random() - 0.5) * 0.5,
        y: right.y + 0.15,
        z: right.z + lateral.z * 0.3 + (Math.random() - 0.5) * 0.5,
        vx: lateral.x * shove + velocity.x * 0.3,
        vy: 0.8 + Math.random() * 1.4,
        vz: lateral.z * shove + velocity.z * 0.3,
        radius: r,
        grow: 0.012 + 0.012 * deep,
        maxRadius: 0.14 + Math.random() * 0.12 * deep,
        life: 5 + Math.random() * 3,
      })
    }
    balls.update(dt, ballGround)
  }

  return {
    /**
     * The snowmobile's snow: call every frame with the location's sled (puffs move on in `update`).
     * `ridden`: the player is on it, so `update` draws its spray and tracks instead of the skier's.
     */
    sled(dt: number, sled: SledFx | null, ridden = false) {
      if (sled && sled.speed > 0.5) sledRoost(dt, sled)
      riddenSled = ridden ? sled : null
    },
    /** One wide track for a snowboard, two narrow ones for skis. */
    setBoard(on: boolean) {
      boardStance = on ? 0 : 0.28
      boardSkiWidth = on ? 0.27 : 0.11
      tracks.stance = boardStance
      tracks.skiWidth = boardSkiWidth
    },
    setWeather(density: number, windEast: number, windSouth: number, lighting: Lighting) {
      snowfall.setDensity(density)
      snowfall.setWind(windEast, windSouth)
      const linearSun = new THREE.Vector3(lighting.sunColor.r, lighting.sunColor.g, lighting.sunColor.b)
      const linearSky = new THREE.Vector3(lighting.skyColor.r, lighting.skyColor.g, lighting.skyColor.b)
      tracks.setSun(lighting.sunDirection, linearSun, linearSky)
      tracks.setFog(lighting.fogDensity, new THREE.Vector3(lighting.fogColor.r, lighting.fogColor.g, lighting.fogColor.b))
      lightParticles(lighting)
    },
    /**
     * Ribbon tracks sit just above the snow surface. Where the deep-snow patch
     * draws real trenches they would float over them, so they fade out in loose
     * snow; on groomers they still draw two clean carve lines.
     */
    setDeepSnowPatch(active: boolean) {
      tracks.deepSnowPatch = active
    },
    /**
     * What the snowballs roll on, the deep-snow field they press dots and
     * craters into (the drawn one, not the one the sim reads) and the trees
     * that drop snow. Any of them may be null (a lift ride, a test slope).
     */
    setWorld(ground: BallGround | null, field: SnowDeform | null, trees: TrunkIndex | null) {
      ballGround = ground
      deform = field
      trunks = trees
    },
    /** The rider hit or brushed a tree (from the sim's tree contact): shake snow off it. */
    treeHit(into: number, crash: boolean) {
      const tree = trunks?.hit(centre.x, centre.z, 0.9)
      if (!tree || (tree === shaken && shakenAge < 0.8)) return
      shakeTree(tree, crash ? 1.3 : 0.5 + Math.min(0.5, into / 8))
    },
    clear() {
      wasAirborne = false
      descent = 0
      wasCrashed = false
      spray.clear()
      puffs.clear()
      tracks.clear()
      balls.clear()
      ballDebt = 0
      shaken = null
    },
    /** Live counts, for the perf overlay and headless checks. */
    get stats() {
      return { spray: spray.alive, clouds: puffs.alive, streaks: streaks?.level ?? 0, snowballs: balls.alive, craters }
    },
    update(dt: number, state: SkiState, ground: SurfaceSample | null, camera: THREE.Camera, material: SnowMaterial | null, contactShadow: boolean) {
      snowfall.update(dt, camera.position)
      velocity.set(state.vx, state.vy, state.vz)
      // Sense of speed from about 50 km/h, full by 90 km/h; a tuck brings it on a little sooner.
      const streakTarget = ground && !state.offMap && !reducedMotion?.matches
        ? THREE.MathUtils.smoothstep(state.speed + (state.tuck ? 3 : 0), 14, 25)
        : 0
      streaks?.update(dt, camera.position, velocity, streakTarget)
      shadow.visible = false
      if (riddenSled) {
        wasAirborne = false
        descent = 0
        wasCrashed = false
        rideSnow(dt, riddenSled, material)
        return
      }
      if (tracks.stance !== boardStance) {
        tracks.stance = boardStance
        tracks.skiWidth = boardSkiWidth
      }
      if (!ground || state.offMap) {
        wasAirborne = false
        descent = 0
        wasCrashed = false
        spray.update(dt, [])
        puffs.update(dt)
        balls.update(dt, ballGround)
        tracks.update(dt, null)
        return
      }
      const frame = skiFrame(state.heading, ground.normal)
      if (contactShadow && state.y - ground.height < 3) {
        const height = Math.max(0, state.y - ground.height)
        shadow.visible = true
        shadow.position.set(state.x, ground.height + 0.045, state.z)
        shadow.quaternion.setFromUnitVectors(up, normal.set(ground.normal.x, ground.normal.y, ground.normal.z))
        const spread = 1 + height * 0.34
        shadow.scale.set(0.68 * spread, 1, 1.14 * spread)
        shadow.material.uniforms.uOpacity.value = 0.29 * (1 - height / 3) ** 2
      }
      side.set(frame.side.x, frame.side.y, frame.side.z)
      centre.set(state.x, state.y, state.z)
      left.copy(centre).addScaledVector(side, -0.16)
      right.copy(centre).addScaledVector(side, 0.16)
      normal.set(ground.normal.x, ground.normal.y, ground.normal.z)
      // Carve spray grows with edge angle: a whisper on a shallow edge, a fan when laid over.
      const carving = state.mode === 'carving' ? THREE.MathUtils.smoothstep(Math.abs(state.edgeAngle), 0.08, 0.75) : 0
      // Outside of the turn: away from the edged side.
      lateral.copy(side).multiplyScalar(state.edgeAngle >= 0 ? -1 : 1)
      const fast = Math.min(1, state.speed / 6)
      // The buried area and travel speed drive displaced snow; side slips push more aside.
      // Face-shot energy: buried area × speed × slip throws a Steep-style plume.
      const powder = Math.min(
        1,
        state.sink * (2.8 + state.skid * 2.6) + Math.min(state.sink, state.surface.depth) * fast * 1.35 + state.unweight * 0.45,
      )
      spray.amount = 0.85 + powder * 0.55
      const skid = Math.min(1, (state.mode === 'braking' ? Math.max(state.skid, 0.7) : state.skid) * fast)
      const grounded = state.grounded && !state.rail && state.crashed <= 0
      const impact = wasAirborne && state.grounded ? Math.min(1, descent / 9) : 0
      wasAirborne = !state.grounded
      descent = wasAirborne ? Math.max(0, -state.vy) : 0
      // Weight the outside ski in a carve: it throws most of the fan.
      const outsideLeft = state.edgeAngle >= 0
      const carveFast = carving * fast
      const crashing = state.crashed > 0
      const crashStart = crashing && !wasCrashed
      wasCrashed = crashing
      const tumble = crashing && state.crashAge < 1.4 && state.speed > 1.5 ? Math.min(1, state.speed / 10) : 0
      const contact = grounded || impact > 0
      setSpray(leftInput, skid, carveFast * (outsideLeft ? 1.25 : 0.7), contact, powder, impact)
      setSpray(rightInput, skid, carveFast * (outsideLeft ? 0.7 : 1.25), contact, powder, impact)
      // A crash ploughs the body through the snow.
      setSpray(bodyInput, tumble, 0, true, Math.max(powder, 0.4) * tumble, crashStart ? 1 : 0)
      spray.update(dt, tumble > 0 ? threeContacts : twoContacts)
      updatePuffs(dt, state, powder, skid, impact, crashStart, tumble)
      if (grounded) shedBalls(dt, state, ground.normal.y, THREE.MathUtils.smoothstep(Math.abs(state.edgeAngle), 0.15, 0.7), skid, fast)
      if (impact > 0) bombHole(state, normal, tracks.stance === 0)
      if (!state.grounded) airVelocity.copy(velocity)
      passTrees(dt, state)
      balls.update(dt, ballGround)
      tracks.update(dt, { position: centre, direction: velocity, normal, skid, carving, powder, grounded })
      material?.setTrackMap(tracks.stampTexture, tracks.originX, tracks.originZ, tracks.windowMetres, tracks.resolution)
    },
  }
}

const up = new THREE.Vector3(0, 1, 0)
const NOON_SUN = new THREE.Color('#fff0d7')
const NOON_SKY = new THREE.Color('#b5d1ee')
const LIT_NOON = new THREE.Color(0.97, 0.98, 0.99)
const SHADE_NOON = new THREE.Color(0.74, 0.81, 0.89)
const lit = new THREE.Color()
const shade = new THREE.Color()
const puffShade = new THREE.Color()

/** What the snowmobile's snow reads from its state. */
export interface SledFx {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  heading: number
  forward: number
  speed: number
  load: number
  slip: number
  spinning: boolean
  grounded: boolean
  /** Leaned onto its edge, radians (+ right side down). */
  roll: number
  /** Riding this deep in loose snow, metres. */
  sink: number
  /** Loose snow ahead of it, metres. */
  depth: number
  /** 0 packed .. 1 deep loose snow. */
  powder: number
  /** 0..1 carving hard on its edge in loose snow. */
  carve: number
  /** Up of its footprint on the snow. */
  up: { x: number; y: number; z: number }
}
const PUFF_SHADE_SCALE = new THREE.Color(0.5, 0.58, 0.72)

/** A soft ground-contact cue for rendering without the directional shadow map. */
function makeContactShadow() {
  const geometry = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)
  const material = new THREE.ShaderMaterial({
    uniforms: { uOpacity: { value: 0 } },
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        float softness = 1.0 - smoothstep(0.08, 1.0, dot(vUv, vUv));
        gl_FragColor = vec4(0.08, 0.15, 0.22, softness * uOpacity);
        #include <colorspace_fragment>
      }
    `,
  })
  const shadow = new THREE.Mesh(geometry, material)
  shadow.name = 'rider contact shadow'
  shadow.visible = false
  return shadow
}
