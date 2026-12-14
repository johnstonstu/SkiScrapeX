import { padDiagram } from '../ui/padDiagram'
import { effectiveAirScheme, usesTrickStick, type AirScheme } from './airScheme'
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
  { name: 'Spins and flips', binding: { keys: 'A / D · W / S', pad: 'Left stick ← / → · ↑ / ↓', touch: 'Stick ← / → · ↑ / ↓' }, detail: 'While crouched, hold left or right to wind up a spin. For a flip, crouch first, then press up or down and hold through takeoff. Wind up both to cork.' },
  { name: 'Air posture', binding: { keys: 'W / S', pad: 'Left stick ↑ / ↓', touch: 'Stick ↑ / ↓' }, detail: 'Up tucks for a slightly faster rotation. Down extends for a slightly slower rotation. Center gives your normal rate. A grab takes priority when it uses the same control.' },
  { name: 'Grabs', binding: { keys: 'J left hand · K right hand', pad: 'LT / L2 left hand · RT / R2 right hand', touch: 'L / R in the air + stick' }, detail: 'Left hand: mute, up nose, down Japan. Right hand: safety, up critical, down tail (on a board the first two are a stalefish and an indy). Both hands: truck driver. Release before landing.' },
  { name: 'Boxes and rails', binding: { keys: 'Space · A / D · W / S', pad: 'A / × · Left stick', touch: 'Jump · stick' }, detail: 'Start on a wide box. Steer against the lean, and use up or down for a nose or tail press. Hold left or right as you pop to spin on, switch up, or spin off. Center the direction at a rail pop to turn forward.' },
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
  { name: 'Music player', binding: { keys: 'P · [ ]', pad: 'Pause → Music player · D-pad ← →', touch: 'Pause → Music player' }, detail: 'Open the pocket player. Skip back or forward a song, with the player open or closed.' },
]

const pad = (text: string): Binding => ({ keys: text, pad: text, touch: text })

