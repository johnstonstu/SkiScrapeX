// Rider review sheet captures: close views of each part from the rider lab (rider.html).
// Usage: (in game/) npx vite --port 5199, then node ../tools/rider-review/capture.mjs [name filter]. Needs playwright; OUT sets the folder.
import { createRequire } from 'module'
const { chromium } = createRequire(import.meta.url)('playwright')
const OUT = process.env.OUT ?? 'shots'
const BASE = 'http://localhost:5199/rider.html?default&pose=cruising&h=0'
const ski = '&model=allMountain', board = '&model=snowboard'
// name, query, anchor, camera offset from the anchor [x (rider's left), y up, z (forward)], fov, hide
const S = []
const add = (name, q, anchor, off, fov = 24, hide = '', tgt = [0, 0, 0]) => S.push({ name, q, anchor, off, fov, hide, tgt })
// Head
for (const hw of ['helmet', 'beanie', 'cap']) {
  add(`head-${hw}-front`, `&headwear=${hw}`, 'head', [0, 0.02, 1.5], 22)
  add(`head-${hw}-34`, `&headwear=${hw}`, 'head', [0.95, 0.1, 1.15], 22)
  add(`head-${hw}-side`, `&headwear=${hw}`, 'head', [1.5, 0.02, 0], 22)
  add(`head-${hw}-back`, `&headwear=${hw}`, 'head', [-0.5, 0.15, -1.4], 22)
}
add('goggles-close', '', 'face', [0.3, 0.0, 0.75], 22)
add('face-low', '', 'face', [0.25, -0.25, 0.7], 22)
// Hands
for (const g of ['mitt', 'glove', 'pipe']) {
  add(`hand-${g}-outside`, `&gloves=${g}`, 'handL', [0.8, 0.15, 0.3], 22, '', [0, -0.04, 0.03])
  add(`hand-${g}-front`, `&gloves=${g}`, 'handL', [0.15, 0.12, 0.85], 22, '', [0, -0.04, 0.03])
  add(`hand-${g}-inside`, `&gloves=${g}`, 'handL', [-0.45, 0.25, 0.6], 22, '', [0, -0.04, 0.03])
  add(`hand-${g}-board`, `&gloves=${g}${board}`, 'handL', [0.6, 0.15, 0.6], 22, '', [0, -0.05, 0.02])
}
// Poles
add('pole-full', '', 'poleL', [3.1, 0.3, 0.9], 24)
add('pole-grip', '', 'handL', [0.6, 0.1, -0.5], 22)
add('pole-basket', '', 'basketL', [0.5, 0.15, 0.3], 22)
// Skis
for (const m of ['allMountain', 'park', 'powder', 'straight']) {
  add(`skis-${m}-top`, `&model=${m}`, 'gear', [0.001, 3.9, 0.0], 26, 'rider')
  add(`skis-${m}-side`, `&model=${m}`, 'gear', [3.9, 0.3, 0], 26, 'rider')
}
add('skis-tip', '', 'tipL', [0.5, 0.3, 0.55], 24)
add('skis-tail', '', 'tailL', [0.5, 0.3, -0.55], 24)
add('skis-binding', '', 'bootL', [0.85, 0.4, 0.5], 24, '', [0, 0.05, 0])
add('skis-34', '', 'gear', [1.6, 1.3, 2.4], 26, 'rider')
for (const g of ['solid', 'stripes', 'chevron', 'camo', 'fade', 'checker', 'topo', 'nugget']) add(`skis-graphic-${g}`, `&skiGraphic=${g}`, 'gear', [0.001, 3.9, 0], 26, 'rider')
// Board
add('board-top', board, 'gear', [0.001, 4.2, 0], 26, 'rider')
add('board-side', board, 'gear', [3.8, 0.3, 0], 26, 'rider')
add('board-34', board, 'gear', [1.5, 1.0, 1.9], 26, 'rider')
add('board-binding', board, 'bootB', [0.9, 0.45, 0.3], 24, '', [0, 0.08, 0])
add('board-binding-back', board, 'bootB', [-0.9, 0.45, -0.2], 24, '', [0, 0.08, 0])
// Boots
add('boot-ski-side', '', 'bootL', [1.0, 0.25, 0.0], 24, '', [0, 0.14, 0])
add('boot-ski-front', '', 'bootL', [0.25, 0.3, 1.0], 24, '', [0, 0.14, 0])
add('boot-ski-back', '', 'bootL', [0.3, 0.3, -1.0], 24, '', [0, 0.14, 0])
add('boot-board-side', board, 'bootB', [0.1, 0.25, 1.1], 24, '', [0, 0.14, 0])
// Whole rider for scale
add('full-ski-34', '', 'chest', [1.7, 0.2, 3.4], 30, '', [0, -0.35, 0])
add('full-ski-back', '', 'chest', [-1.2, 0.4, -3.6], 30, '', [0, -0.35, 0])
add('full-board-34', board, 'chest', [1.7, 0.2, 3.4], 30, '', [0, -0.35, 0])
add('full-ingame-distance', '', 'chest', [0, 2.2, -6.5], 58, '', [0, -0.3, 0])

