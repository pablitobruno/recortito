import { mount, unmount } from 'svelte'
import * as scene from '../../../src/renderer/editor/scene'
import * as text from '../../../src/renderer/editor/text'
import { defaultStyle } from '../../../src/renderer/editor/style'
import { Stage, watchClipboard, type StageOptions } from '../../../src/renderer/editor/stage'
import Editor from '../../../src/renderer/editor/Editor.svelte'
import { newDoc, type Doc } from '../../../src/shared/doc'
import type { Pixels } from '../../../src/shared/types'

/** Pantalla sintética: ventana, renglones de texto, zona oscura y degradé. Nunca una captura real. */
const synthetic = (w: number, h: number): Pixels => {
  const c = new OffscreenCanvas(w, h), x = c.getContext('2d', { willReadFrequently: true })!
  x.fillStyle = '#eef1f6'
  x.fillRect(0, 0, w, h)
  x.fillStyle = '#ffffff'
  x.fillRect(w * 0.04, h * 0.06, w * 0.55, h * 0.88)
  x.fillStyle = '#1f2430'
  x.fillRect(w * 0.62, h * 0.06, w * 0.34, h * 0.5)
  const g = x.createLinearGradient(w * 0.62, 0, w * 0.96, 0)
  g.addColorStop(0, '#2563eb')
  g.addColorStop(1, '#f97316')
  x.fillStyle = g
  x.fillRect(w * 0.62, h * 0.6, w * 0.34, h * 0.34)
  x.font = '15px "Segoe UI", sans-serif'
  for (let y = h * 0.06 + 34, i = 0; y < h * 0.92; y += 26, i++) {
    x.fillStyle = '#30343b'
    x.fillText(`Renglón ${i + 1}: cuenta 4581-${(i * 7919) % 9973} saldo $ ${(i * 1237.5).toFixed(2)}`, w * 0.04 + 24, y)
    if (y < h * 0.54) { x.fillStyle = '#d7dce6'; x.fillText(`const valor${i} = leer("clave-${i}")`, w * 0.62 + 20, y) }
  }
  return scene.toPixels(c)
}
const noise = (w: number, h: number): Pixels => {
  const data = new Uint8Array(w * h * 4)
  let s = 12345
  for (let i = 0; i < data.length; i += 4) for (let k = 0; k < 4; k++) { s = (s * 1103515245 + 12345) & 0x7fffffff; data[i + k] = k === 3 ? 255 : s >> 16 }
  return { width: w, height: h, data }
}

const box = document.getElementById('box')!
let stage: Stage | null = null
const api = {
  scene, text, defaultStyle, newDoc, synthetic, noise, Stage, watchClipboard,
  log: [] as [string, unknown][],
  px: null as Pixels | null,
  get stage(): Stage { return stage! },
  async open(px: Pixels, options: Partial<StageOptions> = {}, size?: { x?: number; y?: number; w: number; h: number }): Promise<void> {
    stage?.destroy()
    api.px = px
    const { x = 0, y = 0, w, h } = size ?? { w: innerWidth, h: innerHeight }
    Object.assign(box.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` })
    api.log = []
    stage = new Stage(box, { base: await scene.fromPixels(px), ...options })
    for (const n of ['change', 'selection', 'tool', 'history', 'crop', 'editing', 'style', 'defaults', 'view'] as const) stage.on(n, v => api.log.push([n, v]))
  },
  close(): void { stage?.destroy(); stage = null },
  /** Píxel de imagen a coordenadas de la página. */
  at(x: number, y: number): { x: number; y: number } {
    const port = (stage as unknown as { port: { toView(p: { x: number; y: number }): { x: number; y: number } } }).port
    const r = stage!.canvas.getBoundingClientRect(), v = port.toView({ x, y }), k = r.width / stage!.canvas.width
    return { x: r.left + v.x * k, y: r.top + v.y * k }
  },
  flat(doc: Doc, from?: Pixels): Promise<Pixels> {
    const px = from ?? api.px!
    return scene.fromPixels(px).then(b => { const r = scene.toPixels(scene.flatten(b, doc)); b.close(); return r })
  },
  mount(props: Record<string, unknown>): () => void {
    const app = mount(Editor, { target: box, props: { pixels: api.px!, ...props } as never })
    return () => { void unmount(app) }
  }
}
export type Harness = typeof api
Object.assign(window, { h: api })
