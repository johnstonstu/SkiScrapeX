import * as THREE from 'three'
import { landingPulse, landingWeight } from './landingMotion'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { PHYSICS, type SampleTerrain, type SkiState, type TrickEvent } from '../sim'
import { createFollowCamera, speedLens, type CameraStyle } from './followCamera'
import { FIRST_PERSON, airSight, createFirstPersonView, createGlance, firstPersonFov, firstPersonSpeedFov, jumpSightLift, levelShare, type FirstPersonInput } from './firstPersonView'

export { followHeading, steadyHeading, type CameraStyle } from './followCamera'

export type CameraMode = 'follow' | 'first' | 'orbit'
/** Metres the Camera height setting adds to the follow camera. */
export const CAMERA_LIFT = { low: -0.6, standard: 0, high: 1.2 } as const

/**
 * Third-person follow camera that leans toward the travel direction, plus a
 * free orbit view for looking around the mountain.
 */
export function createCameraRig(camera: THREE.PerspectiveCamera, dom: HTMLElement) {
  const target = new THREE.Vector3()
  const follow = createFollowCamera()
  const orbit = new OrbitControls(camera, dom)
  orbit.enabled = false
  orbit.enableDamping = true
  orbit.maxPolarAngle = Math.PI * 0.49
  orbit.minDistance = 4
  orbit.maxDistance = 4000
  let snap = true
  /** Metres added to the follow height (the Camera height setting). */
  let lift = 0
  /** Heading snaps but the position eases in: handing over from a held shot without a cut. */
  let ease = false
  /** Seconds since the shot was released; the hand-over tightens as it runs and ends on time, however fast the rider goes. */
  let easeTime = 0
  const EASE_SECONDS = 2.4
  /** A fixed shot (lift arrivals): where the camera waits and what it watches. */
  let shot: { position: THREE.Vector3; look: THREE.Vector3; fov: number | null } | null = null
  /** Degrees the lens is off the follow FOV: a held shot can use a longer lens, and it eases back after. */
  let lens = 0
  const shotLook = new THREE.Vector3()
  /** What the camera looked at last frame, so a released shot turns to the follow view instead of jumping. */
  const lastLook = new THREE.Vector3()
  let mode: CameraMode = 'follow'
  let style: CameraStyle = 'steady'
  /** Hold the follow heading through an air (the Camera in the air setting). */
  let airHold = false
  let landingView = false
  let steadyEyes = false
  const eyeQuat = new THREE.Quaternion()
  const firstPerson = createFirstPersonView()
  /** Riding switch the head turns over a shoulder toward where you are going. */
  const glance = createGlance()
  const glanceTurn = new THREE.Quaternion()
  const upAxis = new THREE.Vector3(0, 1, 0)
  const travelLocal = new THREE.Vector3()
  const bodyInverse = new THREE.Quaternion()
  let board = false
  /** On a chair: the board hangs under the rider, so the eyes frame the ride as they do on skis. */
  let seated = false
  /**
   * First person stood down for a crash: the camera cuts out of the head to watch the
   * wipeout from behind, then cuts back in once the rider is up (a view from the head
   * tumbles with it, and on a board most of the body is hidden from there).
   */
  let wipeout = false
  let landingSightBlend = 0
  const landingSight = new THREE.Quaternion()
  const lookDown = new THREE.Quaternion()
  const pitchAxis = new THREE.Vector3(1, 0, 0)
  const eyeShift = new THREE.Vector3()
  // Three.js cameras look down -Z; the skier faces +Z, so turn the camera around.
  const turnAround = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI)
  const eyePos = new THREE.Vector3()
  const smoothQuat = new THREE.Quaternion()
  const sight = new THREE.Vector3()
  const sightRight = new THREE.Vector3()
  const levelRight = new THREE.Vector3()
  const rollAxis = new THREE.Vector3()
  const rollFix = new THREE.Quaternion()
  /** Eyes level: turn the view about its line of sight to take most of the roll out (FIRST_PERSON.level). */
  const levelView = (view: THREE.Quaternion, seen: FirstPersonInput) => {
    sight.set(0, 0, -1).applyQuaternion(view)
    sightRight.set(1, 0, 0).applyQuaternion(view)
    // The level right-hand direction for this line of sight: sight x world up.
    levelRight.set(-sight.z, 0, sight.x)
    const flat = levelRight.length()
    if (flat < 1e-3) return
    levelRight.divideScalar(flat)
    const roll = Math.atan2(sight.dot(rollAxis.crossVectors(levelRight, sightRight)), levelRight.dot(sightRight))
    const share = levelShare(roll, sight.y, seen)
    if (share > 0) view.premultiply(rollFix.setFromAxisAngle(sight, -roll * share))
  }
  let baseFov = camera.fov
  let shake = 1
  let landing = 0
  let landingAge = 1
  /** Extra degrees of FOV from speed; eased so it does not pump on every turn. */
  let speedFov = 0
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)')

  const applyFov = () => {
    if (mode === 'first' && !wipeout) {
      camera.fov = Math.min(FIRST_PERSON.maxFov + FIRST_PERSON.speedFov, firstPersonFov(camera.aspect) + speedFov)
    } else if (mode === 'follow') {
      camera.fov = baseFov + speedFov + lens
    } else {
      camera.fov = baseFov
    }
    camera.updateProjectionMatrix()
  }

  return {
    get mode() {
      return mode
    },
    /** Follow-camera field of view, degrees. */
    setFov(fov: number) {
      baseFov = fov
      applyFov()
    },
    setStyle(next: CameraStyle) {
      style = next
    },
    /** The follow camera in the air: hold the takeoff heading (true) or turn to the line of travel. */
    setAirHold(on: boolean) {
      airHold = on
    },
    setLandingView(on: boolean) {
      landingView = on
    },
    setSteadyEyes(on: boolean) {
      steadyEyes = on
    },
    /** Skis or a snowboard: the first-person view frames them differently. */
    setBoard(on: boolean) {
      board = on
    },
    /** Riding a chair (first person then frames a board as it does skis). */
    setSeated(on: boolean) {
      seated = on
    },
    /** First person is on but stood down for a crash: the rider should be drawn whole. */
    get wipeout() {
      return wipeout
    },
    /** Raise or lower the follow camera, metres. */
    setLift(metres: number) {
      lift = metres
    },
    /** In orbit view, the point the camera looks at (the orbit target); otherwise null. */
    get focus(): THREE.Vector3 | null {
      return mode === 'orbit' ? orbit.target : null
    },
    /** 0 turns chatter shake, landing dip and speed FOV off. */
    setShake(amount: number) {
      shake = amount
      if (amount === 0) {
        speedFov = 0
        landing = 0
      }
      applyFov()
    },
    landingImpulse(trick: TrickEvent) {
      if (mode !== 'follow' || motion.matches || shake === 0) return
      const weight = landingWeight(Math.sqrt(2 * PHYSICS.gravity * Math.max(0, trick.efh)))
      if (weight <= landingPulse(landingAge, landing)) return
      landing = weight
      landingAge = 0
    },
    snap() {
      snap = true
      ease = false
      landing = 0
      speedFov = 0
      applyFov()
    },
    /**
     * Hold a shot from `position` watching `look` (both copied), e.g. beside a
     * lift's top station so the camera never drives through the terminal.
     */
    holdShot(position: THREE.Vector3, look: THREE.Vector3, cut = false, fov: number | null = null) {
      // `cut`: be there this frame (a camera riding with a chair, or an edit between two shots).
      if (cut) snap = true
      if (!shot) {
        shot = { position: position.clone(), look: look.clone(), fov }
        shotLook.copy(look)
        return
      }
      shot.position.copy(position)
      shot.look.copy(look)
      shot.fov = fov
    },
    /** Back to the follow camera, easing out of the held shot rather than cutting. */
    releaseShot() {
      if (!shot) return
      shot = null
      snap = false
      ease = true
      easeTime = 0
    },
    get holding() {
      return shot !== null
    },
    setMode(next: CameraMode, state: SkiState) {
      mode = next
      landing = 0
      orbit.enabled = next === 'orbit'
      camera.near = next === 'first' ? 0.05 : 0.25
      applyFov()
      if (next === 'orbit') {
        orbit.target.set(state.x, state.y + 1, state.z)
        camera.position.set(state.x + 140, state.y + 120, state.z - 160)
        orbit.update()
      } else {
        snap = true
      }
    },
    /**
     * `blocked(x, z)` reports a tree or wall at a candidate camera spot; the
     * camera then pulls in toward the skier until it is clear.
     * `aimHint` softly pulls the look target toward a park feature or rail.
     */
    update(
      state: SkiState,
      sampleTerrain: SampleTerrain,
      dt: number,
      blocked?: (x: number, z: number) => boolean,
      eye?: THREE.Object3D,
      body?: THREE.Object3D,
      aimHint?: { x: number; z: number; strength?: number; distance?: number; jump?: boolean } | null,
    ) {
      landingAge += dt
      if (mode === 'orbit') {
        orbit.update()
        return
      }
      if (shot && mode !== 'first') {
        const k = snap ? 1 : 1 - Math.exp(-2.5 * dt)
        camera.position.lerp(shot.position, k)
        shotLook.lerp(shot.look, snap ? 1 : 1 - Math.exp(-6 * dt))
        camera.up.set(0, 1, 0)
        camera.lookAt(shotLook)
        const wantLens = shot.fov === null ? 0 : shot.fov - baseFov
        lens = snap ? wantLens : THREE.MathUtils.lerp(lens, wantLens, 1 - Math.exp(-2.5 * dt))
        speedFov = 0
        applyFov()
        lastLook.copy(shotLook)
        snap = false
        return
      }
      // Sense of speed: widen FOV from about 10 m/s, more in a tuck; gated with shake / reduced motion.
      const lively = shake > 0 && !motion.matches
      const wantFov = !lively ? 0 : mode === 'follow' ? speedLens(state.speed, state.tuck) : mode === 'first' && !wipeout ? firstPersonSpeedFov(state.speed) : 0
      speedFov = snap || !lively ? wantFov : THREE.MathUtils.lerp(speedFov, wantFov, 1 - Math.exp(-2.2 * dt))
      lens = snap || Math.abs(lens) < 0.05 ? 0 : lens * Math.exp(-2.4 * dt)
      applyFov()
      const down = mode === 'first' && state.crashed > 0 && state.mode === 'crashed'
      if (down !== wipeout) {
        wipeout = down
        // Cut both ways. An ease out of the head (2.4 s) outlasts most crashes (1.2 to 2.8 s):
        // the camera was still at head height in the snow cloud, rider out of shot, when they got up.
        snap = true
        ease = false
        applyFov()
      }
      if (mode === 'first' && eye && !wipeout) {
        // Eyes in the helmet, looking down far enough that the ski tips or the
        // board's nose, the hands and the poles are in view; further down in the
        // air, where the skis and the landing are what you watch.
        eye.updateWorldMatrix(true, false)
        eye.getWorldPosition(eyePos)
        // Look along the skis (root), not the torso, so a tuck does not stare at the snow.
        ;(body ?? eye).getWorldQuaternion(eyeQuat)
        const flying = Boolean(state.air) && !state.grounded
        const seen = { speed: state.speed, airTime: flying ? state.air!.time : null, grab: Boolean(state.air?.grab), board: board && !seated, flip: flying ? state.air!.flip : 0 }
        // Riding switch: which way you are going, seen from the skis (radians from the tips toward +X).
        travelLocal.set(state.vx, 0, state.vz).applyQuaternion(bodyInverse.copy(eyeQuat).invert())
        const turn = glance.step(
          {
            switch: state.ridingSwitch,
            travel: Math.atan2(travelLocal.x, travelLocal.z),
            speed: state.speed,
            board: board && !seated,
            air: flying ? { spin: state.air!.spin, flip: state.air!.flip, quick: Boolean(state.air!.quick) } : null,
            off: seated || Boolean(state.rail),
          },
          dt,
          snap,
        )
        // A little behind and above the eyes, where a helmet camera rides.
        if (board && body && !seated) {
          // In the body's frame (+Z down the hill, +Y up): in toward the board's centre line, then back
          // toward the tail; riding switch with the head swapped round, back toward the nose instead.
          body.worldToLocal(eyePos)
          eyePos.x *= 1 - FIRST_PERSON.boardCentre
          eyePos.y += FIRST_PERSON.boardUp
          eyePos.x -= FIRST_PERSON.boardBack * Math.sin(turn)
          eyePos.z -= FIRST_PERSON.boardBack * Math.cos(turn)
          body.localToWorld(eyePos)
        } else {
          // Skis: the camera stays toward the tails whichever way the head turns. Riding switch
          // that is the downhill side, so looking back the legs are behind the lens, not in front.
          eyePos.add(eyeShift.set(0, FIRST_PERSON.up, -FIRST_PERSON.back).applyQuaternion(eyeQuat))
        }
        // The skis pitch over every bump; the eyes much less.
        sight.set(0, 0, 1).applyQuaternion(eyeQuat)
        const settle = firstPerson.steadyPitch(Math.asin(THREE.MathUtils.clamp(sight.y, -1, 1)), seen, dt, snap)
        // The head turn is about the body's own up, so looking back the eyes follow the slope down.
        if (turn !== 0) eyeQuat.multiply(glanceTurn.setFromAxisAngle(upAxis, turn))
        eyeQuat.multiply(turnAround)
        levelView(eyeQuat, seen)
        const down = firstPerson.step(seen, dt, snap)
        // Looking back on skis the eyes come up the hill a little; on a board the head swaps ends
        // whole and frames the board as it does riding forward.
        const back = board && !seated ? 0 : Math.min(1, Math.abs(turn) / FIRST_PERSON.glance)
        // Looking back, the skis' nod over a bump shows the other way up (cos of the turn).
        lookDown.setFromAxisAngle(pitchAxis, -(down + (FIRST_PERSON.glanceLookDown - down) * back + settle * Math.cos(turn)))
        eyeQuat.multiply(lookDown)
        if (lively && !seated && state.grounded && aimHint?.jump) {
          const lip = sampleTerrain(aimHint.x, aimHint.z)
          if (lip) {
            sight.set(aimHint.x, lip.height, aimHint.z).sub(eyePos).applyQuaternion(bodyInverse.copy(eyeQuat).invert())
            const raise = jumpSightLift(sight.x, sight.y, sight.z, aimHint.distance ?? sight.length(), state.speed, board)
            if (raise > 0) eyeQuat.multiply(lookDown.setFromAxisAngle(pitchAxis, raise))
          }
        }
        const air = flying ? state.air : null
        const view = (steadyEyes || motion.matches) && air && !air.quick && air.time + air.timeToLand > 0.4
          ? airSight(state.vx, state.vy, state.vz, air.timeToLand, PHYSICS.gravity) : null
        if (view) landingSight.setFromAxisAngle(upAxis, view.yaw).multiply(lookDown.setFromAxisAngle(pitchAxis, -view.down))
        // Blend back to the rider's eyes as the skis meet snow, including after switch landings.
        const sightShare = view ? 1 : 0
        landingSightBlend = snap ? sightShare : THREE.MathUtils.lerp(landingSightBlend, sightShare, 1 - Math.exp(-(view ? 9 : 5) * dt))
        if (landingSightBlend > 0.001) eyeQuat.slerp(landingSight, landingSightBlend)
        // Smoothed so body sway does not jitter, a touch looser through a spin.
        if (snap) smoothQuat.copy(eyeQuat)
        else smoothQuat.slerp(eyeQuat, 1 - Math.exp(-firstPerson.followRate(seen) * dt))
        camera.position.copy(eyePos)
        camera.quaternion.copy(smoothQuat)
        if (state.chatter > 0.05 && lively && !steadyEyes && !motion.matches) {
          // Continuous ski vibration keeps the same rhythm at different
          // frame rates, including when stepping through a replay.
          const vibration = (state.chatter - 0.05) * 0.007 * shake
          camera.position.x += Math.sin(state.time * 47) * vibration
          camera.position.y += Math.sin(state.time * 61) * vibration * 0.65
        }
        snap = false
        return
      }
      const handing = ease ? THREE.MathUtils.smoothstep(easeTime / EASE_SECONDS, 0, 1) : 1
      // Out of a held shot the camera starts from where the shot left it.
      if (ease && easeTime === 0) follow.place(camera.position.x, camera.position.y, camera.position.z)
      const frame = follow.step(state, sampleTerrain, dt, {
        style,
        blocked,
        aim: mode === 'follow' ? aimHint : null,
        motion: lively,
        lift,
        dip: lively ? landingPulse(landingAge, landing) * 0.16 * shake : 0,
        rate: THREE.MathUtils.lerp(2.2, 6, handing),
        snap,
        snapHeading: ease && easeTime === 0,
        airHold,
        landingView,
      })
      camera.position.set(frame.x, frame.y, frame.z)
      target.set(frame.lookX, frame.lookY, frame.lookZ)
      // Edge chatter shakes the view a little.
      if (state.chatter > 0.05 && lively) {
        const k = state.chatter * 0.018 * shake
        camera.position.x += Math.sin(state.time * 47) * k
        camera.position.y += Math.sin(state.time * 61) * k * 0.65
      }
      camera.up.set(0, 1, 0)
      if (ease) {
        // Out of a held shot: the look swings round to the follow view as the camera travels.
        lastLook.lerp(target, 1 - Math.exp(-THREE.MathUtils.lerp(2.6, 14, handing) * dt))
        camera.lookAt(lastLook)
        easeTime += dt
        if (easeTime >= EASE_SECONDS) ease = false
      } else {
        lastLook.copy(target)
        camera.lookAt(target)
      }
      snap = false
    },
    dispose() {
      orbit.dispose()
    },
  }
}
