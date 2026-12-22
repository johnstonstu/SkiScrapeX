import { FREESTYLE, type SkiState, type TrickEvent } from '../sim'

/** Gamepad rumble driven by edge chatter, landings, rails and crashes. */
export function createHaptics(rumble: (weak: number, strong: number, durationMs?: number) => void) {
  let nextPulse = 0
  let airborne = false
  let popFelt = false
  let confirmed = 0
  let gradedLanding = false
  let onRail = false
  let crashed = false
  let descent = 0
  let lastPress: 'none' | 'nose' | 'tail' = 'none'
  let slashing = false
  const motion = typeof window !== 'undefined' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null

  return {
    reset() {
      airborne = onRail = crashed = slashing = false
      popFelt = gradedLanding = false
      confirmed = 0
      descent = 0
      lastPress = 'none'
      nextPulse = 0
    },
    landing(trick: TrickEvent) {
      if (motion?.matches) return
      gradedLanding = true
      const hard = trick.grade === 'crash' || trick.grade === 'sketchy'
      const impact = Math.min(1, 0.2 + Math.sqrt(Math.max(0, trick.efh) * 19.6) * 0.05)
      rumble(hard ? 0.35 : 0.2 * impact, hard ? 0.85 : 0.35 + impact * 0.45, hard ? 140 : 70)
    },
    nearMiss(closing: number) {
      if (motion?.matches) return
      const soft = Math.min(1, closing / 8)
      rumble(0.08 + soft * 0.18, 0.12 + soft * 0.22, 55)
    },
    update(s: SkiState, now: number) {
      // Match grabChain's scoring threshold without building an array every frame.
      let held = 0
      if (s.air?.grabs) {
        for (const grab of s.air.grabs) if (grab.time >= FREESTYLE.grabMinTime) held++
      } else if (s.air?.grab && s.air.grabTime >= FREESTYLE.grabMinTime) held = 1
      const newHold = held > confirmed
      confirmed = held
      if (motion?.matches) {
        airborne = !s.grounded
        onRail = Boolean(s.rail)
        crashed = s.crashed > 0
        descent = Math.max(0, -s.vy)
        return
      }
      if (!s.air) popFelt = false
      if (s.crashed > 0 && !crashed) {
        if (!gradedLanding) rumble(0.55, 1, 180)
        nextPulse = now + 180
      } else if (s.rail && !onRail) {
        rumble(0.2, 0.45, 60)
        nextPulse = now + 120
      } else if (!popFelt && s.air && (s.air.popUp ?? 0) > 0.1 && s.air.time < 0.2) {
        popFelt = true
        rumble(0.25, Math.min(0.48, 0.14 + (s.air.popUp ?? 0) * 0.08), 45)
        nextPulse = now + 100
      } else if (newHold && !gradedLanding && !s.grounded && !s.rail && s.crashed <= 0) {
        // A light click for contact, then a deeper one for a linked grab.
        if (held > 1) rumble(0.36, 0.22, 55)
        else rumble(0.24, 0.08, 35)
      } else if (!gradedLanding && airborne && s.grounded && !s.rail && s.crashed <= 0) {
        const impact = Math.min(1, descent / 7)
        if (impact > 0.12) rumble(0.15 * impact, 0.25 + impact * 0.5, 50 + impact * 60)
      }
      if (gradedLanding || (airborne && s.grounded)) nextPulse = Math.max(nextPulse, now + 150)
      gradedLanding = false
      const press = s.rail?.press ?? 'none'
      if (s.rail && onRail && press !== 'none' && press !== lastPress) {
        rumble(0.18, 0.38, 55)
        nextPulse = now + 100
      }
      lastPress = press
      // A manual: the pad starts to buzz as the balance nears either end, and thumps when it slashes out.
      const legs = s.legs
      if (legs && legs.slash > 0 && !slashing) rumble(0.45, 0.75, 180)
      slashing = Boolean(legs && legs.slash > 0)
      const tip = legs?.manual ? Math.max(0, (Math.abs(legs.balance) - 0.45) / 0.55) : 0
      if (s.rail) {
        // Short warnings grow closer together as the rider approaches a slip.
        const danger = Math.min(1, (Math.abs(s.rail.balance) - 0.38) / 0.62)
        if (danger > 0 && now >= nextPulse) {
          rumble(0.09 + 0.26 * danger, 0.05 + 0.21 * danger, 40)
          nextPulse = now + 230 - 135 * danger
        }
      } else if (tip > 0 && now >= nextPulse) {
        rumble(0.1 + tip * 0.5, tip * 0.25, 70)
        nextPulse = now + 80
      } else if (s.grounded && s.chatter > 0.08 && now >= nextPulse) {
        rumble(0.12 + s.chatter * 0.5, s.chatter * 0.22, 85)
        nextPulse = now + 70
      } else if (s.grounded && s.sink > 0.14 && s.speed > 5 && now >= nextPulse) {
        // Soft powder rumble — float/plow pressure, not edge chatter.
        const soft = Math.min(1, s.sink * 2.2 + s.skid * 0.4)
        rumble(0.08 + soft * 0.22, soft * 0.12, 70)
        nextPulse = now + 95
      }
      airborne = !s.grounded
      onRail = Boolean(s.rail)
      crashed = s.crashed > 0
      descent = Math.max(0, -s.vy)
    },
  }
}