const filter = process.argv[2]
const shots = filter ? S.filter((s) => new RegExp(filter).test(s.name)) : S
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const size = Number(process.env.SIZE ?? 640)
const ctx = await b.newContext({ viewport: { width: size, height: size }, deviceScaleFactor: 2 })
let lastQ = null, p = null
for (const s of shots.sort((a, c) => a.q.localeCompare(c.q))) {
  if (s.q !== lastQ) {
    if (p) await p.close()
    p = await ctx.newPage()
    p.on('pageerror', (e) => console.log('ERR', e.message))
    await p.goto(BASE + s.q)
    await p.addStyleTag({ content: '#note,#labels{display:none}' })
    await p.waitForFunction(() => window.__lab && window.__lab.riders[0].view.skinned, null, { timeout: 60000 })
    await p.waitForTimeout(2500)
    lastQ = s.q
  }
  await p.evaluate(({ anchor, off, fov, hide, tgt }) => {
    const { THREE, camera, controls, riders, renderer, scene } = window.__lab
    const root = riders[0].view.object
    root.updateMatrixWorld(true)
    const byName = (n) => { let r = null; root.traverse((o) => { if (!r && o.name === n) r = o }); return r }
    const wp = (o) => o.getWorldPosition(new THREE.Vector3())
    const boxC = (o) => new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3())
    // restore visibility
    root.traverse((o) => { if (o.userData.__hid) { o.visible = true; o.userData.__hid = false } })
    const hideIf = (pred) => root.traverse((o) => { if (o.visible && pred(o)) { o.visible = false; o.userData.__hid = true } })
    const pole = (side) => byName('hand_' + side).children.find((c) => c.isGroup && !c.name)
    if (hide === 'rider') { hideIf((o) => o.isSkinnedMesh); for (const s of ['L', 'R']) hideIf((o) => o === pole(s)) ; hideIf((o) => o.isMesh && !o.isSkinnedMesh && (() => { let a = o, bone = false; while (a) { if (a.isBone) bone = true; a = a.parent } return bone })()) }
    if (hide === 'body') hideIf((o) => o.isSkinnedMesh && /^(jacket|pants)/.test(o.name))
    const boardOn = byName('snowboard').visible
    const skiGroups = root.children.filter((c) => c.isGroup && !c.name && c.children.some((k) => k.name === 'ski-boot'))
    let a
    if (anchor === 'head') a = wp(byName('head')).add(new THREE.Vector3(0, 0.15, 0.02))
    else if (anchor === 'face') a = wp(byName('head')).add(new THREE.Vector3(0, 0.13, 0.08))
    else if (anchor === 'handL') a = wp(byName('hand_L'))
    else if (anchor === 'chest') a = wp(byName('chest'))
    else if (anchor === 'poleL') { const bx = new THREE.Box3().setFromObject(pole('L')); a = wp(byName('hand_L')); a.y = (a.y + bx.min.y) / 2; a.z = bx.getCenter(new THREE.Vector3()).z; a.x = bx.getCenter(new THREE.Vector3()).x }
    else if (anchor === 'basketL') { const bx = new THREE.Box3().setFromObject(pole('L')); a = bx.getCenter(new THREE.Vector3()); a.y = bx.min.y + 0.08; const g = pole('L').children.reduce((m, c) => (wp(c).y < wp(m).y ? c : m)); a = wp(g) }
    else if (anchor === 'gear') a = boardOn ? boxC(byName('snowboard')) : new THREE.Box3().setFromObject(skiGroups[0]).union(new THREE.Box3().setFromObject(skiGroups[1])).getCenter(new THREE.Vector3())
    else if (anchor === 'bootL') a = wp(skiGroups[0])
    else if (anchor === 'tipL' || anchor === 'tailL') { const bx = new THREE.Box3().setFromObject(skiGroups[0]); a = bx.getCenter(new THREE.Vector3()); a.z = anchor === 'tipL' ? bx.max.z - 0.15 : bx.min.z + 0.12; a.y = bx.min.y + 0.03 }
    else if (anchor === 'bootB') { const bs = []; root.traverse((o) => { if (o.name === 'snowboard-boot') bs.push(o) }); a = wp(bs[0]) }
    a.add(new THREE.Vector3(...tgt))
    camera.fov = fov
    camera.near = 0.02
    camera.position.set(a.x + off[0], a.y + off[1], a.z + off[2])
    controls.target.copy(a)
    camera.updateProjectionMatrix()
    controls.update()
    renderer.render(scene, camera)
  }, s)
  await p.waitForTimeout(250)
  await p.screenshot({ path: `${OUT}/${s.name}.jpg`, quality: 88 })
  console.log(s.name)
}
await b.close()
