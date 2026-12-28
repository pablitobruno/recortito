// SIN PROBAR EN UNA MAC: escrito a partir de documentación; ninguna línea de este archivo se ejecutó en macOS.
import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { desktopCapturer, nativeImage, screen, systemPreferences, type Display } from 'electron'
import type { Rect } from '../../shared/doc'
import type { Pixels, WindowInfo } from '../../shared/types'
import { grabWithDesktopCapturer } from './desktop-capturer'
import { toDip } from './dip'
import { swapRB } from './pixels'
import type { CapturePlatform, OwnWindows } from '../contracts'

const run = promisify(execFile)

// 1 = solo en pantalla, 16 = sin el escritorio. La capa 0 son las ventanas comunes.
const LIST = `ObjC.import('CoreGraphics')
JSON.stringify(ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo(1 | 16, 0)))
  .filter(w => w.kCGWindowLayer === 0)
  .map(w => ({ id: w.kCGWindowNumber, pid: w.kCGWindowOwnerPID, app: w.kCGWindowOwnerName, title: w.kCGWindowName, b: w.kCGWindowBounds })))`

interface MacWindow { id: number; pid: number; app?: string; title?: string | null; b: { X: number; Y: number; Width: number; Height: number } }

async function screencapture(args: string[]): Promise<Pixels> {
  const dir = await mkdtemp(join(tmpdir(), 'recortito-'))
  try {
    const file = join(dir, 'captura.png')
    await run('/usr/sbin/screencapture', ['-x', '-t', 'png', ...args, file], { timeout: 10_000 })
    const img = nativeImage.createFromBuffer(await readFile(file))
    if (img.isEmpty()) throw new Error('macOS devolvió una captura vacía.')
    const { width, height } = img.getSize()
    return { width, height, data: swapRB(new Uint8Array(img.toBitmap())) }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

export function createDarwin(log: (e: unknown) => void, own: OwnWindows): CapturePlatform {
  // macOS no tiene un espacio físico único: los orígenes usan la escala mayor para que dos monitores nunca se superpongan
  const spread = (): number => Math.max(...screen.getAllDisplays().map(d => d.scaleFactor))
  const physicalBounds = (d: Display): Rect => ({
    x: Math.round(d.bounds.x * spread()), y: Math.round(d.bounds.y * spread()),
    w: Math.round(d.bounds.width * d.scaleFactor), h: Math.round(d.bounds.height * d.scaleFactor)
  })
  const toPhysical = (x: number, y: number, w: number, h: number): Rect => {
    const d = screen.getDisplayNearestPoint({ x: Math.round(x + w / 2), y: Math.round(y + h / 2) }), o = physicalBounds(d), s = d.scaleFactor
    return { x: o.x + Math.round((x - d.bounds.x) * s), y: o.y + Math.round((y - d.bounds.y) * s), w: Math.round(w * s), h: Math.round(h * s) }
  }
  let front: string | null = null
  const region = (r: { x: number; y: number; width: number; height: number }): string => [r.x, r.y, r.width, r.height].join(',')
  return {
    name: 'darwin',
    permission() {
      const s = systemPreferences.getMediaAccessStatus('screen')
      return s === 'granted' ? 'granted' : s === 'denied' || s === 'restricted' ? 'denied' : 'unknown'
    },
    requestPermission() {
      // Electron no ofrece el pedido suelto, pero getSources llama a CGRequestScreenCaptureAccess antes que nada.
      // Sin permiso rechaza siempre: no es un error, y el aviso de la app sale igual
      desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } }).catch(() => {})
    },
    physicalBounds,
    async grabDisplay(d) {
      try { return await screencapture(['-R', region(d.bounds)]) } catch (e) {
        log(e)
        return grabWithDesktopCapturer(d, physicalBounds(d))
      }
    },
    async grabCursor() {
      const p = screen.getCursorScreenPoint(), area = { x: p.x - 32, y: p.y - 32, width: 64, height: 64 }
      const { x, y } = toPhysical(area.x, area.y, area.width, area.height)
      return { ...await screencapture(['-C', '-R', region(area)]), x, y }
    },
    async listWindows() {
      const { stdout } = await run('/usr/bin/osascript', ['-l', 'JavaScript', '-e', LIST], { timeout: 5000, maxBuffer: 8 << 20 })
      const mine = own()
      // Una hoja o un diálogo de la misma app viene como ventana aparte y sin decir de cuál depende: cuenta como tapa
      const all = (JSON.parse(stdout) as MacWindow[]).filter(w => (w.pid !== process.pid || mine.has(String(w.id))) && w.b.Width > 1 && w.b.Height > 1)
        .map((w, z): WindowInfo => {
          const id = String(w.id), role = mine.get(id)
          return { id, title: w.title ?? '', app: w.app ?? '', bounds: toPhysical(w.b.X, w.b.Y, w.b.Width, w.b.Height), z, root: id, ...(role && { own: role }) }
        })
      front = all.find(w => !w.own)?.id ?? null
      return all
    },
    async grabWindow(id) {
      if (!/^\d{1,10}$/.test(id)) return null
      try { return await screencapture(['-o', '-l', id]) } catch (e) { log(e); return null }
    },
    displays: () => screen.getAllDisplays(),
    pointerDisplay: () => screen.getDisplayNearestPoint(screen.getCursorScreenPoint()),
    // La lista viene de adelante hacia atrás: la primera ajena es la que se estaba usando
    foregroundWindow: () => front,
    // La app vive en la barra de menú: al ocultarse sus ventanas, macOS reactiva la app anterior
    focusWindow() {},
    toDip: r => toDip(r, screen.getAllDisplays(), physicalBounds)
  }
}
