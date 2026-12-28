import { screen, type Display } from 'electron'
import type { Rect } from '../../../shared/doc'
import type { Pixels } from '../../../shared/types'
import { grabWithDesktopCapturer } from '../desktop-capturer'
import type { CapturePlatform, OwnWindows } from '../../contracts'
import { grabCursorPatch, grabRect, isPrinting, monitorAt } from './gdi'
import { n } from './native'
import { focus, foreground, grabWindow, listWindows } from './windows'

export function createWin32(log: (e: unknown) => void, own: OwnWindows): CapturePlatform {
  const physicalBounds = (d: Display): Rect => {
    const r = screen.dipToScreenRect(null, d.bounds)
    return monitorAt(r.x + (r.width >> 1), r.y + (r.height >> 1))?.bounds ?? { x: r.x, y: r.y, w: r.width, h: r.height }
  }
  // Último cuadro de cada monitor, solo hasta que se pida el puntero de esa misma captura
  let recent: { bounds: Rect; px: Pixels; at: number }[] = []
  return {
    name: 'win32',
    permission: () => 'granted',
    physicalBounds,
    async grabDisplay(d) {
      const r = physicalBounds(d)
      try {
        const px = grabRect(r), at = performance.now()
        recent = [...recent.filter(f => at - f.at < 1000), { bounds: r, px, at }]
        return px
      } catch (e) {
        log(e)
        return grabWithDesktopCapturer(d, r)
      }
    },
    async grabCursor() {
      const p = screen.dipToScreenPoint(screen.getCursorScreenPoint()), now = performance.now()
      const frame = recent.find(f => now - f.at < 1000 && p.x >= f.bounds.x && p.y >= f.bounds.y && p.x < f.bounds.x + f.bounds.w && p.y < f.bounds.y + f.bounds.h)
      recent = []
      return grabCursorPatch(frame ?? null)
    },
    listWindows: async () => listWindows(process.pid, own()),
    grabWindow: id => grabWindow(id, process.pid),
    displays: () => screen.getAllDisplays(),
    pointerDisplay: () => screen.getDisplayNearestPoint(screen.getCursorScreenPoint()),
    foregroundWindow: () => foreground(process.pid),
    focusWindow: id => focus(id, process.pid),
    clipboardStamp: () => n.GetClipboardSequenceNumber() as number,
    stuck: isPrinting,
    toDip: r => screen.screenToDipRect(null, { x: r.x, y: r.y, width: r.w, height: r.h })
  }
}
