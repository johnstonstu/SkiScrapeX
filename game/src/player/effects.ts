import * as THREE from 'three'
import { SkiTracks, SnowPuff, SnowSpray, Snowfall, SpeedStreaks, type SnowMaterial, type SprayInput } from '../fx'
import { PHYSICS, skiFrame, type SkiState, type SurfaceSample } from '../sim'
import type { Lighting } from '../render/lighting'

/** Pool sizes per quality level (see QUALITY in app/settings.ts). */
export interface SnowEffectsBudget {
  sprayParticles: number
  snowflakes: number
  trackResolution: number
  /** Powder clouds for landings, crashes and deep turns. Large and transparent, so kept small. */
  powderClouds: number
  /** Speed streaks at the edges of the view; 0 turns them off. */
  speedStreaks: number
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
  puffs.setWind(0.6, 0.3)
  const tracks = new SkiTracks({ windowMetres: 112, resolution: budget.trackResolution })
  const shadow = makeContactShadow()
  const linearSun = new THREE.Vector3(lighting.sunColor.r, lighting.sunColor.g, lighting.sunColor.b)
  const linearSky = new THREE.Vector3(lighting.skyColor.r, lighting.skyColor.g, lighting.skyColor.b)
  tracks.setSun(lighting.sunDirection, linearSun, linearSky)
  tracks.setFog(lighting.fogDensity, new THREE.Vector3(lighting.fogColor.r, lighting.fogColor.g, lighting.fogColor.b))
  scene.add(spray.object, puffs.object, snowfall.object, tracks.object, shadow)
  if (streaks) scene.add(streaks.object)
  lightParticles(lighting)

  const left = new THREE.Vector3()
  const right = new THREE.Vector3()
  const centre = new THREE.Vector3()
  const velocity = new THREE.Vector3()
  const airVelocity = new THREE.Vector3()
  const lateral = new THREE.Vector3()
  const normal = new THREE.Vector3()
  const side = new THREE.Vector3()
  const skiForward = new THREE.Vector3()
  const plumeAt = new THREE.Vector3()
  const plumeOut = new THREE.Vector3()

  let wasAirborne = false
  let lastTrick: number | null = null
  let board = false
  // Tallest mogul under the rider lately, held a moment so a hop between two
  // bumps still counts as landing in the moguls (same idea as the follow camera).
  let bumpPeak = 0
  let wasCrashed = false
  // Reused every frame: a board edge, two skis, or the body during a crash.
  const leftInput: SprayInput = { position: left, velocity, skid: 0, carving: 0, lateral }
  const rightInput: SprayInput = { position: right, velocity, skid: 0, carving: 0, lateral }
  const bodyInput: SprayInput = { position: centre, velocity, skid: 0, carving: 0, lateral }
  const oneContact = [leftInput]
  const twoContacts = [leftInput, rightInput]
  const crashContact = [bodyInput]
  const noContacts: readonly SprayInput[] = []
  const replayHide: THREE.Object3D[] = [spray.object, puffs.object, shadow, snowfall.object]
  if (streaks) replayHide.push(streaks.object)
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

