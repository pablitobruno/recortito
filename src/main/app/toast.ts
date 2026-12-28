import type { BrowserWindow, Display } from 'electron'
import type { ToastData } from '../../shared/types'
import type { LookService } from './look'
import type { WindowKit } from './windows'

export const TOAST = { width: 380, height: 112, margin: 12 }
/** Más alto no: un error con cuatro renglones y sus botones entra de sobra. */
const MAX_HEIGHT = 280
const CLOSE_MS = 6000
/** Un error o un enlace que no está en ningún otro lado necesitan tiempo para leerse y actuar. */
const LONG_MS = 15_000
/** Al sacar el puntero queda un rato más corto: ya se leyó. */
const AFTER_HOLD_MS = 3000

export interface Toast {
  show(data: ToastData): void
  current(): ToastData | null
  close(): void
  hold(on: boolean): void
  /** La página ya dibujó el aviso y dice qué alto necesita. */
  fit(height: number): void
}

export function createToast({ kit, look, display, log }: { kit: WindowKit; look: LookService; display(): Display; log(e: unknown): void }): Toast {
  let win: BrowserWindow | null = null
  let ready: Promise<void> = Promise.resolve()
  let data: ToastData | null = null
  let held = false
  let area = { x: 0, y: 0, width: 0, height: 0 }
  let timer: NodeJS.Timeout | null = null

  function arm(ms: number): void {
    if (timer) clearTimeout(timer)
    timer = held || !data || data.kind === 'progress' ? null : setTimeout(close, ms)
  }

  function close(): void {
    if (timer) clearTimeout(timer)
    timer = null
    data = null
    held = false
    if (win && !win.isDestroyed()) win.hide()
  }

  function create(): BrowserWindow {
    const w = kit.open('toast', {
      width: TOAST.width, height: TOAST.height, frame: false, resizable: false, movable: false, focusable: false, skipTaskbar: true, fullscreenable: false,
      // Nunca transparent: perdería la sombra y las esquinas del sistema
      ...(process.platform === 'darwin' ? { vibrancy: 'hud' as const, visualEffectState: 'active' as const } : { backgroundMaterial: look.material('acrylic') })
    })
    w.setAlwaysOnTop(true, 'screen-saver')
    // Un aviso todavía visible no tiene que aparecer en la captura siguiente
    if (process.platform === 'win32') w.setContentProtection(true)
    w.on('close', e => { if (!kit.quitting()) { e.preventDefault(); close() } })
    w.on('closed', () => { if (win === w) win = null })
    w.webContents.on('render-process-gone', (_, info) => { log(new Error(`Se cerró la página del aviso: ${info.reason}`)); w.destroy() })
    ready = kit.load(w, 'toast')
    return w
  }

  look.onChange(() => { if (win && process.platform === 'win32') win.setBackgroundMaterial(look.material('acrylic')) })

  return {
    show(next) {
      data = next
      const w = win ??= create()
      ready.then(() => {
        if (data !== next || w.isDestroyed()) return
        kit.send(w, 'toast:data', next)
        arm(next.kind === 'error' || next.deleteUrl ? LONG_MS : CLOSE_MS)
      }, e => {
        // Al salir se corta la carga y no hay nada que avisar. Si falló de verdad, el próximo aviso empieza con otra ventana
        if (kit.quitting()) return
        if (!w.isDestroyed()) { log(e); w.destroy() }
      })
    },
    current: () => data,
    close,
    fit(wanted) {
      const w = win
      if (!data || !w || w.isDestroyed()) return
      // Si ya está a la vista no salta a otro monitor
      if (!w.isVisible()) area = display().workArea
      const height = Math.round(Math.min(MAX_HEIGHT, Math.max(TOAST.height, wanted)))
      // Donde cada sistema pone sus avisos: arriba en macOS, abajo en Windows
      const y = process.platform === 'darwin' ? area.y + TOAST.margin : area.y + area.height - height - TOAST.margin
      const want = kit.place({ x: area.x + area.width - TOAST.width - TOAST.margin, y, width: TOAST.width, height })
      w.setBounds(want)
      // Al cambiar de tamaño, Windows le suma el marco invisible y la ventana queda más grande que lo pedido: se descuenta lo que sobró
      const got = w.getContentBounds(), dx = got.x - want.x, dy = got.y - want.y, dw = got.width - want.width, dh = got.height - want.height
      if (dw > 1 || dh > 1) w.setBounds({ x: want.x - dx, y: want.y - dy, width: want.width - dw, height: want.height - dh })
      if (!w.isVisible()) kit.show(w, false)
    },
    hold(on) {
      held = on
      arm(AFTER_HOLD_MS)
    }
  }
}
