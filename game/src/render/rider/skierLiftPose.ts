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

/** How the rider sits or stands on the snowmobile (see SledRide.riderPose). */
export interface SledRiderPose {
  /** The bars, -1..1 (positive turned right). */
  bars: number
  /** The sled's lean onto its edge, radians (+ right side down): the rider hangs off the inside of it. */
  lean: number
  /** 0 sat on the seat .. 1 standing on the running boards. */
  stand: number
  /** 0..1, knees soaking up a landing. */
  absorb: number
  /** -1 weight back .. 1 weight forward over the bars (the gas, a climb, the skis lifting). */
  fore: number
  /** -1..1, the uphill side on a sidehill (+ right): that boot goes forward and the hips go over it. */
  sidehill: number
}

/**
 * Driving the snowmobile: astride the seat cruising, up on the running boards in loose snow,
 * over jumps and in hard turns, both hands on the grips (they turn with the bars). Standing, the
 * hips go over the inside of a lean and the head stays level and looks into the turn; on a
 * sidehill the uphill boot goes forward and the hips hang over it; the gas and a climb bring the
 * weight forward over the bars, and a landing folds the knees. The root sits on the seat (as on
 * a chair), tilted with the sled's body.
 */
export function applySledPose(args: SledRiderPose & {
  hips: THREE.Object3D
  spine: THREE.Object3D
  chest: THREE.Object3D
  head: THREE.Object3D
  skis: THREE.Object3D[]
  placeArm: (hand: number, handPos: THREE.Vector3, tip: THREE.Vector3, inRoot?: boolean, floor?: number) => void
  fitLegs: () => void
}) {
  const { bars, lean, stand, absorb, fore, sidehill, hips, spine, chest, head, skis, placeArm, fitLegs } = args
  // The body hangs off the inside of the lean (more standing up), and over the uphill board on a sidehill.
  const hang = THREE.MathUtils.clamp(lean, -0.7, 0.7) * (0.12 + 0.2 * stand) + sidehill * 0.1 * stand
  const rise = 0.5 + 0.25 * stand - 0.15 * absorb * (0.4 + 0.6 * stand)
  hips.position.set(-hang, rise, -0.02 + 0.07 * stand + fore * 0.06)
  // The sled leans under the rider; the body stays nearer upright (hips over the inside board,
  // torso back toward vertical), so a hard carve reads as a lean, not a fall off the side.
  hips.rotation.z = -lean * 0.28 + bars * 0.05
  spine.rotation.x = 0.34 + 0.24 * stand + fore * 0.14 + absorb * 0.12
  spine.rotation.z = -lean * 0.14 + bars * 0.08
  chest.rotation.x = 0.08 + 0.08 * stand
  // Eyes up the track over the windscreen, level through a lean, into the turn.
  head.rotation.x = -0.32 - 0.22 * stand - fore * 0.1
  head.rotation.y = bars * 0.25 + lean * 0.35
  head.rotation.z = -lean * 0.3
  // Boots on the running boards, toes out a little; the uphill one forward on a sidehill.
  const ahead = Math.abs(sidehill) * 0.16 * stand
  skis[0].position.set(0.34, -0.06, 0.3 + (sidehill < 0 ? ahead : -ahead * 0.5))
  skis[1].position.set(-0.34, -0.06, 0.3 + (sidehill > 0 ? ahead : -ahead * 0.5))
  skis[0].rotation.set(0, 0.18, 0)
  skis[1].rotation.set(0, -0.18, 0)
  fitLegs()
  // The grips, turning with the bars about the steering post.
  const turn = bars * 0.42
  for (let i = 0; i < 2; i++) {
    const side = i === 0 ? 1 : -1
    const x = side * 0.33 * Math.cos(turn)
    const z = 0.56 + side * 0.33 * Math.sin(turn)
    placeArm(i, new THREE.Vector3(x, 0.64, z), new THREE.Vector3(x, 0.3, z + 0.3), true)
  }
}
