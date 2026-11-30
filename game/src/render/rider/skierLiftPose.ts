import * as THREE from 'three'

/** Sitting on a chair: soft swing and hands on the bar. */
export function applySitPose(args: {
  ridePhase: number
  boarding: boolean
  hips: THREE.Object3D
  spine: THREE.Object3D
  chest: THREE.Object3D
  head: THREE.Object3D
  skis: THREE.Object3D[]
  placeBoard: (x: number, y: number, z: number, edge: number, yaw?: number, pitch?: number) => void
  placeArm: (hand: number, handPos: THREE.Vector3, tip: THREE.Vector3, inRoot?: boolean, floor?: number) => void
  fitLegs: () => void
  scratch: THREE.Vector3
  /** Extra leg swing from an idle move, metres. */
  legSwing?: number
}) {
  const { ridePhase, boarding, hips, spine, chest, head, skis, placeBoard, placeArm, fitLegs, scratch } = args
  const swing = Math.sin(ridePhase) * 0.045 + (args.legSwing ?? 0)
  hips.position.set(0, 0.5, 0)
  spine.rotation.x = -0.1
  chest.rotation.x = -0.04
  head.rotation.y = Math.sin(ridePhase * 0.23) * 0.5
  head.rotation.x = 0.1
  skis[0].position.set(0.14, -0.16, 0.44 + swing)
  skis[1].position.set(-0.14, -0.16, 0.44 - swing)
  skis[0].rotation.x = -0.07 - swing
  skis[1].rotation.x = -0.07 + swing
  if (boarding) placeBoard(0, -0.2, 0.46, 0, Math.PI / 2, swing)
  fitLegs()
  // Hands rest on the bar, poles across the lap.
  placeArm(0, scratch.set(0.2, -0.2, 0.34).clone(), new THREE.Vector3(0.3, 0.2, 1.2))
  placeArm(1, scratch.set(-0.2, -0.2, 0.34).clone(), new THREE.Vector3(-0.3, 0.2, 1.2))
}

/**
 * Driving the snowmobile: astride the seat, boots on the running boards, leaning a little
 * over the bars with both hands on the grips. The root sits on the seat (as on a chair);
 * `steer` (-1..1, positive right) turns the bars, so one hand comes back and the other
 * reaches, and the body leans into the turn. `squat` (0..1) is the throttle pulling the
 * rider back against the bars; `bump` lifts the seat off the rider a moment after a landing.
 */
export function applySledPose(args: {
  steer: number
  squat: number
  bump: number
  hips: THREE.Object3D
  spine: THREE.Object3D
  chest: THREE.Object3D
  head: THREE.Object3D
  skis: THREE.Object3D[]
  placeArm: (hand: number, handPos: THREE.Vector3, tip: THREE.Vector3, inRoot?: boolean, floor?: number) => void
  fitLegs: () => void
}) {
  const { steer, squat, bump, hips, spine, chest, head, skis, placeArm, fitLegs } = args
  hips.position.set(-steer * 0.03, 0.5 + bump * 0.06, -0.02)
  hips.rotation.z = steer * 0.08
  spine.rotation.x = 0.34 - squat * 0.08
  spine.rotation.z = steer * 0.1
  chest.rotation.x = 0.08
  // Eyes up the track over the windscreen.
  head.rotation.x = -0.32
  head.rotation.y = steer * 0.25
  // Boots on the running boards, toes out a little; the knees come up and out.
  skis[0].position.set(0.34, -0.06, 0.3)
  skis[1].position.set(-0.34, -0.06, 0.3)
  skis[0].rotation.set(0, 0.18, 0)
  skis[1].rotation.set(0, -0.18, 0)
  fitLegs()
  // The grips, turning with the bars about the steering post.
  const turn = steer * 0.42
  for (let i = 0; i < 2; i++) {
    const side = i === 0 ? 1 : -1
    const x = side * 0.33 * Math.cos(turn)
    const z = 0.56 + side * 0.33 * Math.sin(turn)
    placeArm(i, new THREE.Vector3(x, 0.64, z), new THREE.Vector3(x, 0.3, z + 0.3), true)
  }
}
