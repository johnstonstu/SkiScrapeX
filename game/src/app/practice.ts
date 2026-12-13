import { createSkier, type Slope, type TrickEvent } from '../sim'
import { FEATURES, type PlacedFeature } from '../world/park'
import type { Approach } from './rideLog'

export const DRILLS = [
  ['kickerS', 'Small', 'Land straight'],
  ['kickerM', 'Medium', 'Hold a grab'],
  ['kickerL', 'Large', 'Land a 180'],
  ['kickerXL', 'XL gap', 'Land a 360'],
  ['box', 'Box', 'Slide 5 m'],
  ['rail', 'Rail', 'Slide 7 m'],
] as const
export type Drill = typeof DRILLS[number][0]

/** The demo course leaves 30 m between features. Avoid spawning on the previous landing. */
export function practiceStart(slope: Slope, features: PlacedFeature[], id: Drill): Approach {
  const f = features.find((feature) => feature.spec.label === FEATURES[id].label)
  if (!f) throw new Error(`Missing demo park feature ${id}`)
  const speed = f.window ? (f.window[0] + f.window[1]) / 2 : 8
  const runIn = Math.min(22, speed * 1.8)
  const x = f.x - f.dirX * runIn, z = f.z - f.dirZ * runIn
  const state = createSkier({ ...slope, spawn: { x, z, heading: Math.atan2(-f.dirX, f.dirZ), speed } })
  const distance = Math.hypot((f.lip?.x ?? f.x) - x, (f.lip?.z ?? f.z) - z)
  return { what: f.spec.label, lead: distance / speed, state }
}

export function meetsDrill(id: Drill, event: TrickEvent) {
  if (event.grade !== 'clean' && event.grade !== 'perfect') return false
  if (id === 'box' || id === 'rail') return event.kind === 'rail' && !event.slipped && event.railMetres >= (id === 'box' ? 5 : 7)
  if (event.kind !== 'air' || event.hop || event.flips !== 0) return false
  if (id === 'kickerM') return Boolean(event.grab)
  const target = id === 'kickerS' ? 0 : id === 'kickerL' ? 180 : 360
  return Math.abs(Math.abs(event.spinDeg) - target) < 30
}

/** One attempt per retry. A goal only counts at the selected feature. */
export function createPractice() {
  let active: Drill | null = null
  let riding = false
  let caught: string | undefined
  const completed = new Set<Drill>()
  return {
    get active() { return active },
    completed,
    choose(id: Drill | null) { active = id; riding = false },
    retry() { riding = Boolean(active); caught = undefined },
    // An early pop can start on plain snow. Identify the feature at first contact.
    onRail(under: () => { what: string }) {
      if (riding && !caught) caught = under().what
    },
    cancel() { riding = false },
    finish(event: TrickEvent, what: string | undefined) {
      if (!riding || !active || event.kind === 'snow') return
      riding = false
      const feature = event.kind === 'rail' ? caught ?? what : what
      if (feature === FEATURES[active].label && meetsDrill(active, event)) completed.add(active)
    },
  }
}