  /** Powder clouds: a landing bloom, a crash burst and a plume behind deep turns. */
  function updatePuffs(dt: number, state: SkiState, loose: number, turn: number, skid: number, impact: number, crashStart: boolean, tumble: number, moguls: number) {
    const { speed, crashSpeed } = state
    if (impact > 0.12) {
      // In a mogul field every crest is a small landing, and a full bloom would
      // hide the next bumps: keep a low, short puff at the feet there instead.
      // Kept smaller than a crash everywhere (0.9.71 playtest: the landing cloud
      // still read as too big), smaller again in the moguls.
      const keep = 1 - 0.65 * moguls
      puffs.burst(centre, velocity, {
        count: (2 + impact * (4 + loose * 5)) * (1 - 0.45 * moguls),
        size: (0.24 + impact * 0.24 + loose * 0.18) * keep,
        spread: (0.8 + impact * 1.6 + speed * 0.04) * (1 - 0.35 * moguls),
        rise: (0.5 + impact * 0.9) * (1 - 0.8 * moguls),
        life: (0.7 + impact * 0.45 + loose * 0.45) * (1 - 0.45 * moguls),
        opacity: (0.55 + impact * 0.25 + loose * 0.1) * (1 - 0.3 * moguls),
        carry: 0.85,
        grow: 1.8 - 0.8 * moguls,
      })
    }
    if (crashStart) {
      const hit = Math.min(1, crashSpeed / 14)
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
    const fast = THREE.MathUtils.smoothstep(speed, 3, 14)
    const hardSkid = THREE.MathUtils.smoothstep(skid, 0.35, 0.9)
    const plume = fast * (loose * (0.5 + turn * 4.5 + skid * 4) + hardSkid)
    plumeAt.copy(centre).addScaledVector(skiForward, -0.4).addScaledVector(lateral, loose * 0.38)
    plumeOut.copy(lateral).multiplyScalar(loose * (0.5 + turn * 1.45 + skid * 1.2))
    if (impact <= 0.12 && !crashStart) {
      puffs.trail(dt, plumeAt, velocity, plume + tumble * 10, 0.22 + loose * (0.22 + turn * 0.16) + tumble * 0.25, 0.18 + loose * (0.08 + turn * 0.12) + tumble * 0.2, plumeOut)
    }
    puffs.update(dt)
  }

  return {
    replayHide,
    /** One wide track for a snowboard, two narrow ones for skis. */
    setBoard(on: boolean) {
      if (board !== on) tracks.clear()
      board = on
      tracks.stance = on ? 0 : 0.28
      tracks.skiWidth = on ? 0.27 : 0.11
    },
    setWeather(density: number, windEast: number, windSouth: number, lighting: Lighting) {
      snowfall.setDensity(density)
      snowfall.setWind(windEast, windSouth)
      puffs.setWind(windEast, windSouth)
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
    clear() {
      wasAirborne = false
      lastTrick = null
      bumpPeak = 0
      wasCrashed = false
      spray.clear()
      puffs.clear()
      tracks.clear()
    },
    /** Live counts, for the perf overlay and headless checks. */
    get stats() {
      return { spray: spray.alive, clouds: puffs.alive, streaks: streaks?.level ?? 0 }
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
      if (!ground || state.offMap) {
        wasAirborne = false
        lastTrick = state.trick?.seq ?? 0
        wasCrashed = false
        spray.update(dt, noContacts)
        puffs.update(dt)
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
      const stanceSign = state.ridingSwitch ? -1 : 1
      skiForward.set(frame.forward.x, frame.forward.y, frame.forward.z).multiplyScalar(stanceSign)
      centre.set(state.x, state.crashed > 0 ? ground.height : state.y, state.z)
      const outside = (state.edgeAngle >= 0 ? -1 : 1) * stanceSign
      const outsideLeft = outside < 0
      normal.set(frame.up.x, frame.up.y, frame.up.z)
      const edge = THREE.MathUtils.smoothstep(Math.abs(state.edgeAngle), 0.08, 0.75)
      const load = THREE.MathUtils.smoothstep(state.carveLoad, 1.05, 2.25)
      const carving = state.mode === 'carving' ? edge * (0.35 + 0.65 * load) : 0
      const fast = Math.min(1, state.speed / 6)
      const skid = Math.min(1, (state.mode === 'braking' ? Math.max(state.skid, 0.7) : state.skid) * fast)
      // A clean edge cuts snow to the outside. Sideways travel pushes it off the leading edge,
      // even when the skis are flat during a pivot.
      const slip = THREE.MathUtils.clamp(velocity.dot(side) / 4, -1, 1)
      const outflow = THREE.MathUtils.lerp(outside * carving, slip, skid)
      lateral.copy(side).multiplyScalar(outflow)
      const powder = Math.min(1, state.sink * fast * (2.4 + skid * 2.6 + carving * 1.8) + state.unweight * 0.35)
      spray.amount = (0.85 + powder * 0.35) * (board ? 1.35 : 1)
      const grounded = state.grounded && !state.rail && state.crashed <= 0
      const landing = lastTrick !== null && state.trick?.kind === 'air' && state.trick.seq !== lastTrick ? state.trick : null
      let impact = 0
      if (grounded && landing?.grade !== 'crash' && (landing || wasAirborne)) {
        const intoSnow = landing
          ? Math.sqrt(2 * PHYSICS.gravity * Math.max(0, landing.efh))
          : velocity.dot(normal) - airVelocity.dot(normal)
        impact = THREE.MathUtils.clamp(intoSnow / 9, 0, 1)
      }
      lastTrick = state.trick?.seq ?? 0
      const bump = ground.mogulHeight ?? 0
      bumpPeak = Math.max(bumpPeak * Math.exp(-dt / 1.2), state.grounded || impact > 0 ? bump : 0)
      // 0 off the bumps, 1 in a proper mogul field (crests of 0.35 m or more).
      const moguls = THREE.MathUtils.smoothstep(bumpPeak, 0.06, 0.35)
      wasAirborne = !state.grounded && !state.rail
      if (wasAirborne) airVelocity.copy(velocity)
      // Weight the outside ski in a carve: it throws most of the fan.
      const carveFast = carving * fast
      const crashing = state.crashed > 0
      const crashStart = crashing && !wasCrashed
      wasCrashed = crashing
      const tumble = crashing && state.crashAge < 1.4 && state.speed > 1.5 ? Math.min(1, state.speed / 10) : 0
      const softness = Math.min(1, state.surface.depth / 0.4)
      const flakeImpact = impact * (1 - softness * 0.65)
      const tail = impact > 0.12 ? 0 : 0.33 * (1 - skid)
      left.copy(centre).addScaledVector(side, board ? outside * 0.12 : -0.14).addScaledVector(skiForward, -tail)
      right.copy(centre).addScaledVector(side, 0.14).addScaledVector(skiForward, -tail)
      const weight = board ? 0 : Math.max(carveFast * 0.28, skid * Math.abs(slip) * 0.45)
      const loadsLeft = skid > carveFast && Math.abs(slip) > 0.08 ? slip < 0 : outsideLeft
      leftInput.load = 1 + (loadsLeft ? weight : -weight)
      rightInput.load = 1 + (loadsLeft ? -weight : weight)
      setSpray(leftInput, skid, carveFast * (outsideLeft || board ? 1.15 : 0.72), grounded, powder, flakeImpact)
      setSpray(rightInput, skid, carveFast * (outsideLeft ? 0.72 : 1.15), grounded, powder, flakeImpact)
      // A crash ploughs the body through the snow.
      setSpray(bodyInput, tumble, 0, tumble > 0 || crashStart, Math.max(powder, 0.4) * tumble, crashStart ? 1 : 0)
      spray.update(dt, crashing ? crashContact : board ? oneContact : twoContacts)
      const loose = grounded ? powder : 0
      updatePuffs(dt, state, Math.max(loose, impact > 0 ? softness : 0), carveFast, grounded ? skid : 0, impact * (0.22 + softness * 0.78), crashStart, tumble, moguls)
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
