import { Menu, screen, type BrowserWindow, type Display, type MenuItemConstructorOptions, type Rectangle, type WebContents } from 'electron'
import type { Rect } from '../../shared/doc'
import { clampOpacity, clampZoom, nextZoom, ZOOM } from '../../shared/pin'
import type { PinState, Pixels } from '../../shared/types'
import type { WindowKit } from './windows'

interface Size { width: number; height: number }
interface Pin {
  win: BrowserWindow; pixels: Pixels; scaleFactor: number; zoom: number; opacity: number
  /** Escala del monitor donde está. */
  scale: number
  /** Lo que ocupa la imagen. La ventana puede ser más grande si es muy chica: hay un mínimo del sistema. */
  size: Size
  shaped: boolean
  drag: NodeJS.Timeout | null
}

export interface Pins {
  add(pixels: Pixels, scaleFactor: number, at?: Rect): void
  get(from: WebContents): { pixels: Pixels; scaleFactor: number } & PinState | null
  close(from: WebContents): void
  zoom(from: WebContents, zoom: number): void
  opacity(from: WebContents, value: number): void
  drag(from: WebContents, on: boolean): void
  menu(from: WebContents): void
}

/** Medida de la ventana para que cada píxel de la imagen caiga en un píxel de la pantalla. */
export const pinSize = (px: Size, scale: number, zoom: number): Size =>
  ({ width: Math.max(1, Math.ceil(px.width * zoom / scale - 1e-6)), height: Math.max(1, Math.ceil(px.height * zoom / scale - 1e-6)) })

/**
 * Paso más chico, en unidades de Electron, que cae en un píxel entero de la pantalla (4 con 125 %, 1 con 100 % o 200 %).
 * En posiciones intermedias Electron redondea para afuera y la ventana crece un píxel.
 */
export function wholeStep(scale: number): number {
  for (let n = 1; n < 20; n++) if (Math.abs(n * scale - Math.round(n * scale)) < 1e-3) return n
  return 1
}
export const snap = (v: number, step: number): number => Math.round(v / step) * step

const around = (b: Rectangle, size: Size): Rectangle => ({ x: b.x + (b.width - size.width) / 2, y: b.y + (b.height - size.height) / 2, ...size })
const percent = (v: number): string => `${Math.round(v * 100)} %`
const FOLLOW_MS = 8

