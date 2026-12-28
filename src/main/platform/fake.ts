// Escritorio sintético y determinista para pruebas: nunca lee la pantalla real.
import { screen, type Display } from 'electron'
import type { Rect } from '../../shared/doc'
import type { CursorPatch, Pixels, WindowInfo } from '../../shared/types'
import { toDip } from './dip'
import { allocPixels, intersect, paste } from './pixels'
import type { CapturePlatform } from '../contracts'

type Rgb = readonly [number, number, number]
interface FakeWindow extends WindowInfo { bar: Rgb; body: Rgb; text: string[]; qr?: boolean; protected?: boolean }

const INK: Rgb = [24, 24, 28]
const WHITE: Rgb = [255, 255, 255]

// Tipografía de 5 x 7: siete filas por letra, cada una un dígito en base 32
const FONT: Record<string, string> = {
  A: 'ehhvhhh', B: 'uhhuhhu', C: 'ehggghe', D: 'uhhhhhu', E: 'vgguggv', F: 'vgguggg', G: 'ehgnhhf', H: 'hhhvhhh', I: 'e44444e',
  J: '72222ic', K: 'hikokih', L: 'ggggggv', M: 'hrllhhh', N: 'hpljhhh', O: 'ehhhhhe', P: 'uhhuggg', Q: 'ehhhlid', R: 'uhhukih',
  S: 'fgge11u', T: 'v444444', U: 'hhhhhhe', V: 'hhhhha4', W: 'hhhllrh', X: 'hha4ahh', Y: 'hha4444', Z: 'v1248gv',
  0: 'ehjlphe', 1: '4c4444e', 2: 'eh1248v', 3: 'v2421he', 4: '26aiv22', 5: 'vgu11he', 6: '68guhhe', 7: 'v124888', 8: 'ehhehhe', 9: 'ehhf12c',
  '.': '00000cc', ',': '0000c48', ':': '0cc0cc0', '-': '000v000', '/': '01248g0', $: '4fke5u4', '@': 'eh1dlle'
}

export const FAKE_QR_TEXT = 'https://recortito.test/qr'
// El código QR de FAKE_QR_TEXT, dos filas de módulos por renglón
const QR = [
  '█▀▀▀▀▀█ ▄▀▄▄▀▄█ █ █▀▀▀▀▀█', '█ ███ █ █▄▄▄▀▄ ▄█ █ ███ █', '█ ▀▀▀ █  ▀█   █ ▀ █ ▀▀▀ █', '▀▀▀▀▀▀▀ █▄█ █ ▀ █ ▀▀▀▀▀▀▀',
  '█    ▄▀ ▀▄██▀▀██▀▀▀▄▄███ ', '██▀▀▄█▀ ██ ██ █▀▀██ ▀█ ▀█', '▄▄█ █ ▀ ▄▀▄ ▀ ▄▄█ ▀▄   ▄▀', '█ ▄▄▀▀▀▄▄  █▀▀ ▀ ▄▀█▀█▄▀█',
  '▀ ▀ ▀▀▀ ▄▀▄▀█▀███▀▀▀█ ▀  ', '█▀▀▀▀▀█  ████▀ ▄█ ▀ █  ▄█', '█ ███ █  ▄▀▄ █▄▀▀██▀▀ ▀▄▄', '█ ▀▀▀ █  ▀▀ ▄▀██▄▄ ▄▄▀▀ █',
  '▀▀▀▀▀▀▀ ▀▀ ▀    ▀    ▀  ▀'
]
const QR_SIDE = 25
const qrModule = (x: number, y: number): boolean => {
  const c = QR[y >> 1]?.[x]
  return c === '█' || c === (y & 1 ? '▄' : '▀')
}

function fill(px: Pixels, r: Rect, [cr, cg, cb]: Rgb): void {
  const c = intersect({ x: 0, y: 0, w: px.width, h: px.height }, r)
  if (!c) return
  const p = new Uint32Array(px.data.buffer), v = (0xff000000 | (cb << 16) | (cg << 8) | cr) >>> 0
  for (let y = c.y; y < c.y + c.h; y++) p.fill(v, y * px.width + c.x, y * px.width + c.x + c.w)
}

