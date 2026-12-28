import './puente'
import { mount } from 'svelte'
import { applyLook } from '../../../src/renderer/common'
import App from './Controles.svelte'

await applyLook()
mount(App, { target: document.getElementById('app')! })
document.documentElement.dataset.ready = 'true'