export function createPins({ kit, display, toDip, copy, log }: {
  kit: WindowKit
  display(): Display
  toDip(r: Rect): Rectangle
  copy(pixels: Pixels, scaleFactor: number): Promise<void>
  log(e: unknown): void
}): Pins {
  const pins = new Map<number, Pin>()

  function place(p: Pin, to: Rectangle): void {
    // Se redondea respecto del monitor: con varias escalas, su esquina puede no ser múltiplo del paso
    const o = screen.getDisplayMatching({ ...to, x: Math.round(to.x), y: Math.round(to.y) }).bounds, step = wholeStep(p.scale)
    const size = p.size = pinSize(p.pixels, p.scale, p.zoom)
    p.win.setBounds({ x: o.x + snap(to.x - o.x, step), y: o.y + snap(to.y - o.y, step), ...size })
    if (process.platform !== 'win32') return
    // Windows no achica una ventana por debajo de cierta medida: lo que sobra se recorta, así no se ve ni se puede tocar
    const real = p.win.getBounds(), big = real.width > size.width || real.height > size.height
    if (big || p.shaped) p.win.setShape(big ? [{ x: 0, y: 0, ...size }] : [])
    p.shaped = big
  }
  /** Cambia de medida sin mover el centro. */
  const resize = (p: Pin): void => place(p, around({ ...p.win.getBounds(), ...p.size }, pinSize(p.pixels, p.scale, p.zoom)))

  function setZoom(p: Pin, zoom: number): void {
    p.zoom = clampZoom(zoom)
    resize(p)
  }
  function setOpacity(p: Pin, value: number): void {
    p.opacity = clampOpacity(value)
    p.win.setOpacity(p.opacity)
  }
  /** Un monitor con otra escala necesita otra medida para seguir uno a uno. */
  function rescale(p: Pin, scale: number): void {
    if (scale === p.scale) return
    p.scale = scale
    resize(p)
  }

  function stop(p: Pin): void {
    if (p.drag) clearInterval(p.drag)
    p.drag = null
  }

  return {
    add(pixels, scaleFactor, at) {
      const spot = at ? toDip(at) : null
      const d = spot ? screen.getDisplayMatching(spot) : display(), a = d.workArea
      const zoom = Math.max(ZOOM.min, Math.min(1, a.width * d.scaleFactor / pixels.width, a.height * d.scaleFactor / pixels.height))
      const size = pinSize(pixels, d.scaleFactor, zoom)
      // Varias seguidas sin lugar de origen quedarían una justo encima de la otra
      const step = (pins.size % 8) * 24
      const pos = spot && zoom === 1 ? { x: spot.x, y: spot.y } : around({ ...a, x: a.x + step, y: a.y + step }, size)
      const bounds = kit.place({ x: Math.round(pos.x), y: Math.round(pos.y), ...size })
      // Con marco del sistema (thickFrame) la ventana mide tres píxeles más que la imagen y deja de ser uno a uno
      const win = kit.open('pin', {
        ...bounds, frame: false, thickFrame: false, roundedCorners: false, resizable: false, maximizable: false, fullscreenable: false,
        skipTaskbar: true, minWidth: 1, minHeight: 1, backgroundColor: '#000000', title: 'Captura fijada'
      })
      win.setAlwaysOnTop(true, 'floating')
      const id = win.webContents.id, pin: Pin = { win, pixels, scaleFactor, zoom, opacity: 1, scale: d.scaleFactor, size, shaped: false, drag: null }
      pins.set(id, pin)
      win.on('closed', () => { stop(pin); pins.delete(id) })
      win.on('blur', () => stop(pin))
      win.on('moved', () => { if (!pin.drag) rescale(pin, screen.getDisplayMatching(win.getBounds()).scaleFactor) })
      win.webContents.on('render-process-gone', (_, info) => { log(new Error(`Se cerró una captura fijada: ${info.reason}`)); win.destroy() })
      const reveal = (): void => {
        if (win.isDestroyed() || win.isVisible()) return
        kit.show(win, false)
        // Al mostrarla por primera vez, el sistema puede correrla o cambiarle la medida
        place(pin, bounds)
      }
      win.once('ready-to-show', reveal)
      kit.load(win, 'pin').then(reveal, e => {
        log(e)
        if (!win.isDestroyed()) win.destroy()
      })
    },
    get(from) {
      const p = pins.get(from.id)
      return p ? { pixels: p.pixels, scaleFactor: p.scaleFactor, zoom: p.zoom, opacity: p.opacity } : null
    },
    close(from) { pins.get(from.id)?.win.destroy() },
    zoom(from, zoom) { const p = pins.get(from.id); if (p) setZoom(p, zoom) },
    opacity(from, value) { const p = pins.get(from.id); if (p) setOpacity(p, value) },

    // La mueve main y no app-region: drag, que se queda con la rueda, el doble clic y el clic derecho
    drag(from, on) {
      const p = pins.get(from.id)
      if (!p) return
      stop(p)
      if (!on) return
      const c = screen.getCursorScreenPoint(), b = p.win.getBounds()
      let grip = { x: c.x - b.x, y: c.y - b.y }, before = c
      p.drag = setInterval(() => {
        const now = screen.getCursorScreenPoint()
        if (now.x === before.x && now.y === before.y) return
        before = now
        const scale = screen.getDisplayNearestPoint(now).scaleFactor
        if (scale !== p.scale) {
          grip = { x: grip.x * p.scale / scale, y: grip.y * p.scale / scale }
          p.scale = scale
        }
        place(p, { x: now.x - grip.x, y: now.y - grip.y, ...pinSize(p.pixels, p.scale, p.zoom) })
      }, FOLLOW_MS)
    },

    menu(from) {
      const p = pins.get(from.id)
      if (!p) return
      const tell = (): void => kit.send(p.win, 'pin:state', { zoom: p.zoom, opacity: p.opacity })
      const zoomTo = (z: number) => () => { setZoom(p, z); tell() }
      // Las teclas las atiende la ventana: acá solo se muestran
      const key = (accelerator: string): MenuItemConstructorOptions => ({ accelerator, registerAccelerator: false })
      Menu.buildFromTemplate([
        { label: 'Copiar', ...key('CommandOrControl+C'), click: () => { copy(p.pixels, p.scaleFactor).catch(log) } },
        { type: 'separator' },
        { label: 'Acercar', ...key('Plus'), enabled: p.zoom < ZOOM.max, click: zoomTo(nextZoom(p.zoom, 2)) },
        { label: 'Alejar', ...key('-'), enabled: p.zoom > ZOOM.min, click: zoomTo(nextZoom(p.zoom, -2)) },
        { label: 'Tamaño original', ...key('0'), enabled: p.zoom !== 1, click: zoomTo(1) },
        { type: 'separator' },
        { label: 'Opacidad', submenu: [1, .7, .4].map(v => ({
          label: percent(v), type: 'radio' as const, checked: Math.abs(p.opacity - v) < .05, click: () => { setOpacity(p, v); tell() }
        })) },
        { type: 'separator' },
        { label: 'Cerrar', ...key('Escape'), click: () => { if (!p.win.isDestroyed()) p.win.destroy() } }
      ]).popup({ window: p.win })
    }
  }
}
