declare const __APP_VERSION__: string
const device = document.querySelector('#device')!
function describeScreen() {
  device.textContent = `v${__APP_VERSION__} · ${innerWidth} × ${innerHeight} · ${navigator.maxTouchPoints ? 'Touch enabled' : 'Desktop'}`
}
describeScreen()
window.addEventListener('resize', describeScreen)

const pad = document.querySelector('#pad')!
function checkPad() {
  const current = navigator.getGamepads?.().find(Boolean)
  const axes = current?.axes.slice(0, 2).map(value => value.toFixed(2)).join(' / ')
  const triggers = current?.buttons.slice(6, 8).map(button => button.value.toFixed(2)).join(' / ')
  const pressed = current?.buttons.flatMap((button, i) => button.pressed ? [i] : []).join(', ')
  pad.textContent = current
    ? `Stick ${axes} · Triggers ${triggers} · Buttons ${pressed || 'none'}`
    : 'Waiting for a controller'
}
checkPad()
setInterval(checkPad, 100)

const save = document.querySelector<HTMLButtonElement>('#save')!
const message = document.querySelector('output')!
if (!import.meta.env.PROD || !navigator.serviceWorker) {
  save.disabled = true
  message.value = 'Offline play requires a production build on HTTPS or localhost.'
}
save.onclick = async () => {
  save.disabled = true
  message.value = 'Saving the mountain…'
  try {
    const registration = await navigator.serviceWorker.register('./offline.js')
    const worker = registration.installing ?? registration.waiting ?? registration.active
    if (!worker) throw new Error('No offline worker available')
    await new Promise<void>((resolve, reject) => {
      function check() {
        if (worker!.state === 'activated') resolve()
        else if (worker!.state === 'redundant') reject(new Error('Offline installation failed'))
      }
      worker.addEventListener('statechange', check)
      check()
    })
    message.value = 'Ready for offline play in this browser.'
  } catch (error) {
    message.value = 'Could not save. Check your connection and free space, then retry.'
    console.error('Saving Apex offline failed', error)
    throw error
  } finally {
    save.disabled = false
  }
}
