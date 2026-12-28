import { basename } from 'node:path'
import type { Rect } from '../../../shared/doc'
import type { Pixels, WindowInfo } from '../../../shared/types'
import type { OwnWindows } from '../../contracts'
import { MAX_AREA, isBlack } from '../pixels'
import { monitorAt, printWindow } from './gdi'
import { enumWindows, n, type Handle, type WinRect } from './native'

const DWMWA_EXTENDED_FRAME_BOUNDS = 9
const DWMWA_CLOAKED = 14
const WS_EX_TRANSPARENT = 0x20
const WS_EX_LAYERED = 0x80000
const PROCESS_QUERY_LIMITED_INFORMATION = 0x1000
const GA_ROOTOWNER = 3
const MENU = '#32768'
/** El fondo del escritorio no es una ventana elegible: para eso está el modo monitor. */
const DESKTOP = new Set(['Progman', 'WorkerW'])

const buf = Buffer.alloc(1024)
const readText = (fn: (h: Handle, b: Buffer, max: number) => number, h: Handle): string => buf.toString('utf16le', 0, fn(h, buf, 512) * 2)
const toRect = (r: WinRect): Rect => ({ x: r.left, y: r.top, w: r.right - r.left, h: r.bottom - r.top })

function rects(h: Handle): { outer: Rect; visible: Rect } | null {
  const w = {} as WinRect, d = {} as WinRect
  if (!n.GetWindowRect(h, w)) return null
  const outer = toRect(w)
  // GetWindowRect incluye el borde invisible para cambiar el tamaño; el rectángulo que se ve lo da DWM
  return { outer, visible: n.DwmRect(h, DWMWA_EXTENDED_FRAME_BOUNDS, d, 16) === 0 ? toRect(d) : outer }
}

const pidOf = (h: Handle): number => { const p = [0]; n.GetWindowThreadProcessId(h, p); return p[0]! }

function shown(h: Handle): boolean {
  if (!n.IsWindowVisible(h) || n.IsIconic(h)) return false
  const cloaked = [0]
  n.DwmU32(h, DWMWA_CLOAKED, cloaked, 4)
  if (cloaked[0]) return false
  const ex = Number(BigInt.asUintN(32, BigInt(n.GetWindowLongPtrW(h, -20))))
  if (!(ex & WS_EX_LAYERED)) return true
  if (ex & WS_EX_TRANSPARENT) return false // capas que dejan pasar el mouse
  const alpha = [255], flags = [0]
  return !(n.GetLayeredWindowAttributes(h, null, alpha, flags) && (flags[0]! & 2) && alpha[0] === 0)
}

function appName(pid: number): string {
  const p: Handle | null = n.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid)
  if (!p) return ''
  try {
    const len = [512]
    return n.QueryFullProcessImageNameW(p, 0, buf, len) ? basename(buf.toString('utf16le', 0, len[0]! * 2)).replace(/\.exe$/i, '') : ''
  } finally { n.CloseHandle(p) }
}

export function listWindows(ownPid: number, own: ReturnType<OwnWindows> = new Map()): WindowInfo[] {
  const apps = new Map<number, string>()
  const out: WindowInfo[] = []
  enumWindows().forEach((h, z) => {
    if (!shown(h)) return
    const pid = pidOf(h), id = String(h), role = own.get(id)
    if (pid === ownPid && !role) return
    const bounds = rects(h)?.visible, kind = readText(n.GetClassNameW, h)
    if (!bounds || bounds.w <= 1 || bounds.h <= 1 || DESKTOP.has(kind)) return
    if (!apps.has(pid)) apps.set(pid, appName(pid))
    const title = readText(n.GetWindowTextW, h)
    // Las apps de la tienda viven dentro de un proceso anfitrión cuyo nombre no dice nada
    const app = apps.get(pid)!
    out.push({
      id, title, app: app === 'ApplicationFrameHost' ? title : app, bounds, z, root: String(n.GetAncestor(h, GA_ROOTOWNER) ?? h),
      ...(kind === MENU && { menu: true }), ...(role && { own: role })
    })
  })
  return out
}

/** Identificador de texto a ventana ajena, viva y visible; null para cualquier otra cosa. */
function resolve(id: string, ownPid: number): Handle | null {
  if (!/^[1-9]\d{0,19}$/.test(id)) return null
  const h = BigInt(id)
  if (h > 0xffffffffffffffffn || !n.IsWindow(h) || pidOf(h) === ownPid || !shown(h)) return null
  return h
}

export async function grabWindow(id: string, ownPid: number): Promise<Pixels | null> {
  const h = resolve(id, ownPid)
  if (h === null || n.IsHungAppWindow(h)) return null
  const r = rects(h)
  if (!r || r.outer.w <= 1 || r.outer.h <= 1 || r.outer.w * r.outer.h > MAX_AREA) return null
  // Un programa que no se adapta a la escala dibuja a su propia medida y Windows lo estira para mostrarlo
  const { x, y, w, h: high } = r.outer, dpi = monitorAt(x + (w >> 1), y + (high >> 1))?.dpi
  const px = await printWindow(h, r.outer, r.visible, dpi ? n.GetDpiForWindow(h) / dpi : 1)
  return px && !isBlack(px) ? px : null
}

/** Solo tiene efecto mientras el foco es nuestro: Windows no deja robárselo a otro programa. */
export function focus(id: string, ownPid: number): void {
  const h = resolve(id, ownPid)
  if (h !== null) n.SetForegroundWindow(h)
}

export function foreground(ownPid: number): string | null {
  const h: Handle | null = n.GetForegroundWindow()
  return h && pidOf(h) !== ownPid && shown(h) && !DESKTOP.has(readText(n.GetClassNameW, h)) ? String(h) : null
}
