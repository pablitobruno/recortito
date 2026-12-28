import { contextBridge, ipcRenderer } from 'electron'
import type { Bridge } from '../shared/ipc'

// Las listas son explícitas: un renderer no puede usar canales que no estén acá.
const calls = new Set([
  'app:info', 'app:news', 'app:look', 'app:symbols', 'app:menu', 'app:open-external', 'app:show-file', 'app:pick-folder', 'app:open-full', 'app:quit', 'app:leaving', 'app:at-risk', 'clipboard:text', 'clipboard:stamp',
  'settings:get', 'settings:set', 'hotkeys:status', 'hotkeys:suspend', 'hotkeys:set', 'hotkeys:test',
  'capture:start', 'overlay:grab-window', 'overlay:painted', 'overlay:cancel', 'overlay:alive', 'overlay:focus', 'overlay:all-monitors', 'overlay:finish', 'overlay:restart',
  'recognize:pixels', 'capture:get', 'capture:hold', 'capture:close', 'capture:update', 'capture:open-file', 'capture:from-clipboard', 'capture:recognize', 'capture:run',
  'history:list', 'history:tags', 'history:tag', 'history:remove', 'history:clear', 'history:text',
  'share:hosts', 'share:set-key', 'share:has-key', 'share:import', 'share:add', 'share:waiting', 'share:answer', 'updates:state', 'updates:check', 'updates:install',
  'pin:get', 'pin:close', 'pin:zoom', 'pin:opacity', 'pin:copy', 'pin:drag', 'pin:menu', 'toast:get', 'toast:close', 'toast:fit', 'toast:act', 'toast:hold'
])
const events = [
  'look', 'settings', 'overlay:begin', 'overlay:end', 'full:go', 'full:active', 'full:command', 'full:fullscreen', 'full:leave', 'full:keep', 'share:waiting', 'history:changed', 'updates:state', 'hotkeys:status', 'toast:data', 'pin:state'
]

type Listener = (data: unknown) => void
const listeners = new Map<string, Set<Listener>>(events.map(name => [name, new Set()]))
/** Lo último que llegó antes de que la página escuchara. Todos los avisos llevan el estado entero, así que alcanza con uno. */
const early = new Map<string, unknown>()
const heard = new Set<string>()
for (const [name, set] of listeners) ipcRenderer.on(name, (_, data: unknown) => {
  if (heard.has(name)) for (const fn of set) fn(data)
  else early.set(name, data)
})

/** Electron antepone el nombre del canal y el tipo de error; el usuario solo tiene que ver el mensaje. */
const clean = (e: unknown): Error =>
  new Error((e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']*': (?:\w*Error: )?/, ''))

const bridge = {
  call(name: string, ...args: unknown[]) {
    if (!calls.has(name)) return Promise.reject(new Error(`Canal no permitido: ${name}`))
    return ipcRenderer.invoke(name, ...args).catch((e: unknown) => { throw clean(e) })
  },
  on(name: string, fn: Listener) {
    const set = listeners.get(name)
    if (!set) throw new Error(`Evento no permitido: ${name}`)
    set.add(fn)
    if (!heard.has(name)) {
      heard.add(name)
      // Después de devolver el control: quien escucha todavía no guardó la función para dejar de hacerlo
      if (early.has(name)) { const data = early.get(name); early.delete(name); queueMicrotask(() => { if (set.has(fn)) fn(data) }) }
    }
    return () => { set.delete(fn) }
  }
}
contextBridge.exposeInMainWorld('bridge', bridge as unknown as Bridge)
