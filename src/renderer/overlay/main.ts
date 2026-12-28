import { mount } from 'svelte'
import { applyLook, call, on } from '../common'
import App from './App.svelte'
import { lite } from './lite.svelte'
import './overlay.css'

await applyLook()
// Todo se suscribe antes del primer await: lo que main mande en el medio no se pierde.
on('settings', s => { lite.settings = s })
on('look', () => lite.lookChanged())
lite.attach(document.querySelector<HTMLCanvasElement>('#frozen')!, document.querySelector<HTMLCanvasElement>('#shade')!)
mount(App, { target: document.querySelector('#app')! })
on('overlay:begin', b => lite.start(b))
on('overlay:end', e => lite.end(e.session))
call('settings:get').then(s => { lite.settings ??= s }, e => console.error('No se pudo leer la configuración.', e))