function text(px: Pixels, s: string, x: number, y: number, k: number, color: Rgb): void {
  for (const ch of s.toUpperCase()) {
    const g = FONT[ch]
    if (g) for (let row = 0; row < 7; row++) {
      const bits = parseInt(g[row]!, 32)
      for (let col = 0; col < 5; col++) if (bits & (16 >> col)) fill(px, { x: x + col * k, y: y + row * k, w: k, h: k }, color)
    }
    x += 6 * k
  }
}

const unit = (d: Rect): number => Math.max(2, Math.round(d.w / 640))

function drawWindow(w: FakeWindow, k: number): Pixels {
  const px = allocPixels(w.bounds.w, w.bounds.h), bar = 14 * k
  fill(px, { x: 0, y: 0, w: px.width, h: px.height }, w.body)
  fill(px, { x: 0, y: 0, w: px.width, h: bar }, w.bar)
  text(px, w.title, 4 * k, Math.round(3.5 * k), k, WHITE)
  w.text.forEach((line, i) => text(px, line, 6 * k, bar + (8 + i * 12) * k, k, INK))
  if (w.qr) {
    const m = Math.max(1, Math.floor(Math.min(px.width, px.height - bar) / (QR_SIDE + 8)))
    const x0 = (px.width - QR_SIDE * m) >> 1, y0 = bar + ((px.height - bar - QR_SIDE * m) >> 1)
    for (let y = 0; y < QR_SIDE; y++) for (let x = 0; x < QR_SIDE; x++) if (qrModule(x, y)) fill(px, { x: x0 + x * m, y: y0 + y * m, w: m, h: m }, INK)
  }
  return px
}

function layout(screens: Rect[]): FakeWindow[] {
  const main = screens[0]!, next = screens[1]
  const at = (d: Rect, x: number, y: number, w: number, h: number): Rect =>
    ({ x: d.x + Math.round(d.w * x), y: d.y + Math.round(d.h * y), w: Math.round(d.w * w), h: Math.round(d.h * h) })
  const list: Omit<FakeWindow, 'z' | 'root'>[] = [
    { id: '101', app: 'Notas', title: 'Notas', bounds: at(main, .06, .1, .4, .46), bar: [0, 103, 192], body: WHITE,
      text: ['REUNION MARTES 10:30', 'TOTAL: $ 1234.50', 'CLAVE: ABC-4821', 'ANA@CORREO.TEST'] },
    { id: '102', app: 'Codigos', title: 'Codigo QR', bounds: at(main, .62, .08, .26, .5), bar: [16, 124, 16], body: WHITE, text: [], qr: true },
    { id: '103', app: 'Planilla', title: 'Planilla', bounds: at(main, .3, .42, .44, .42), bar: [135, 100, 184], body: [240, 236, 248],
      text: ['TAPADA EN PARTE', 'ENERO 100', 'FEBRERO 200', 'MARZO 300'] },
    { id: '104', app: 'Oculta', title: 'Tapada', bounds: at(main, .36, .5, .3, .28), bar: [196, 43, 28], body: [255, 240, 236], text: ['VENTANA TAPADA'] },
    { id: '105', app: 'Video', title: 'Protegida', bounds: at(main, .04, .66, .22, .24), bar: [60, 60, 60], body: [0, 0, 0], text: [], protected: true }
  ]
  if (next) list.push(
    { id: '201', app: 'Puente', title: 'Entre monitores', bounds: { x: next.x - 300, y: next.y + 120, w: 640, h: 320 }, bar: [202, 80, 16], body: [255, 248, 230], text: ['CRUZA DOS MONITORES'] },
    { id: '202', app: 'Segundo', title: 'Segundo monitor', bounds: at(next, .4, .4, .4, .4), bar: [0, 120, 120], body: WHITE, text: ['MONITOR 2'] })
  return list.map((w, z) => ({ ...w, z, root: w.id }))
}

const ARROW = [
  'X', 'XX', 'X.X', 'X..X', 'X...X', 'X....X', 'X.....X', 'X......X', 'X.......X', 'X........X', 'X.........X',
  'X......XXXXX', 'X...X..X', 'X..XX..X', 'X.X  X..X', 'XX   X..X', 'X     X..X', '      X..X', '       XX'
]