/** Steer + body (experimental): shown on the Controller tab while Settings > Controls > Steer + body controls is on. */
const airRow: ControlRow = { name: 'In the air', binding: pad('Left stick · right stick'), detail: 'The left stick spins, and a spin keeps going when you let the stick go. The right stick is still your body: pull it back for a backflip, push it forward for a front flip, and let go to finish upright. Both at once is a cork. After the flick the right stick is up, so a backflip is one pull straight through; for a front flip let it back to the middle first. Right stick ← Iron Cross, → Spread Eagle. The triggers grab as before, and the left stick up or down picks which grab.' }
const boardAirRow: ControlRow = { name: 'In the air', binding: pad('Left stick · right stick'), detail: 'The left stick spins, and a spin keeps going when you let the stick go. The right stick is still your body: pull it back for a backflip, push it forward for a front flip, and let go to finish upright. Both at once is a cork. After the flick the right stick is up, so a backflip is one pull straight through; for a front flip let it back to the middle first. The triggers grab as before, and the left stick up or down picks which grab.' }
const manualRow: ControlRow = { name: 'Manual', binding: pad('Right stick ↑ / ↓, partway'), detail: 'Hold the right stick partway back for a tail manual, partway forward for a nose manual, at any speed. A small curve under the rider shows your balance: ease the stick to keep the dot in the green middle. Too far over and you slash out and scrub speed, too light and you drop flat. Right back is still the crouch for an ollie.' }
const butterRow: ControlRow = { name: 'Butter', binding: pad('In a manual, left stick right over'), detail: 'A little left stick steers the manual. Push it right over and you swivel round on the pressed end, at any speed: a half turn or more scores as a butter. Flick the right stick to pop out of it and the spin carries into the air. A manual ridden off a roll carries on if you are still holding it when you land.' }
const bodyRows: ControlRow[] = [
  { name: 'Turn', binding: pad('Left stick ← / →'), detail: 'Steers exactly as it always has.' },
  { name: 'Lean', binding: pad('Right stick ← / →'), detail: 'Your weight across the skis. Lean into the turn (the same way as the left stick) and it tightens and grips. Lean out of it and you skid and scrub speed.' },
  { name: 'Tips and tails', binding: pad('Right stick ↑ / ↓'), detail: 'Weight on the tips (↑) as you tip into a turn bites sooner and holds more. Weight on the tails (↓) as you let the edge go pushes you out of the turn a little faster. Going straight below about 40 km/h, ↑ presses the tips and ↓ presses the tails.' },
  { name: 'Butter', binding: pad('Right stick ↑ or ↓, then left stick ← / →'), detail: 'Hold a press, then steer below about 36 km/h: you swivel round the pressed nose (or tail), through switch if you keep going. Let go and it finishes into line.' },
  { name: 'Pop', binding: pad('Right stick ↓ then flick ↑'), detail: 'Pull the right stick down to crouch, then flick it up: an ollie. Up then flick down is a nollie. Easing back just stands you up. A / × still crouches and pops.' },
  { name: 'Pick the spin', binding: pad('Left stick while crouched'), detail: 'Hold the left stick over while you crouch, then flick: a hop 180 that way off the flat, a wound-up spin off a jump. A quick flick with no crouch held pops straight. Flicking out of a butter carries its swivel round.' },
  airRow,
  { name: 'On a rail', binding: pad('Right stick'), detail: 'Partway up or down presses the nose or the tail, sideways balances against the lean (the left stick does too). Right back is the crouch: flick to pop off or switch up.' },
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
 * `twoStick`: 'skis' or 'board' while steer + body controls are on, to add their page to the Controller tab.
 */
export function createPauseGuide(menu: HTMLElement, bindings: () => KeyBindings = () => ({}), twoStick: () => 'skis' | 'board' | null = () => null, scheme: () => AirScheme = () => 'classic') {
  const tabs = [...menu.querySelectorAll<HTMLButtonElement>('button[data-guide]')]
  const guide = menu.querySelector<HTMLElement>('#control-guide')!
  const groups: readonly (readonly [string, ControlRow[]])[] = [['On the snow', movement], ['Terrain park', park], ['Shortcuts', shortcuts]]
  let shown: InputMode = 'keys'
  const select = (mode: InputMode) => {
    shown = mode
    const keys = bindings()
    for (const tab of tabs) tab.setAttribute('aria-pressed', String(tab.dataset.guide === mode))
    const gear = mode === 'pad' ? twoStick() : null
    const shownGroups = gear ? [['Steer + body (experimental, on)', gear === 'board' ? bodyRows.filter((row) => row !== airRow).concat(boardAirRow, manualRow, butterRow) : bodyRows.concat(manualRow, butterRow)] as const, ...groups] : groups
    const layout = gear ? 'classic' : effectiveAirScheme(scheme(), mode === 'pad')
    const adapt = (row: ControlRow): ControlRow => {
      if (layout === 'classic') return row
      if (layout === 'left' && row.name === 'Spins and flips') return { ...row, detail: 'Hold A / ×, push on the ramp, then release A / × near the lip. Sideways spins, up or down flips, and a diagonal corks. Hold the direction to keep rotating while airtime allows. Center to finish. You can still start within 200 ms of takeoff.' }
      if (layout === 'left' && row.name === 'Air posture') return { ...row, binding: pad('Left stick'), detail: 'After you release the throw, left and right tweak the pose. Up tucks for a slightly faster rotation, down extends for a slightly slower rotation, and center gives your normal rate. Up and down pick the grab while you hold a trigger.' }
      const trick = usesTrickStick(layout)
      if (row.name === 'Spins and flips') return { ...row, binding: trick ? pad('Right stick') : row.binding, detail: `${trick ? 'Aim the right stick' : 'Crouch and hold a direction'} at the lip. Left or right spins, up or down flips, and a diagonal corks. How far you push sets the rotation speed for the jump.` }
      if (row.name === 'Grabs' && mode === 'pad') return { ...row, detail: `Pick with the ${trick || layout === 'left' ? 'left' : 'right'} stick. ${row.detail}` }
      if (row.name === 'Boxes and rails' && trick) return { ...row, binding: pad('Left balance · Right trick'), detail: 'Use the left stick to balance. Hold the right stick sideways at the pop to spin on, switch up, or spin off.' }
      if (layout !== 'bumper') return row
      if (row.name === 'Camera and map') return { ...row, binding: pad('Y / △ · D-pad ↓') }
      if (row.name === 'Crouch and pop' || row.name === 'Rollers and jumps') return { ...row, binding: pad('LB / L1 or A / ×') }
      return row
    }
    guide.innerHTML = `<figure class="pad-figure">${mode === 'pad' ? padDiagram(layout, Boolean(gear)) : mode === 'keys' ? keyboardDiagram(keys) : matchMedia('(max-width: 600px)').matches ? touchDiagramCompact() : touchDiagram()}</figure>` + shownGroups.map(([title, rows]) => `
      <section class="guide-group" aria-label="${title}">
        <h4>${title}</h4>
        <dl>${rows.filter((row) => !gear || title !== 'Terrain park' || !['Spins and flips', 'Air posture', 'Boxes and rails'].includes(row.name)).map(adapt).map(({ name, binding, detail }) => `
          <div class="control-row">
            <dt>${name}<kbd class="key-fixed">${mode === 'keys' ? swapKeyText(binding.keys, keys) : binding[mode]}</kbd></dt>
            <dd>${mode === 'touch' && name === 'Grabs' ? 'In the air, L grabs with the left hand (mute, up nose, down Japan) and R with the right (safety, up critical, down tail; on a board a stalefish and an indy). Your thumb on the gap between them is both hands: truck driver. Slide straight off Jump onto a grab.' : typeof detail === 'string' ? detail : detail[mode]}</dd>
          </div>`).join('')}</dl>
      </section>`).join('') + `<p class="guide-hint">${menuHint[mode]}</p>`
  }
  for (const tab of tabs) tab.addEventListener('click', () => select(tab.dataset.guide as InputMode))
  select('keys')
  /** Redraw after the keys change. */
  const refresh = () => select(shown)
  return { select, refresh }
}
