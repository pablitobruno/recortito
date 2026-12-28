import { mount } from 'svelte'
import { applyLook } from '../common'
import App from './App.svelte'

await applyLook()
mount(App, { target: document.querySelector('#app')! })
