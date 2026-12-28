import type { Rect } from '../../../shared/doc'
import type { CursorPatch, Pixels } from '../../../shared/types'
import { contains, crop, swapRB } from '../pixels'
import { CURSORINFO_SIZE, MONITORINFO_SIZE, n, type CursorInfo, type Handle, type IconInfo, type WinRect } from './native'

const SRCCOPY = 0x00cc0020
const HALFTONE = 4
const PW_RENDERFULLCONTENT = 2
const SMTO_ABORTIFHUNG = 2
const SM_CXCURSOR = 13
const NEAREST = 2

const toRect = (r: WinRect): Rect => ({ x: r.left, y: r.top, w: r.right - r.left, h: r.bottom - r.top })

function bitmapInfo(w: number, h: number): Buffer {
  const b = Buffer.alloc(44)
  b.writeUInt32LE(40, 0)
  b.writeInt32LE(w, 4)
  b.writeInt32LE(-h, 8) // negativo: de arriba hacia abajo
  b.writeUInt16LE(1, 12)
  b.writeUInt16LE(32, 14)
  return b
}

interface Canvas { dc: Handle; screen: Handle; /** RGBA opaco. Después ya no se puede dibujar. */ read(): Pixels; free(): void }

/** Mapa de bits en memoria para dibujar. Hay que liberarlo siempre. */
function canvas(w: number, h: number, background?: Pixels | null): Canvas {
  const screen: Handle | null = n.GetDC(null)
  if (!screen) throw new Error('Windows no permitió leer la pantalla (GetDC).')
  let dc: Handle | null = null, bmp: Handle | null = null, old: Handle | null = null
  const free = (): void => {
    // Un mapa de bits seleccionado no se puede borrar: primero se devuelve el anterior
    if (old && dc) n.SelectObject(dc, old)
    if (bmp) n.DeleteObject(bmp)
    if (dc) n.DeleteDC(dc)
    n.ReleaseDC(null, screen)
  }
  try {
    dc = n.CreateCompatibleDC(screen) as Handle | null
    bmp = n.CreateCompatibleBitmap(screen, w, h) as Handle | null
    if (!dc || !bmp) throw new Error(`Windows no pudo reservar una imagen de ${w} x ${h}.`)
    if (background && !n.SetDIBits(dc, bmp, 0, h, swapRB(background.data.slice()), bitmapInfo(w, h), 0)) throw new Error('Windows no pudo preparar la imagen del puntero (SetDIBits).')
    old = n.SelectObject(dc, bmp)
  } catch (e) { free(); throw e }
  return {
    dc, screen, free,
    read() {
      n.SelectObject(dc, old)
      old = null
      const data = new Uint8Array(w * h * 4)
      if (!n.GetDIBits(dc, bmp, 0, h, data, bitmapInfo(w, h), 0)) throw new Error('Windows no devolvió los píxeles de la captura (GetDIBits).')
      return { width: w, height: h, data: swapRB(data) }
    }
  }
}

/** Dibuja en memoria y devuelve el resultado. Libera todo aunque algo falle. */
function render(w: number, h: number, draw: (dc: Handle, screen: Handle) => void, background?: Pixels | null): Pixels {
  const c = canvas(w, h, background)
  try { draw(c.dc, c.screen); return c.read() } finally { c.free() }
}

const blit = (dc: Handle, screen: Handle, r: Rect): void => {
  if (!n.BitBlt(dc, 0, 0, r.w, r.h, screen, r.x, r.y, SRCCOPY)) throw new Error('Windows no permitió copiar la pantalla (BitBlt).')
}

export const grabRect = (r: Rect): Pixels => render(r.w, r.h, (dc, screen) => blit(dc, screen, r))

/** Límites exactos del monitor que contiene ese punto físico; dipToScreenRect puede errar un píxel por redondeo. */
export function monitorAt(x: number, y: number): { bounds: Rect; dpi: number } | null {
  const m: Handle | null = n.MonitorFromPoint({ x, y }, NEAREST)
  const mi = { cbSize: MONITORINFO_SIZE, rcMonitor: {} as WinRect, rcWork: {} as WinRect, dwFlags: 0 }
  if (!m || !n.GetMonitorInfoW(m, mi)) return null
  const dx = [96], dy = [96]
  n.GetDpiForMonitor(m, 0, dx, dy)
  return { bounds: toRect(mi.rcMonitor), dpi: dx[0]! }
}

function bitmapSize(h: Handle): { w: number; h: number } | null {
  const b = Buffer.alloc(32)
  return n.GetObjectW(h, 32, b) ? { w: b.readInt32LE(4), h: Math.abs(b.readInt32LE(8)) } : null
}

/**
 * Tamaño con que Windows muestra el puntero. El identificador trae la medida base (32) o la del sistema;
 * en cada monitor se ve la que corresponde a su escala. Los de tamaño propio se respetan.
 */
export const cursorSize = (bitmap: number, atSystemDpi: number, atMonitorDpi: number): number =>
  bitmap === 32 || bitmap === atSystemDpi ? atMonitorDpi : bitmap

