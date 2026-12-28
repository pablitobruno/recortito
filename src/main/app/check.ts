// Comprobación de lo que mandan las páginas. Cada `Check` devuelve un valor nuevo con solo los campos conocidos.
import type { Doc, Obj, Pt, Rect } from '../../shared/doc'
import type { CallName, Calls } from '../../shared/ipc'
import type { Action, CaptureDraft, CaptureMeta, CaptureMode, CaptureRequest, HistoryQuery, HotkeyId, Pixels, MenuCan } from '../../shared/types'
import { MAX_AREA, MAX_SIDE } from '../platform/pixels'

export type Check<T> = (v: unknown, at: string) => T
const bad = (at: string, want: string): never => { throw new TypeError(`Dato inválido en ${at}: se esperaba ${want}.`) }

export const str = (max: number): Check<string> => (v, at) => typeof v === 'string' && v.length <= max ? v : bad(at, `texto de hasta ${max} caracteres`)
export const bool: Check<boolean> = (v, at) => typeof v === 'boolean' ? v : bad(at, 'verdadero o falso')
export const num = (min: number, max: number): Check<number> => (v, at) =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : bad(at, `un número entre ${min} y ${max}`)
export const int = (min: number, max: number): Check<number> => (v, at) => Number.isInteger(v) ? num(min, max)(v, at) : bad(at, 'un número entero')
export const oneOf = <const T extends string | number>(...all: T[]): Check<T> => (v, at) => all.includes(v as T) ? v as T : bad(at, all.join(', '))
export const nullable = <T>(c: Check<T>): Check<T | null> => (v, at) => v === null ? null : c(v, at)
export const optional = <T>(c: Check<T>): Check<T | undefined> => (v, at) => v === undefined ? undefined : c(v, at)
export const list = <T>(c: Check<T>, max: number): Check<T[]> => (v, at) =>
  Array.isArray(v) && v.length <= max ? v.map((x, i) => c(x, `${at}[${i}]`)) : bad(at, `una lista de hasta ${max}`)
/** Los campos ausentes no aparecen en el resultado. Los que deben estar los exige su propio Check. */
export const obj = <T extends object>(fields: { [K in keyof T]-?: Check<T[K]> }): Check<T> => (v, at) => {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return bad(at, 'un objeto')
  const out: Partial<T> = {}
  for (const k of Object.keys(fields) as (keyof T & string)[]) {
    const x = fields[k]((v as T)[k], `${at}.${k}`)
    if (x !== undefined) out[k] = x
  }
  return out as T
}

const id = str(100)
const side = int(1, MAX_SIDE)

export const pixels: Check<Pixels> = (v, at) => {
  const { width, height } = obj<Pick<Pixels, 'width' | 'height'>>({ width: side, height: side })(v, at)
  const data = (v as Pixels).data as unknown
  if (width * height > MAX_AREA) return bad(at, 'una imagen más chica')
  if (!(data instanceof Uint8Array || data instanceof Uint8ClampedArray)) return bad(`${at}.data`, 'bytes')
  if (data.length !== width * height * 4) return bad(`${at}.data`, `${width * height * 4} bytes`)
  // Todo el proceso principal lee los píxeles de a 32 bits, y eso exige memoria alineada
  return { width, height, data: data.byteOffset % 4 ? new Uint8Array(data) : new Uint8Array(data.buffer as ArrayBuffer, data.byteOffset, data.length) }
}

const coord = num(-1e6, 1e6), size = num(-1e6, 1e6)
const pt: Check<Pt> = obj<Pt>({ x: coord, y: coord })
const rect: Check<Rect> = obj<Rect>({ x: coord, y: coord, w: num(0, 1e6), h: num(0, 1e6) })
const color = str(80), stroke = num(0, 10_000)
const base = { id, color, width: stroke }
const box = { x: coord, y: coord, w: size, h: size }
const words = { text: str(20_000), size: num(1, 10_000), font: str(200), bold: bool }
type Of<T extends Obj['t'], O = Obj> = O extends { t: infer U } ? T extends U ? O : never : never
const boxed = (t: 'rect' | 'ellipse') => obj<Of<'rect'>>({ t: oneOf(t), ...base, ...box, fill: optional(color) })
const segment = (t: 'arrow' | 'line') => obj<Of<'arrow'>>({ t: oneOf(t), ...base, a: pt, b: pt })
const strokeOf = (t: 'pen' | 'highlight') => obj<Of<'pen'>>({ t: oneOf(t), ...base, pts: list(pt, 100_000) })
const shapes: Record<Obj['t'], Check<Obj>> = {
  rect: boxed('rect'), ellipse: boxed('ellipse'), arrow: segment('arrow'), line: segment('line'), pen: strokeOf('pen'), highlight: strokeOf('highlight'),
  text: obj<Of<'text'>>({ t: oneOf('text'), ...base, ...box, ...words, background: optional(color) }),
  callout: obj<Of<'callout'>>({ t: oneOf('callout'), ...base, ...box, ...words, tail: pt }),
  step: obj<Of<'step'>>({ t: oneOf('step'), ...base, x: coord, y: coord, r: num(0, 1e5) }),
  stamp: obj<Of<'stamp'>>({ t: oneOf('stamp'), ...base, ...box, kind: oneOf('check', 'cross', 'warning', 'question', 'star', 'cursor') }),
  redact: obj<Of<'redact'>>({ t: oneOf('redact'), ...base, ...box, mode: oneOf('solid', 'pixelate', 'blur'), strength: num(0, 1e5) })
}
const shape: Check<Obj> = (v, at) => {
  const t = (v as Obj | null)?.t
  return typeof t === 'string' && Object.hasOwn(shapes, t) ? shapes[t](v, at) : bad(`${at}.t`, 'un tipo de objeto conocido')
}
export const doc: Check<Doc> = obj<Doc>({ v: oneOf(1), crop: rect, turns: oneOf(0, 1, 2, 3), scale: num(.001, 100), objs: list(shape, 10_000) })

