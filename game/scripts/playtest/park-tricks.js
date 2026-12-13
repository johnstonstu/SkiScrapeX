/**
 * Park tricks, a playtest player script (a scenario's `init`). On the demo park's XL gap jump it
 * plays a list of tricks on the keyboard as a player on the regular controls would, each from 25 m
 * up the run-in, the next one a second and a half after the landing. Its `tick(names)` runs before
 * every frame (the scenario's `tick`). Keys: Space jumps, the arrows steer, spin and flip, J and K
 * grab with the left and the right hand. `window.__parkTricks.log` lists what each trick did.
 */
(() => {
  const held = {}
  const key = (code, down) => {
    if (!!held[code] === down) return
    held[code] = down
    window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: code, bubbles: true }))
  }
  const CODES = ['Space', 'ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'KeyJ', 'KeyK']
  const letGo = () => CODES.forEach((code) => key(code, false))
  // Crouched from 10 m out, jump let go at the lip.
  const pop = (c) => c.air === 0 && c.toLip > -10 && c.toLip < -0.4
  /**
   * Each trick: the keys held, from the metres to the lip (negative before it), the seconds in the
   * air (0 on the snow), the spin so far (degrees) and the speed (m/s).
   */
  const TRICKS = {
    // Wound up: right held from 6 m out, then in the air until about 270.
    prewind360: (c) => ({ Space: pop(c), ArrowRight: c.air === 0 ? c.toLip > -6 : c.spin < 270 }),
    // The same with jump let go a beat early, on the ramp (0.15 s before the lip).
    earlyPop360: (c) => ({ Space: c.air === 0 && c.toLip > -10 && c.toLip < -0.15 * c.speed, ArrowRight: c.air === 0 ? c.toLip > -6 : c.spin < 270 }),
    // Tucked (up held) all the way into the jump and popped: a straight air, not a front flip.
    tuckPop: (c) => ({ ArrowUp: true, Space: pop(c) }),
    // A straight air with a change of grabs: the left hand (a mute), then the right (a safety).
    grabChange: (c) => ({ Space: pop(c), KeyJ: c.air > 0.25 && c.air < 0.8, KeyK: c.air > 0.9 && c.air < 1.5 }),
    // A backflip must be wound up before takeoff.
    backflip: (c) => ({ Space: pop(c), ArrowDown: c.air === 0 && c.toLip > -4 }),
    // Negative control: right pressed only in the air must leave this jump straight.
    holdSpin: (c) => ({ Space: pop(c), ArrowRight: c.air > 0 }),
  }
  let index = -1
  let phase = 'start'
  let doneAt = 0
  let kicker = null
  window.__parkTricks = {
    log: [],
    tick(names) {
      const g = window.__game
      const s = g?.skier
      if (!s || phase === 'done') return
      kicker ??= g.stage.features().find((f) => f.spec.label === 'XL gap jump' && f.lip && f.window) ?? null
      if (!kicker) return
      if (phase === 'start') {
        letGo()
        if (++index >= names.length) {
          phase = 'done'
          return
        }
        // 25 m up the run-in on the jump's axis, heading down it a little faster than the middle of its window.
        const back = 25
        s.x = kicker.lip.x - kicker.dirX * back
        s.z = kicker.lip.z - kicker.dirZ * back
        s.y = g.stage.slope.sampleTerrain(s.x, s.z)?.height ?? s.y
        s.heading = Math.atan2(-kicker.dirX, kicker.dirZ)
        const v = (kicker.window[0] + kicker.window[1]) / 2 + 1.5
        s.vx = kicker.dirX * v
        s.vy = 0
        s.vz = kicker.dirZ * v
        s.speed = v
        s.grounded = true
        s.air = null
        s.crashed = 0
        s.ridingSwitch = false
        s.pivot = 0
        phase = 'ride'
        return
      }
      if (phase === 'landed') {
        if (s.time >= doneAt && s.crashed <= 0) phase = 'start'
        return
      }
      const toLip = (s.x - kicker.lip.x) * kicker.dirX + (s.z - kicker.lip.z) * kicker.dirZ
      const flying = Boolean(s.air) && !s.grounded
      if (phase === 'air' && !flying) {
        letGo()
        phase = 'landed'
        doneAt = s.time + 1.5
        this.log.push({ trick: names[index], name: s.trick?.name ?? null, grade: s.trick?.grade ?? null, spin: s.trick?.spinDeg ?? null })
        return
      }
      if (flying) phase = 'air'
      const c = { toLip, air: flying ? Math.max(s.air.time, 1e-3) : 0, spin: s.air ? (Math.abs(s.air.spin) * 180) / Math.PI : 0, speed: Math.hypot(s.vx, s.vz) }
      const want = TRICKS[names[index]](c)
      for (const code of CODES) key(code, Boolean(want[code]))
    },
  }
})()
