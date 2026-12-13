import { LAB_DEFAULTS, describeAttempt, type FreestyleLab, type LabOptions } from '../app/freestyleLab'
import type { Approach } from '../app/rideLog'
import type { AirScheme } from '../app/airScheme'
import { airPicker } from './parkMode'
import { DRILLS, type Drill } from '../app/practice'
import './freestyleLab.css'

interface Actions {
  pick(scheme: AirScheme): void
  apply(options: LabOptions): void
  retry(): void
  drill?: (id: Drill) => void
  retryHint: string
  close(): void
  copy(button: HTMLButtonElement): void
}

export function renderLab(panel: HTMLElement, lab: FreestyleLab, scheme: AirScheme, approach: Approach | null, body: boolean, actions: Actions) {
  panel.innerHTML = `
    <header><div><small>LOCAL PRACTICE</small><h2>Freestyle lab</h2></div><button class="close">Back</button></header>
    <section data-nav-group>
      <div class="lab-actions"><button id="lab-retry" class="primary" data-nav-start></button><button id="lab-pin"></button><button id="lab-copy">Copy ride report</button></div>
      <p id="lab-note"></p>
      <div id="lab-drills"></div>
      <div id="lab-picker"></div>
    </section>
    <section data-nav-group>
      <h3>Controller check</h3>
      <p>Move each stick through a circle, then release it. Set each dead zone just above its resting drift. Values below show raw input.</p>
      <div class="lab-meters"></div>
      <div class="lab-sliders"></div>
    </section>
    <section data-nav-group><h3>Experiments</h3>
      <p>Adjustments reset on reload. This device remembers the air layout. Change run-in help and spin finishing in Settings. Camera shake and reduced motion settings can suppress rumble and the raised view.</p>
      <div class="lab-switches"></div>
    </section>
    <section data-nav-group><h3>Last four jumps · newest first</h3><div class="lab-history"></div></section>`
  const get = (id: string) => panel.querySelector<HTMLButtonElement>('#lab-' + id)!
  panel.querySelector('button.close')!.addEventListener('click', actions.close)
  actions.copy(get('copy'))
  const retry = get('retry'), pin = get('pin')
  const refresh = () => {
    const target = lab.pin ?? approach
    retry.disabled = pin.disabled = !target
    retry.textContent = target ? `Retry ${target.what} · ${Math.round(target.state.speed * 3.6)} km/h` : 'No approach yet'
    pin.textContent = lab.pin ? 'Unpin approach' : 'Pin approach'
    get('note').textContent = target
      ? `${lab.pin ? 'Pinned' : 'Latest'} run-up · about ${target.lead.toFixed(1)} s before takeoff. ${lab.pin ? actions.retryHint : 'Retry leaves the challenge for free ski.'}`
      : 'Ride a jump or rail, then pause here to repeat the approach.'
    for (const button of panel.querySelectorAll('button[data-drill]')) {
      button.setAttribute('aria-pressed', String(button.getAttribute('data-drill') === lab.practice.active))
    }
  }
  if (actions.drill) {
    const drills = panel.querySelector<HTMLElement>('#lab-drills')!
    drills.innerHTML = `<h3>Demo park · ${lab.practice.completed.size}/${DRILLS.length} clean goals</h3><p>Pick a feature to leave your run and pin a rolling start. Land clean or perfect to check off its goal this session.</p><div></div>`
    for (const [id, label, goal] of DRILLS) {
      const choice = document.createElement('button')
      choice.dataset.drill = id
      choice.innerHTML = `<strong>${lab.practice.completed.has(id) ? '✓ ' : ''}${label}</strong><small>${goal}</small>`
      choice.onclick = () => actions.drill?.(id)
      drills.lastElementChild!.append(choice)
    }
  }
  retry.onclick = actions.retry
  pin.onclick = () => { lab.toggle(approach); refresh() }
  refresh()
  const picker = get('picker')
  if (body) picker.textContent = 'Steer + body is enabled. Turn it off in Settings to compare regular controller layouts.'
  else picker.append(airPicker(scheme, actions.pick, 'Air layout'))
  for (const name of ['Left X', 'Left Y', 'Right X', 'Right Y']) {
    const label = document.createElement('label')
    label.innerHTML = name + ' <meter min="-1" max="1" value="0"></meter> <span>0%</span>'
    panel.querySelector('.lab-meters')!.append(label)
  }
  const o = lab.options
  function slider(key: 'padDeadZone' | 'trickDeadZone' | 'trickSensitivity' | 'rumbleStrength', title: string, min: number, max: number, step: number) {
    const row = document.createElement('label')
    row.innerHTML = `${title}<input type="range" min="${min}" max="${max}" step="${step}" value="${Math.round(o[key] * 100)}"><output></output>`
    const range = row.querySelector('input')!, value = row.querySelector('output')!
    value.textContent = range.value + '%'
    range.oninput = () => {
      o[key] = range.valueAsNumber / 100
      value.textContent = range.value + '%'
      actions.apply(o)
    }
    panel.querySelector('.lab-sliders')!.append(row)
  }
  slider('padDeadZone', 'Left dead zone', 0, 35, 1)
  slider('trickDeadZone', 'Right dead zone', 0, 35, 1)
  slider('trickSensitivity', 'Trick sensitivity · C/D', 50, 150, 5)
  slider('rumbleStrength', 'Vibration strength', 0, 100, 5)
  function toggle(key: 'radialPad' | 'mouseGrabs' | 'trimLip' | 'landingView' | 'steadyEyes' | 'showInputs', name: string) {
    const button = document.createElement('button')
    const paint = () => {
      button.textContent = name + (o[key] ? ' · On' : ' · Off')
      button.setAttribute('aria-pressed', String(o[key]))
    }
    button.onclick = () => { o[key] = !o[key]; paint(); actions.apply(o) }
    paint()
    panel.querySelector('.lab-switches')!.append(button)
  }
  toggle('radialPad', 'Radial dead zones')
  toggle('mouseGrabs', 'Mouse grabs · left / right')
  toggle('trimLip', 'Allow lip speed trim')
  toggle('landingView', 'Raised park view')
  toggle('steadyEyes', 'Face landing · first person')
  toggle('showInputs', 'Input overlay')
  const reset = document.createElement('button')
  reset.textContent = 'Reset adjustments'
  reset.onclick = () => {
    Object.assign(o, LAB_DEFAULTS)
    actions.apply(o)
    panel.dispatchEvent(new Event('labreset'))
  }
  panel.querySelector('.lab-switches')!.append(reset)
  const log = panel.querySelector('.lab-history')!
  if (!lab.attempts.length) log.textContent = 'Land a jump to see your timing, takeoff inputs and speed corrections.'
  for (const attempt of lab.attempts) {
    const row = document.createElement('p')
    row.textContent = describeAttempt(attempt)
    log.append(row)
  }
  panel.scrollTop = 0
}

export function showAxes(panel: HTMLElement, axes: readonly number[]) {
  panel.querySelectorAll('meter').forEach((meter, i) => {
    const percent = Math.round((axes[i] ?? 0) * 100)
    if (Math.round(meter.value * 100) === percent) return
    meter.value = percent / 100
    meter.nextElementSibling!.textContent = percent + '%'
  })
}
