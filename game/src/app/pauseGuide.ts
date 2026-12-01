import { padDiagram } from '../ui/padDiagram'
import { keyboardDiagram, touchDiagram, touchDiagramCompact } from '../ui/controlDiagrams'
import type { KeyBindings } from '../player/keyBindings'
import { swapKeyText } from '../ui/keyLabels'
type InputMode = 'keys' | 'pad' | 'touch'
type Binding = Record<InputMode, string>

interface ControlRow {
  name: string
  binding: Binding
  detail: string | Binding
}

const movement: ControlRow[] = [
  { name: 'Steer', binding: { keys: 'A / D · ← / →', pad: 'Left stick ← / →', touch: 'Stick ← / →' }, detail: 'Tap for a small edge change. Hold to commit to a turn.' },
  { name: 'Push or tuck', binding: { keys: 'W · ↑', pad: 'Left stick ↑', touch: 'Stick ↑' }, detail: 'Push off at low speed, tuck to carry speed, or speed up a lift ride.' },
  { name: 'Brake', binding: { keys: 'S · ↓', pad: 'RB / R1 · Left stick ↓', touch: 'Stick ↓' }, detail: 'Snowplough slowly. At speed, scrub speed with a hockey stop.' },
  { name: 'Crouch and pop', binding: { keys: 'Space', pad: 'A / ×', touch: 'Jump' }, detail: 'Hold to crouch and absorb moguls. Release to pop. A short tap unweights the skis in deep snow.' },
  { name: 'Hop 180', binding: { keys: 'Space + A / D', pad: 'A / × + left stick ← / →', touch: 'Jump + stick ← / →' }, detail: 'Riding switch (backwards), tap jump with left or right to hop round to forward. To go switch on purpose, hold the crouch a moment with a direction, then let go.' },
]

const park: ControlRow[] = [
  { name: 'Rollers and jumps', binding: { keys: 'Space', pad: 'A / ×', touch: 'Jump' }, detail: 'Ride rollers with soft knees. For a jump, line up straight, use the speed hint, and release crouch at the lip. A step-down lands below takeoff.' },
  { name: 'Spins and flips', binding: { keys: 'A / D · W / S', pad: 'Left stick ← / → · ↑ / ↓', touch: 'Stick ← / → · ↑ / ↓ in air' }, detail: 'Left and right spin. Up and down flip or cork a spin. Ease off before touchdown and line up with the landing.' },
  { name: 'Grabs', binding: { keys: 'J left hand · K right hand', pad: 'LT / L2 left hand · RT / R2 right hand', touch: 'L / R in the air + stick' }, detail: 'Left hand: mute, up nose, down Japan. Right hand: safety, up critical, down tail. Both hands: truck driver. Release before landing.' },
  { name: 'Boxes and rails', binding: { keys: 'Space · A / D · W / S', pad: 'A / × · Left stick', touch: 'Jump · stick' }, detail: 'Start on a wide box. Steer against the lean, and up or down for a nose or tail press. Crouch on the take-on with left or right and let go to spin on (hold the direction for a 270). Pop on the rail to switch up, or near the end to spin off. With no direction, a pop turns you forward.' },
]

const shortcuts: ControlRow[] = [
  { name: 'Pause / menus', binding: { keys: 'Esc · T · O · G · H', pad: 'Start / Options · View / Share', touch: 'Pause' }, detail: {
    keys: 'Esc pauses. T opens runs and parks, O opens rider and gear, G opens settings, and H opens challenges.',
    pad: 'Start pauses. View opens runs and parks. Rider and gear is in the pause menu.',
    touch: 'Tap Pause to open runs and parks, rider and gear, settings, or challenges.',
  } },
  { name: 'Camera and map', binding: { keys: 'C · M', pad: 'LB / L1 · D-pad ↓', touch: 'Pause → Camera or Map' }, detail: 'Cycle follow, first-person, and orbit cameras. Toggle the resort map.' },
  { name: 'Session marker', binding: { keys: 'Hold B · tap B', pad: 'Hold D-pad ↑ · tap D-pad ↑', touch: 'Hold ⚑ · tap ⚑' }, detail: 'Hold to drop a marker where you stand (the top of a park, say). Tap to go straight back to it, facing the way you were going. Free ski only; it lasts until you reload.' },
  { name: 'Restart or skip lift', binding: { keys: 'R · Enter', pad: 'Pause → Restart · B / ○', touch: 'Pause → Restart · Skip (where Jump is)' }, detail: 'Restart the current run. Skip takes you to the top during a lift ride.' },
  { name: 'Music player', binding: { keys: 'P · [ ]', pad: 'R3 · D-pad ← →', touch: 'Pause → Music player' }, detail: 'Open the pocket player. Skip back or forward a song, with the player open or closed.' },
]

const menuHint: Record<InputMode, string> = {
  keys: 'Use the arrow keys or Tab to move between controls and Enter to select.',
  pad: 'Use the D-pad or left stick to move, A / × to select, and B / ○ to go back. In Runs & parks, LB and RB jump between sections.',
  touch: 'Tap a menu option. The floating stick starts wherever you press on the steering side and follows your thumb. Settings > Controls has a left-thumb layout and button sizes.',
}

/** `bindings`: the keys from Settings > Controls > Keys, so the Keyboard tab shows the player's own. */
export function createPauseGuide(menu: HTMLElement, bindings: () => KeyBindings = () => ({})) {
  const tabs = [...menu.querySelectorAll<HTMLButtonElement>('button[data-guide]')]
  const guide = menu.querySelector<HTMLElement>('#control-guide')!
  const groups = [['On the snow', movement], ['Terrain park', park], ['Shortcuts', shortcuts]] as const
  let shown: InputMode = 'keys'
  const select = (mode: InputMode) => {
    shown = mode
    const keys = bindings()
    for (const tab of tabs) tab.setAttribute('aria-pressed', String(tab.dataset.guide === mode))
    guide.innerHTML = `<figure class="pad-figure">${mode === 'pad' ? padDiagram() : mode === 'keys' ? keyboardDiagram(keys) : matchMedia('(max-width: 600px)').matches ? touchDiagramCompact() : touchDiagram()}</figure>` + groups.map(([title, rows]) => `
      <section class="guide-group" aria-label="${title}">
        <h4>${title}</h4>
        <dl>${rows.map(({ name, binding, detail }) => `
          <div class="control-row">
            <dt>${name}<kbd class="key-fixed">${mode === 'keys' ? swapKeyText(binding.keys, keys) : binding[mode]}</kbd></dt>
            <dd>${mode === 'touch' && name === 'Grabs' ? 'In the air, L grabs with the left hand (mute, up nose, down Japan) and R with the right (safety, up critical, down tail). Your thumb on the gap between them is both hands: truck driver. Slide straight off Jump onto a grab.' : typeof detail === 'string' ? detail : detail[mode]}</dd>
          </div>`).join('')}</dl>
      </section>`).join('') + `<p class="guide-hint">${menuHint[mode]}</p>`
  }
  for (const tab of tabs) tab.addEventListener('click', () => select(tab.dataset.guide as InputMode))
  select('keys')
  /** Redraw after the keys change. */
  const refresh = () => select(shown)
  return { select, refresh }
}
