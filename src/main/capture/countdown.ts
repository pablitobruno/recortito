import { globalShortcut, type Display } from 'electron'
import type { WindowKit } from '../app/windows'

const W = 232, H = 56
/** Espera hasta que Windows deje de dibujar la ventana ya oculta. */
const SETTLE = 60

export const countdownPage = (dark: boolean): string => `<!doctype html><html lang="es"><meta charset="utf-8"><title>Cuenta regresiva</title><style>
:root{color-scheme:${dark ? 'dark' : 'light'}}
body{margin:0;height:100vh;box-sizing:border-box;display:flex;align-items:center;gap:12px;padding:0 8px 0 18px;overflow:hidden;user-select:none;cursor:default;
background:${dark ? '#2c2c2c' : '#f9f9f9'};color:${dark ? '#fff' : 'rgb(0 0 0/.894)'};font:14px/20px "Segoe UI Variable Text","Segoe UI",system-ui,sans-serif}
#n{font:600 28px/36px "Segoe UI Variable Display","Segoe UI",system-ui,sans-serif;min-width:34px;font-variant-numeric:tabular-nums}
a{margin-left:auto;padding:5px 11px;border-radius:4px;color:inherit;text-decoration:none;border:1px solid ${dark ? 'rgb(255 255 255/.094)' : 'rgb(0 0 0/.161)'}}
a:hover{background:${dark ? 'rgb(255 255 255/.082)' : 'rgb(0 0 0/.035)'}}
</style><div id="n" role="timer" aria-live="off"></div><a href="/cancelar" draggable="false">Cancelar</a>`

export interface Countdown { run(seconds: number, on: Display): Promise<boolean>; cancel(): void }

/** Cuenta regresiva que nunca sale en la foto. run() devuelve false si se canceló con Esc o con el botón. */
export function createCountdown({ kit, dark, key = globalShortcut }: {
  kit: WindowKit
  dark(): boolean
  key?: Pick<typeof globalShortcut, 'register' | 'unregister'>
}): Countdown {
  let stop: (() => void) | null = null
  return {
    async run(seconds, on) {
      const a = on.workArea
      const win = kit.open('countdown', {
        ...kit.place({ x: Math.round(a.x + (a.width - W) / 2), y: a.y + 16, width: W, height: H }),
        frame: false, resizable: false, movable: false, focusable: false, skipTaskbar: true, backgroundColor: dark() ? '#2c2c2c' : '#f9f9f9'
      })
      win.setAlwaysOnTop(true, 'screen-saver')
      // En Windows queda afuera de cualquier captura aunque algo la tome antes de ocultarla
      win.setContentProtection(true)
      let cancelled = false, wake: () => void = () => {}
      stop = () => { cancelled = true; wake() }
      win.webContents.on('will-frame-navigate', () => stop?.())
      win.on('closed', () => stop?.())
      const esc = key.register('Escape', () => stop?.())
      try {
        await kit.load(win, 'countdown')
        const until = Date.now() + seconds * 1000
        for (let left = seconds; left > 0 && !cancelled; left--) {
          await win.webContents.executeJavaScript(`document.getElementById('n').textContent=${JSON.stringify(String(left))}`)
          if (!win.isVisible()) kit.show(win, false)
          const wait = until - (left - 1) * 1000 - Date.now()
          await new Promise<void>(ok => { wake = ok; setTimeout(ok, Math.max(0, wait)) })
        }
      } catch (e) {
        if (!cancelled) throw e
      } finally {
        stop = null
        if (esc) key.unregister('Escape')
        if (!win.isDestroyed()) { win.hide(); win.destroy() }
      }
      if (!cancelled) await new Promise(r => setTimeout(r, SETTLE))
      return !cancelled
    },
    cancel() { stop?.() }
  }
}