/**
 * Con `frame` (la captura recién hecha de ese monitor) el fondo sale de ahí: coincide aunque la pantalla se mueva
 * y ahorra otra lectura, que espera al refresco del monitor.
 */
export function grabCursorPatch(frame?: { bounds: Rect; px: Pixels } | null): CursorPatch | null {
  const ci: CursorInfo = { cbSize: CURSORINFO_SIZE, flags: 0, hCursor: null, pt: { x: 0, y: 0 } }
  if (!n.GetCursorInfo(ci) || !(ci.flags & 1) || !ci.hCursor) return null
  const icon = ci.hCursor
  const ii = {} as IconInfo
  if (!n.GetIconInfo(icon, ii)) return null
  let size: { w: number; h: number } | null = null
  try {
    // Un puntero monocromo trae las dos máscaras apiladas en un solo mapa de bits
    if (ii.hbmColor) size = bitmapSize(ii.hbmColor)
    else if (ii.hbmMask) { size = bitmapSize(ii.hbmMask); if (size) size.h >>= 1 }
  } finally {
    if (ii.hbmMask) n.DeleteObject(ii.hbmMask)
    if (ii.hbmColor) n.DeleteObject(ii.hbmColor)
  }
  const mon = monitorAt(ci.pt.x, ci.pt.y)
  if (!size || size.w <= 0 || size.h <= 0 || !mon) return null
  const w = cursorSize(size.w, n.GetSystemMetricsForDpi(SM_CXCURSOR, n.GetDpiForSystem()), n.GetSystemMetricsForDpi(SM_CXCURSOR, mon.dpi))
  const scale = w / size.w
  const h = Math.round(size.h * scale)
  const x = ci.pt.x - Math.round(ii.xHotspot * scale), y = ci.pt.y - Math.round(ii.yHotspot * scale)
  const inside = frame && contains(frame.bounds, { x, y, w, h }) ? crop(frame.px, { x: x - frame.bounds.x, y: y - frame.bounds.y, w, h }) : null
  const px = render(w, h, (dc, screen) => {
    if (!inside) blit(dc, screen, { x, y, w, h })
    if (!n.DrawIconEx(dc, 0, 0, icon, w, h, 0, null, 3)) throw new Error('Windows no pudo dibujar el puntero (DrawIconEx).')
  }, inside)
  return { ...px, x, y }
}

const ANSWER_MS = 500, PRINT_MS = 1500
/** Pedidos que la ventana todavía no contestó. Cada uno ocupa un hilo de los pocos que también leen y escriben archivos. */
const printing = new Set<string>()
const MAX_PRINTING = 2
export const isPrinting = (): boolean => printing.size > 0

const inThread = (fn: { async: (...args: never[]) => void }, ...args: unknown[]): Promise<unknown> =>
  new Promise((ok, no) => { (fn.async as (...args: unknown[]) => void)(...args, (e: unknown, r: unknown) => { if (e) no(e); else ok(r) }) })

/**
 * Contenido de la ventana aunque esté tapada, recortado a sus bordes visibles. `scale` es la medida a la que dibuja
 * respecto de la que ocupa. PrintWindow espera a la ventana sin límite: va en otro hilo y, si no contesta a tiempo, da null.
 */
export async function printWindow(h: Handle, outer: Rect, visible: Rect, scale = 1): Promise<Pixels | null> {
  const id = String(h), w = Math.max(1, Math.round(outer.w * scale)), high = Math.max(1, Math.round(outer.h * scale))
  if (printing.has(id) || printing.size >= MAX_PRINTING) return null
  printing.add(id)
  try {
    if (!await inThread(n.SendMessageTimeoutW, h, 0, 0, 0, SMTO_ABORTIFHUNG, ANSWER_MS, null)) { printing.delete(id); return null }
  } catch (e) { printing.delete(id); throw e }
  const work = (async () => {
    let c: Canvas | null = null
    try {
      c = canvas(w, high)
      const { dc } = c
      if (!await inThread(n.PrintWindow, h, dc, PW_RENDERFULLCONTENT)) return null
      const full = w === outer.w && high === outer.h ? c.read() : render(outer.w, outer.h, to => {
        n.SetStretchBltMode(to, HALFTONE)
        if (!n.StretchBlt(to, 0, 0, outer.w, outer.h, dc, 0, 0, w, high, SRCCOPY)) throw new Error('Windows no pudo ajustar la imagen de la ventana (StretchBlt).')
      })
      return crop(full, { x: visible.x - outer.x, y: visible.y - outer.y, w: visible.w, h: visible.h })
    } finally {
      // Recién acá: hasta que PrintWindow vuelve, el mapa de bits es suyo
      c?.free()
      printing.delete(id)
    }
  })()
  let timer: NodeJS.Timeout | undefined
  const late = new Promise<null>(ok => { timer = setTimeout(() => ok(null), PRINT_MS) })
  try { return await Promise.race([work, late]) } finally {
    clearTimeout(timer)
    work.catch(() => {})
  }
}