export const mode: Check<CaptureMode> = oneOf('region', 'freehand', 'window', 'monitor', 'fullscreen', 'last-region')
const action: Check<Action> = oneOf('copy', 'save', 'save-as', 'upload', 'pin', 'edit', 'text')
export const request: Check<CaptureRequest> = obj<CaptureRequest>({ intent: oneOf('lite', 'direct', 'text', 'color'), mode, delay: optional(int(0, 60)) })
const meta: Check<CaptureMeta> = obj<CaptureMeta>({ mode, app: str(1000), title: str(4000), scaleFactor: num(.25, 16), region: nullable(rect) })
export const draft: Check<CaptureDraft> = (v, at) => {
  const d = obj<CaptureDraft>({ base: pixels, doc, flat: nullable(pixels), meta })(v, at)
  const { crop } = d.doc
  if (crop.x < -.5 || crop.y < -.5 || crop.x + crop.w > d.base.width + .5 || crop.y + crop.h > d.base.height + .5) return bad(`${at}.doc.crop`, 'un recorte dentro de la imagen')
  return d
}

const hotkeyIds: Record<HotkeyId, true> = { lite: true, full: true, directRegion: true, directWindow: true, directFullscreen: true, lastRegion: true, text: true, color: true }
const hotkey: Check<HotkeyId> = oneOf(...Object.keys(hotkeyIds) as HotkeyId[])

/** Los valores los corrige el almacén de configuración; acá solo se frena lo que no es un objeto simple de tamaño razonable. */
const patch: Check<Parameters<Calls['settings:set']>[0]> = (v, at) => {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return bad(at, 'un objeto')
  let json: string
  try { json = JSON.stringify(v) } catch { return bad(at, 'datos simples') }
  return json.length <= 1 << 20 ? JSON.parse(json) as Parameters<Calls['settings:set']>[0] : bad(at, 'menos datos')
}

type Checks<A extends unknown[]> = { [I in keyof A]: Check<A[I]> }
/** Una entrada por canal y una comprobación por argumento: si falta alguna, no compila. */
export const args: { [K in CallName]: Checks<Parameters<Calls[K]>> } = {
  'app:info': [], 'app:news': [], 'app:look': [], 'app:symbols': [], 'app:menu': [obj<MenuCan>({ save: bool, undo: bool, redo: bool })], 'app:open-external': [str(4000)], 'app:show-file': [str(4000)], 'app:pick-folder': [], 'app:open-full': [], 'app:quit': [], 'app:leaving': [oneOf('checking', 'asking', 'go', 'stay')], 'app:at-risk': [list(id, 10_000)],
  'clipboard:text': [str(5_000_000)], 'clipboard:stamp': [],
  'settings:get': [], 'settings:set': [patch],
  'hotkeys:status': [], 'hotkeys:suspend': [bool], 'hotkeys:set': [hotkey, nullable(str(80))], 'hotkeys:test': [nullable(hotkey)],
  'capture:start': [request],
  'overlay:grab-window': [id, id], 'overlay:painted': [id], 'overlay:cancel': [id], 'overlay:alive': [], 'overlay:focus': [id], 'overlay:all-monitors': [id, bool],
  'overlay:finish': [id, draft, list(action, 10)], 'overlay:restart': [id, request],
  'recognize:pixels': [pixels],
  'capture:get': [id], 'capture:hold': [id], 'capture:close': [id], 'capture:update': [id, doc, nullable(pixels)], 'capture:open-file': [], 'capture:from-clipboard': [],
  'capture:recognize': [id], 'capture:run': [id, action, optional(bool)],
  'history:list': [obj<HistoryQuery>({ text: optional(str(1000)), tag: optional(str(200)), before: optional(num(0, Number.MAX_SAFE_INTEGER)), limit: optional(int(1, 1000)) })],
  'history:tags': [], 'history:tag': [id, list(str(200), 100)], 'history:remove': [list(id, 10_000)], 'history:clear': [], 'history:text': [id],
  'share:hosts': [], 'share:set-key': [id, str(4000)], 'share:has-key': [id], 'share:import': [], 'share:add': [id], 'share:waiting': [], 'share:answer': [bool, num(0, 100_000)],
  'updates:state': [], 'updates:check': [], 'updates:install': [],
  'pin:get': [], 'pin:close': [], 'pin:zoom': [num(.01, 100)], 'pin:opacity': [num(0, 1)], 'pin:copy': [], 'pin:drag': [bool], 'pin:menu': [],
  'toast:get': [], 'toast:close': [], 'toast:fit': [num(0, 2000)], 'toast:act': [oneOf('open', 'folder', 'link', 'edit', 'elsewhere')], 'toast:hold': [bool]
}

export function parseArgs<K extends CallName>(name: K, raw: unknown[]): Parameters<Calls[K]> {
  const checks = args[name] as readonly Check<unknown>[]
  if (raw.length > checks.length) bad(name, `${checks.length} argumentos`)
  return checks.map((c, i) => c(raw[i], `${name}[${i}]`)) as Parameters<Calls[K]>
}
