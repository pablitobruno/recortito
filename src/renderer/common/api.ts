import type { Bridge } from '../../shared/ipc'

declare global { interface Window { bridge: Bridge } }

export const call: Bridge['call'] = (name, ...args) => window.bridge.call(name, ...args)
export const on: Bridge['on'] = (name, fn) => window.bridge.on(name, fn)
