import { mount } from 'svelte'
import { applyLook, trayPlace } from '../common'
import App from './App.svelte'
import { watchClipboard } from '../editor/stage'
import { clipboardStamp } from './lib/actions.svelte'
import { app, listen } from './lib/app.svelte'
import { messageOf } from './lib/errors'

// Se escucha antes que nada: main avisa qué abrir apenas la página pide su aspecto.
listen()
watchClipboard(clipboardStamp)
await applyLook()
const target = document.getElementById('app')!
try {
  await app.load()
  mount(App, { target })
} catch (e) {
  console.error(e)
  const p = document.createElement('p')
  p.className = 'selectable'
  p.style.padding = '64px 24px'
  p.textContent = `No se pudo abrir la ventana: ${messageOf(e)} Cerrala y volvé a abrirla desde ${trayPlace()}.`
  target.append(p)
}