/** "1" usa los monitores reales; "1920x1200@1.25,2560x1440@1" inventa esos, uno al lado del otro. */
export function parseLayout(spec: string): { w: number; h: number; scale: number }[] {
  return spec.split(',').flatMap(s => {
    const m = /^\s*(\d{3,5})x(\d{3,5})(?:@(\d(?:\.\d+)?))?\s*$/.exec(s)
    return m ? [{ w: Number(m[1]), h: Number(m[2]), scale: Number(m[3] ?? 1) }] : []
  })
}

function fakeDisplays(spec: string): { displays: Display[]; physical: Map<number, Rect> } {
  const wanted = parseLayout(spec), real = screen.getAllDisplays(), physical = new Map<number, Rect>()
  if (!wanted.length) {
    let x = 0
    for (const d of real) {
      const w = Math.round(d.size.width * d.scaleFactor), h = Math.round(d.size.height * d.scaleFactor)
      physical.set(d.id, { x, y: 0, w, h })
      x += w
    }
    return { displays: real, physical }
  }
  let dip = 0, px = 0
  const displays = wanted.map((m, i) => {
    const bounds = { x: dip, y: 0, width: Math.round(m.w / m.scale), height: Math.round(m.h / m.scale) }
    const id = 9000 + i
    physical.set(id, { x: px, y: 0, w: m.w, h: m.h })
    dip += bounds.width
    px += m.w
    return { ...real[0]!, id, bounds, workArea: { ...bounds, height: bounds.height - 48 }, size: { width: bounds.width, height: bounds.height }, scaleFactor: m.scale, internal: false }
  })
  return { displays, physical }
}

export function createFake(spec: string): CapturePlatform {
  const state = fakeDisplays(spec)
  // Con monitores reales, conectar o quitar uno cambia la lista
  const current = (): typeof state => parseLayout(spec).length ? state : fakeDisplays(spec)
  const rects = (): Rect[] => [...current().physical.values()]
  const windows = (): FakeWindow[] => layout(rects())
  const boundsOf = (d: Display): Rect => {
    const r = current().physical.get(d.id)
    if (!r) throw new Error(`Monitor de prueba desconocido: ${d.id}`)
    return r
  }
  return {
    name: 'fake',
    permission: () => 'granted',
    physicalBounds: boundsOf,
    async grabDisplay(d) {
      const b = boundsOf(d), px = allocPixels(b.w, b.h), p = new Uint32Array(px.data.buffer), k = unit(rects()[0]!)
      for (let y = 0; y < b.h; y++) {
        const t = y / b.h
        const v = (0xff000000 | (Math.round(150 - 60 * t) << 16) | (Math.round(96 + 60 * t) << 8) | 40) >>> 0
        p.fill(v, y * b.w, (y + 1) * b.w)
      }
      text(px, `MONITOR ${current().displays.findIndex(x => x.id === d.id) + 1}`, 8 * k, b.h - 14 * k, k, WHITE)
      for (const w of windows().reverse()) if (intersect(w.bounds, b)) paste(px, drawWindow(w, k), w.bounds.x - b.x, w.bounds.y - b.y)
      return px
    },
    async grabCursor(): Promise<CursorPatch> {
      const main = current().displays[0]!, b = boundsOf(main), at = { x: b.x + (b.w >> 1), y: b.y + (b.h >> 1) }
      const patch = allocPixels(32, 32)
      paste(patch, await this.grabDisplay(main), b.x - at.x, b.y - at.y)
      ARROW.forEach((row, y) => [...row].forEach((c, x) => { if (c !== ' ') fill(patch, { x, y, w: 1, h: 1 }, c === 'X' ? [0, 0, 0] : WHITE) }))
      return { ...patch, ...at }
    },
    listWindows: async () => windows().map(({ id, title, app, bounds, z, root }) => ({ id, title, app, bounds, z, root })),
    async grabWindow(id) {
      const w = windows().find(x => x.id === id)
      return w && !w.protected ? drawWindow(w, unit(rects()[0]!)) : null
    },
    displays: () => current().displays,
    pointerDisplay: () => current().displays[0]!,
    foregroundWindow: () => '101',
    focusWindow() {},
    toDip: r => toDip(r, current().displays, boundsOf)
  }
}
