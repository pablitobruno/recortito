import { mount } from 'svelte'
import { applyLook, call, on } from '../common'
import App from './App.svelte'
import { state } from './state.svelte'

await applyLook()
on('toast:data', d => { state.data = d })
mount(App, { target: document.querySelector('#app')! })
call('toast:get').then(d => { state.data ??= d }, e => console.error('No se pudo leer el aviso.', e))
