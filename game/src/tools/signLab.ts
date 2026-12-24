/** `signs.html`: every sign face side by side, at the sizes the world uses. */
import { RUN_COLOURS, SIGN_COLOURS, boardSymbol } from '../ui/signKit'
import { bannerFace, finishFace, noticeFace, parkFace, parkRowFace, patrolFace, summitBoardFace, timberFace, wayfindingFace } from '../render/scenery/signFaces'

const lab = document.getElementById('lab')!

function section(title: string, note: string, faces: [HTMLCanvasElement, string, number?][]) {
  const s = document.createElement('section')
  s.innerHTML = `<div><h2>${title}</h2><p>${note}</p></div>`
  const row = document.createElement('div')
  row.className = 'row'
  for (const [canvas, caption, shown = 320] of faces) {
    const f = document.createElement('figure')
    canvas.style.width = `${shown}px`
    const c = document.createElement('figcaption')
    c.textContent = caption
    f.append(canvas, c)
    row.append(f)
  }
  s.append(row)
  lab.append(s)
}

section('Wayfinding', 'Cream and ink: trail heads, the summit board, place names, and the floating labels that stand in for them from afar.', [
  [wayfindingFace('Grandfather’s Trail', boardSymbol('novice'), true), 'Trail head board, green'],
  [wayfindingFace('Juniper', boardSymbol('intermediate'), true), 'Trail head board, blue'],
  [wayfindingFace('The Great Wall', boardSymbol('advanced'), true), 'Trail head board, black'],
  [wayfindingFace('Gunbarrel', boardSymbol('expert'), true), 'Trail head board, double black'],
  [wayfindingFace('Apex Mountain Inn', null, true), 'Village place board'],
  [wayfindingFace('Hidden Gold', boardSymbol('advanced')), 'Floating label (from afar)'],
  [wayfindingFace('Beaconsfield · 2180 m', null), 'Peak label'],
  [summitBoardFace('Top of Quickdraw', [
    { name: 'Juniper', difficulty: 'intermediate', turn: Math.PI },
    { name: 'Grouse Gulch', difficulty: 'advanced', turn: -Math.PI / 2 },
    { name: 'Ridge Run', difficulty: 'intermediate', turn: -0.6 },
    { name: 'Golden Eagle', difficulty: 'advanced', turn: 0 },
    { name: 'Grandmother’s Trail', difficulty: 'intermediate', turn: 0.8 },
    { name: 'Grandfather’s Trail', difficulty: 'novice', turn: Math.PI },
  ], 1024, 170, 122), 'Summit board', 260],
])

section('Lift', 'Navy enamel, the colour of the Quickdraw Quad panel on the top terminal.', [
  [noticeFace(['LIFT LANE', 'Quickdraw · 100 m'], SIGN_COLOURS.lift, SIGN_COLOURS.liftInk, 512, 288), 'Lift lane board', 240],
])

section('Caution and patrol', 'Amber and black for the boundary and the radar trap; white and red for ski patrol.', [
  [noticeFace(['AREA BOUNDARY', 'CLOSED BEYOND', 'Not patrolled · Avalanche risk'], SIGN_COLOURS.caution, SIGN_COLOURS.cautionInk, 384, 256), 'Area boundary', 220],
  [noticeFace(['RADAR'], SIGN_COLOURS.caution, SIGN_COLOURS.cautionInk, 512, 160), 'Radar trap', 200],
  [patrolFace(), 'Ski patrol, on the Billy Goat Hut', 200],
])

section('Racing and starts', 'Race red with the chequered strip for every finish; dark boards for start, splits and timing; one banner style over each hill start.', [
  [finishFace('FINISH'), 'Course and park finish', 360],
  [finishFace('APEX DOWNHILL', 1024, 224), 'Event finish arch', 360],
  [noticeFace(['APEX DOWNHILL · START'], SIGN_COLOURS.raceDark, SIGN_COLOURS.raceGold, 1024, 224), 'Event start arch', 360],
  [noticeFace(['SPLIT 1'], SIGN_COLOURS.raceDark, SIGN_COLOURS.raceInk, 512, 160), 'Split board', 200],
  [bannerFace('TIMED RUN · START', SIGN_COLOURS.timed, 1024, 97), 'Hill start, timed run', 360],
  [bannerFace('PARK ATTACK · START', SIGN_COLOURS.attack, 1024, 97), 'Hill start, park', 360],
])

section('Terrain parks', 'Park teal with yellow for jumps and pale teal for slides.', [
  [parkFace('Claim Jumper', 'Rollers · Jumps · Rails · Boxes'), 'Park entry'],
  [parkFace('Aerial Site', 'Rollers · Jumps'), 'Park entry'],
  [parkRowFace([
    { lane: 1, name: 'Flat box', detail: 'Pop on · balance · pop off', slide: true },
    { lane: 0, name: 'Medium tabletop', detail: '24–35 km/h at the lip', slide: false },
    { lane: 2, name: 'Big roller', detail: 'Absorb the crest', slide: false },
  ]), 'Row board, three lanes', 480],
  [parkRowFace([
    { lane: 0, name: 'Mega table', detail: '72–81 km/h at the lip', slide: false },
    { lane: 2, name: 'Long rail', detail: 'Pop on · balance · pop off', slide: true },
  ]), 'Row board, two lanes', 480],
])

section('Routed timber', 'Pale letters routed into dark timber: building names and the Tooth and Tusk signpost.', [
  [timberFace(['Billy Goat Hut']), 'Hut name board'],
  [timberFace(['Tooth', 'Tusk'], 512, 128), 'Signpost boards', 200],
  [(() => {
    const c = timberFace(['The Edge Bistro', 'Apex Mountain Inn', 'Gunbarrel Saloon'], 768, 96, false)
    const g = document.createElement('canvas')
    g.width = c.width
    g.height = c.height
    const x = g.getContext('2d')!
    x.fillStyle = '#5d4330'
    x.fillRect(0, 0, g.width, g.height)
    x.drawImage(c, 0, 0)
    return g
  })(), 'Patio pergola names (letters over the modelled timber)', 300],
])

const swatches = document.createElement('section')
swatches.innerHTML = `<div><h2>Colours</h2><p>Trail difficulty is the same on the boards, the trail map, the minimap and the menus.</p></div>`
const sw = document.createElement('div')
sw.className = 'swatches'
for (const [name, colour] of [...Object.entries(RUN_COLOURS).filter(([k]) => k !== 'easy' && k !== 'expert'), ...Object.entries(SIGN_COLOURS)]) {
  sw.insertAdjacentHTML('beforeend', `<div class="swatch"><i style="background:${colour}"></i>${name}<br>${colour}</div>`)
}
swatches.append(sw)
lab.append(swatches)
