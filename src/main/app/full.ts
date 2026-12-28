import { screen, type BrowserWindow } from 'electron'
import type { Rect } from '../../shared/doc'
import type { FullSection } from '../../shared/types'
import type { LookService } from './look'
import type { StateStore } from './state'
import type { WindowKit } from './windows'

type Go = { section: FullSection; captureId?: string }
export interface FullWindow {
  open(go?: Go): void
  /** La oculta para que no salga en la captura. Devuelve cómo reponerla, o null si no estaba a la vista. */
  hideForCapture(): (() => void) | null
  window(): BrowserWindow | null
  /** La página ya escucha. Falla si no se pudo cargar. */
  ready(): Promise<void>
}

const DEFAULT = { w: 1100, h: 720 }, MIN = { w: 500, h: 400 }

/** Posición guardada, corregida si ese monitor ya no está: siempre queda a la vista la barra de título. */
export function clampBounds(saved: Rect | null, areas: Rect[]): Rect {
  const main = areas[0]!
  const size = { w: Math.max(MIN.w, saved?.w ?? DEFAULT.w), h: Math.max(MIN.h, saved?.h ?? DEFAULT.h) }
  const home = saved && areas.find(a => saved.x + size.w > a.x + 120 && saved.x < a.x + a.w - 120 && saved.y >= a.y - 8 && saved.y < a.y + a.h - 48)
  const a = home ?? main
  const w = Math.min(size.w, a.w), h = Math.min(size.h, a.h)
  if (saved && home) return { x: saved.x, y: saved.y, w, h }
  return { x: a.x + Math.round((a.w - w) / 2), y: a.y + Math.round((a.h - h) / 2), w, h }
}

export function createFull({ kit, look, state, onHide, log }: {
  kit: WindowKit
  look: LookService
  state: StateStore
  onHide(): void
  log(e: unknown): void
}): FullWindow {
  let win: BrowserWindow | null = null
  let ready: Promise<void> = Promise.resolve()
  /** La que todavía no se mostró: aparece sola cuando tiene algo dibujado. */
  let waiting: BrowserWindow | null = null

  function save(): void {
    if (!win || win.isMinimized() || !win.isVisible()) return
    const b = win.getNormalBounds(), home = kit.place({ x: 0, y: 0, width: 0, height: 0 })
    state.set({ full: { x: b.x - home.x, y: b.y - home.y, w: b.width, h: b.height, maximized: win.isMaximized() } })
  }

  function create(): BrowserWindow {
    const saved = state.get().full
    const r = clampBounds(saved, screen.getAllDisplays().map(({ workArea: a }) => ({ x: a.x, y: a.y, w: a.width, h: a.height })))
    const mac = process.platform === 'darwin'
    const w = kit.open('full', {
      ...kit.place({ x: r.x, y: r.y, width: r.w, height: r.h }), minWidth: MIN.w, minHeight: MIN.h, title: 'Recortito', titleBarStyle: 'hidden',
      ...(mac ? { vibrancy: 'sidebar' as const } : { titleBarOverlay: look.titleBar(), backgroundMaterial: look.material('mica') })
    })
    const active = (on: boolean) => () => kit.send(w, 'full:active', on)
    w.on('focus', active(true))
    w.on('blur', active(false))
    w.on('resized', save)
    w.on('moved', save)
    w.on('maximize', save)
    w.on('unmaximize', save)
    w.on('close', e => {
      save()
      if (kit.quitting()) return
      e.preventDefault()
      w.hide()
      onHide()
    })
    w.on('closed', () => { if (win === w) win = null; if (waiting === w) waiting = null })
    w.webContents.on('render-process-gone', (_, info) => {
      log(new Error(`Se cerró la página de Completa: ${info.reason}`))
      // Se descarta entera: la próxima apertura arranca limpia
      if (info.reason !== 'clean-exit') w.destroy()
    })
    ready = kit.load(w, 'full')
    ready.then(() => kit.send(w, 'full:active', w.isFocused()), log)
    return w
  }

  function show(w: BrowserWindow): void {
    if (w.isMinimized()) w.restore()
    kit.show(w, true)
  }

  look.onChange(() => {
    if (!win || process.platform !== 'win32') return
    win.setBackgroundMaterial(look.material('mica'))
    win.setTitleBarOverlay(look.titleBar())
  })

  return {
    open(go) {
      const fresh = !win, maximized = state.get().full?.maximized === true
      const w = win ??= create()
      if (!fresh) { if (waiting !== w) show(w) } else {
        waiting = w
        // Con Mica, mostrarla antes del primer cuadro deja ver un rectángulo vacío
        const reveal = (): void => {
          if (waiting === w) waiting = null
          if (w.isDestroyed() || w.isVisible()) return
          if (maximized) w.maximize() // también la muestra
          show(w)
        }
        w.once('ready-to-show', reveal)
        ready.finally(reveal).catch(() => {})
      }
      if (go) ready.then(() => kit.send(w, 'full:go', go), () => {})
    },
    hideForCapture() {
      const w = win
      if (!w || !w.isVisible() || w.isMinimized()) return null
      w.hide()
      return () => { if (!w.isDestroyed() && !w.isVisible()) kit.show(w, true) }
    },
    window: () => win,
    ready: () => ready
  }
}
