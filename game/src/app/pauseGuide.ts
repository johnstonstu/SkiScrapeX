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
  { name: 'Boxes and rails', binding: { keys: 'Space · A / D · W / S', pad: 'A / × · Left stick', touch: 'Jump · stick' }, detail: 'Start on a wide box. Pop onto the surface, steer against the lean, and use up or down for a nose or tail press. Crouch and release to pop off.' },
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

/** Two-stick skis (experimental): shown on the Controller tab while Settings > Controls > Two-stick skis is on. */
const pad = (text: string): Binding => ({ keys: text, pad: text, touch: text })
const twoStickRows: ControlRow[] = [
  { name: 'Turn', binding: pad('Both sticks ← / →'), detail: 'Each stick tips its own ski on edge. Both together turn as the one stick does: further over is more edge and more grip.' },
  { name: 'Tips and tails', binding: pad('Both sticks ↑ / ↓'), detail: 'Weight on the tips (↑) as you tip into a turn bites sooner and holds more. Weight on the tails (↓) as you let the edge go pushes you out of the turn a little faster. Tips at the end of a turn let the tails slide out. Going straight below about 40 km/h, ↑ presses the tips and ↓ presses the tails.' },
  { name: 'Twist', binding: pad('One stick ↑, the other ↓'), detail: 'Turns the skis under you, like tank tracks. Into the turn (outside ski forward, inside foot back) it tightens the turn and grips. Against the turn it slips. With the skis flat it pivots them on the snow.' },
  { name: 'Stem and wedge', binding: pad('Point the sticks in'), detail: 'Both sticks pointed in is a wedge (snowplough), for slowing on gentle slopes. In a turn, the outside stick further over than the inside skids the skis and scrubs speed. The inside stick further over than the outside drops you onto the inside ski and the outside one slips.' },
  { name: 'Butter', binding: pad('Press, then ← / →'), detail: 'Hold both sticks up (or down) to press, then push them sideways below about 36 km/h: the skis swivel round the pressed tips (or tails), through switch if you keep going.' },
  { name: 'Pop', binding: pad('↓ then flick ↑ · ↑ then flick ↓'), detail: 'Load both sticks down (tails) or up (tips), then flick them through quickly: an ollie or a nollie. Easing back just stands you up. A / × still crouches and pops.' },
  { name: 'Throw a spin', binding: pad('Flick on a diagonal'), detail: 'Swing the sticks sideways as you flick (down-left to up-right, say) to throw a spin that way: a half turn off the flat, a fast start off a jump. Flicking out of a butter carries its swivel round the same way.' },
  { name: 'In the air', binding: pad('Sticks together · apart'), detail: 'Together they spin and flip as before, and a spin keeps going when you centre them. Apart they pose the legs: tips crossed is an Iron Cross, tips out a Spread Eagle, one up and one down a Daffy. Bring them together before you land. The triggers grab as before.' },
  { name: 'Tuck', binding: pad('X / □'), detail: 'Hold to tuck. When slow it skates or pushes with the poles.' },
  { name: 'Brake', binding: pad('RB / R1'), detail: 'Hockey stop, as before.' },
]

/** The steer + body style: the left stick steers, the right stick is your weight. */
const bodyRows: ControlRow[] = [
  { name: 'Turn', binding: pad('Left stick ← / →'), detail: 'Steers exactly as it always has.' },
  { name: 'Lean', binding: pad('Right stick ← / →'), detail: 'Your weight across the skis. Lean into the turn (the same way as the left stick) and it tightens and grips. Lean out of it and the skis skid and scrub speed.' },
  { name: 'Tips and tails', binding: pad('Right stick ↑ / ↓'), detail: 'Weight on the tips (↑) as you tip into a turn bites sooner and holds more. Weight on the tails (↓) as you let the edge go pushes you out of the turn a little faster. Going straight below about 40 km/h, ↑ presses the tips and ↓ presses the tails.' },
  { name: 'Butter', binding: pad('Right stick ↑ or ↓, then left stick ← / →'), detail: 'Hold a press, then steer below about 36 km/h: the skis swivel round the pressed tips (or tails), through switch if you keep going. Let go and they finish into line.' },
  { name: 'Pop', binding: pad('Right stick ↓ then flick ↑'), detail: 'Pull the right stick down to crouch, then flick it up: an ollie. Up then flick down is a nollie. Easing back just stands you up. A / × still crouches and pops.' },
  { name: 'Pick the spin', binding: pad('Left stick while crouched'), detail: 'Hold the left stick over while you crouch, then flick: a hop 180 that way off the flat, a wound-up spin off a jump. A quick flick with no crouch held pops straight. Flicking out of a butter carries its swivel round.' },
  { name: 'In the air', binding: pad('Left stick · right stick'), detail: 'The left stick spins and flips as before, and a spin keeps going when you centre it. The right stick poses the legs: ← Iron Cross, → Spread Eagle, ↓ Daffy. Let it go before you land. The triggers grab as before.' },
  { name: 'Tuck', binding: pad('Left stick ↑ or X / □'), detail: 'Hold to tuck. When slow it skates or pushes with the poles.' },
  { name: 'Brake', binding: pad('RB / R1'), detail: 'Hockey stop, as before.' },
]

const menuHint: Record<InputMode, string> = {
  keys: 'Use the arrow keys or Tab to move between controls and Enter to select.',
  pad: 'Use the D-pad or left stick to move, A / × to select, and B / ○ to go back. In Runs & parks, LB and RB jump between sections.',
  touch: 'Tap a menu option. The floating stick starts wherever you press on the steering side and follows your thumb. Settings > Controls has a left-thumb layout and button sizes.',
}

/**
 * `bindings`: the keys from Settings > Controls > Keys, so the Keyboard tab shows the player's own.
 * `twoStick`: whether two-stick skis are on, to add their page to the Controller tab.
 */
export function createPauseGuide(menu: HTMLElement, bindings: () => KeyBindings = () => ({}), twoStick: () => 'skis' | 'body' | null = () => null) {
  const tabs = [...menu.querySelectorAll<HTMLButtonElement>('button[data-guide]')]
  const guide = menu.querySelector<HTMLElement>('#control-guide')!
  const groups: readonly (readonly [string, ControlRow[]])[] = [['On the snow', movement], ['Terrain park', park], ['Shortcuts', shortcuts]]
  let shown: InputMode = 'keys'
  const select = (mode: InputMode) => {
    shown = mode
    const keys = bindings()
    for (const tab of tabs) tab.setAttribute('aria-pressed', String(tab.dataset.guide === mode))
    const style = mode === 'pad' ? twoStick() : null
    const shownGroups = style ? [[`Two-stick skis (experimental, on): ${style === 'body' ? 'steer + body' : 'one stick per ski'}`, style === 'body' ? bodyRows : twoStickRows] as const, ...groups] : groups
    guide.innerHTML = `<figure class="pad-figure">${mode === 'pad' ? padDiagram() : mode === 'keys' ? keyboardDiagram(keys) : matchMedia('(max-width: 600px)').matches ? touchDiagramCompact() : touchDiagram()}</figure>` + shownGroups.map(([title, rows]) => `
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
