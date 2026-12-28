import { nativeImage } from 'electron'
import type { Symbols } from '../../shared/types'

/**
 * SF Symbol de cada función en macOS. Se piden al sistema al abrir la app: su licencia no permite incluirlos en el paquete.
 * Todos existen desde macOS 14. Los de nube no se usan: Apple los reserva para iCloud.
 * Las claves son las de renderer/common/icons.ts; la que falte, o la que el sistema no conozca, sale con el dibujo propio.
 */
export const symbolNames: Readonly<Record<string, string>> = {
  capture: 'camera.viewfinder', region: 'rectangle.dashed', freehand: 'lasso', window: 'macwindow', monitor: 'display', fullscreen: 'menubar.dock.rectangle',
  'last-region': 'arrow.triangle.2.circlepath', timer: 'timer', cursor: 'cursorarrow', 'text-scan': 'text.viewfinder', qr: 'qrcode', color: 'eyedropper',
  copy: 'doc.on.doc', save: 'square.and.arrow.down', 'save-as': 'square.and.arrow.down.on.square', upload: 'square.and.arrow.up', cloud: 'square.and.arrow.up', link: 'link',
  pin: 'pin', unpin: 'pin.slash', edit: 'pencil.tip.crop.circle', close: 'xmark', dismiss: 'xmark', check: 'checkmark', more: 'ellipsis',
  'chevron-down': 'chevron.down', 'chevron-up': 'chevron.up', 'chevron-left': 'chevron.left', 'chevron-right': 'chevron.right', popup: 'chevron.up.chevron.down',
  menu: 'sidebar.left', search: 'magnifyingglass', history: 'clock', news: 'newspaper', settings: 'gearshape', folder: 'folder', open: 'folder', delete: 'trash', tag: 'tag',
  undo: 'arrow.uturn.backward', redo: 'arrow.uturn.forward', select: 'cursorarrow', crop: 'crop', rect: 'rectangle', ellipse: 'circle', arrow: 'arrow.up.right', line: 'line.diagonal',
  pen: 'pencil', highlight: 'highlighter', text: 'textformat', callout: 'text.bubble', step: '1.circle', stamp: 'seal', redact: 'eye.slash',
  'rotate-right': 'rotate.right', 'rotate-left': 'rotate.left', resize: 'arrow.up.left.and.arrow.down.right', 'zoom-in': 'plus.magnifyingglass', 'zoom-out': 'minus.magnifyingglass', fit: 'viewfinder',
  keyboard: 'keyboard', theme: 'circle.lefthalf.filled', info: 'info.circle', warning: 'exclamationmark.triangle', error: 'exclamationmark.octagon', success: 'checkmark.circle',
  play: 'play', refresh: 'arrow.clockwise', download: 'arrow.down.circle', key: 'key', image: 'photo', clipboard: 'doc.on.clipboard', external: 'arrow.up.right.square',
  'open-app': 'macwindow.badge.plus', eye: 'eye', plus: 'plus', minus: 'minus', minimize: 'minus'
}

/** Bastante más grandes que en la pantalla: la página los achica y siguen nítidos en cualquier escala. */
const POINTS = 48
/** El tamaño que informa Electron depende de la pantalla, así que todo se mide contra este. */
const RULER = 'circle'

type Make = (name: string, weight: 'medium' | 'semibold') => Pick<Electron.NativeImage, 'isEmpty' | 'getSize' | 'toDataURL'>
const fromSystem: Make = (name, weight) => nativeImage.createFromNamedImage(name, { pointSize: POINTS, weight })

export function readSymbols(make: Make = fromSystem): Symbols {
  const unit = make(RULER, 'medium').getSize().width
  if (!unit) return {}
  const out: Symbols = {}
  for (const [role, name] of Object.entries(symbolNames)) {
    const img = make(name, /^(chevron|xmark|checkmark$|plus|minus$)/.test(name) ? 'semibold' : 'medium')
    if (img.isEmpty()) continue
    const { width, height } = img.getSize()
    out[role] = { w: width / unit, h: height / unit, url: img.toDataURL() }
  }
  return out
}
