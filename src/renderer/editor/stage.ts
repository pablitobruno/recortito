import { isPristine, newDoc, type Doc, type Obj, type Pt, type Rect, type Tool } from '../../shared/doc'
import type { Settings } from '../../shared/settings'
import type { Pixels } from '../../shared/types'
import type { BaseImage } from './base'
import { HANDLE, paintChecker, paintCrop, paintFocus, paintFrame, paintHandles, paintMarquee, type ViewHandle } from './chrome'
import { contrast } from './color'
import { bounds, box, clampCrop, dirs, grow, hit, hits, inside, intersect, isCorner, move, outputSize, outward, overlaps, rotateDoc, rotPt, rotRect, undoTurns, union, type Corner, type HandleId, type Mods } from './geometry'
import { cropGesture, drawGesture, handleGesture, marqueeGesture, moveGesture, newId, type Gesture, type GestureHost } from './gestures'
import { History } from './history'
import { handleKey } from './keys'
import { checkSize, draw, flatten, toPixels } from './scene'
import { colorSlot, defaultStyle, restyle, styleOf, type Style } from './style'
import { fitText, isText, naturalWidth, uprightBox, type TextObj } from './text'
import { TextField } from './textField'
import { isTyping, liteTools, objectLabel } from './tools'
import { applyHandle, handleIds } from './transform'
import { Viewport } from './viewport'

export interface StageOptions {
  base: BaseImage
  doc?: Doc | undefined
  /** free: panel con zoom y desplazamiento. fixed: cubre exactamente doc.crop a 1 píxel de imagen = 1 píxel físico. */
  mode?: 'free' | 'fixed'
  tool?: Tool
  style?: Style
  /** Escala del monitor de la captura: agranda trazos y letras nuevos para que se vean del mismo tamaño. */
  scaleFactor?: number
  label?: string
  accent?: string
  /** Falso: la ventana llama a handleKey por su cuenta. */
  keys?: boolean
}

export interface StageEvents {
  /** Documento nuevo después de cada acción terminada, deshacer o rehacer. */
  change: Doc
  selection: readonly Obj[]
  tool: Tool
  history: { canUndo: boolean; canRedo: boolean }
  view: { zoom: number; fit: boolean }
  /** Recorte en curso, sin confirmar; null cuando no hay. */
  crop: Rect | null
  editing: boolean
  style: Style
  /** Para guardar en settings.editor. */
  defaults: Settings['editor']
}

type Editing = { field: TextField; obj: TextObj; before: Doc; isNew: boolean; auto: boolean; limit: number }
type Drag = { g: Gesture; id: number; start: Pt; last: PointerEvent; moved: boolean }

// Vive fuera de la clase para poder pegar en otra captura.
let clipboard: readonly Obj[] = []
let pastes = 0
/** Número que cambia con cada copia hecha en cualquier programa; null si no se sabe. */
let stampOf: (() => Promise<number | null>) | null = null
export const watchClipboard = (fn: () => Promise<number | null>): void => { stampOf = fn }
/** El número al salir de la ventana. */
let left: Promise<number | null> | null = null
// Al volver de otro programa, Ctrl+V tiene que pegar lo que se copió allá. Si no se copió nada, siguen valiendo los objetos
globalThis.addEventListener?.('blur', () => {
  if (!stampOf) clipboard = []
  else if (clipboard.length) left ??= stampOf().catch(() => null)
})
globalThis.addEventListener?.('focus', () => {
  const before = left, held = clipboard
  left = null
  if (!before || !stampOf) return
  const drop = (): void => { if (clipboard === held) clipboard = [] }
  Promise.all([before, stampOf()]).then(([a, b]) => { if (a === null || a !== b) drop() }, drop)
})

const CURSORS: Record<Corner, string> = {
  nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize'
}
const BLEED = 14
const HIT = 6
const midpoint = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })

export class Stage {
  readonly mode: 'free' | 'fixed'
  readonly canvas = document.createElement('canvas')
  private readonly root = document.createElement('div')
  private readonly live = document.createElement('div')
  private readonly ctx: CanvasRenderingContext2D
  private readonly port: Viewport
  private readonly gone = new AbortController()
  private readonly observer: ResizeObserver
  private readonly listeners = new Map<keyof StageEvents, Set<(v: never) => void>>()
  private readonly unit: number
  private readonly host: GestureHost
  private base: BaseImage
  private history: History
  private draft: Doc | null = null
  private picked: readonly string[] = []
  private current: Tool
  private look: Style
  private accent: string
  private drag: Drag | null = null
  private panning: { x: number; y: number; id: number } | null = null
  private space = false
  private readonly touches = new Map<number, Pt>()
  private pinch: { gap: number; mid: Pt } | null = null
  private band: Rect | null = null
  private cropping: Rect | null = null
  private editing: Editing | null = null
  private ring = false
  private frame = 0
  private closed = false

  constructor(private readonly container: HTMLElement, options: StageOptions) {
    const ctx = this.canvas.getContext('2d')
    if (!ctx) throw new Error('No se pudo abrir el editor por falta de memoria gráfica. Cerrá otras ventanas y probá de nuevo.')
    this.ctx = ctx
    this.mode = options.mode ?? 'free'
    this.base = options.base
    this.unit = options.scaleFactor ?? 1
    this.accent = options.accent ?? '#0067c0'
    this.look = options.style ?? defaultStyle()
    this.current = options.tool ?? (this.mode === 'fixed' ? 'arrow' : 'select')
    this.history = new History(this.checkedDoc(options.doc))
    this.port = new Viewport(this.doc.turns, this.doc.crop, this.mode === 'fixed')
    this.host = this.makeHost()
    this.mount(options.label ?? 'Imagen de la captura')
    this.observer = new ResizeObserver(es => this.onResize(es[0]!))
    try { this.observer.observe(this.root, { box: 'device-pixel-content-box' }) } catch { this.observer.observe(this.root) }
    this.listen(options.keys ?? true)
    const r = this.root.getBoundingClientRect()
    this.setSize(Math.round(r.width * devicePixelRatio), Math.round(r.height * devicePixelRatio))
    this.paint()
  }

  // ───── Estado ─────

  /** Documento confirmado, sin lo que esté a medio hacer. */
  get doc(): Doc { return this.history.doc }
  get tool(): Tool { return this.current }
  get zoom(): number { return this.port.view.scale }
  get selection(): readonly Obj[] { return this.shown.objs.filter(o => this.picked.includes(o.id)) }
  get canUndo(): boolean { return this.history.canUndo }
  get canRedo(): boolean { return this.history.canRedo }
  get isEditingText(): boolean { return this.editing !== null }
  get outputSize(): { width: number; height: number } { return outputSize(this.doc) }
  /** Estilo del objeto seleccionado o, si no hay, el que va a usar la herramienta. */
  get style(): Style {
    const [one, more] = this.selection
    if (one && !more) return styleOf(one, this.look, this.unit)
    return this.toolStyle(one?.t ?? this.current)
  }
  /** Con lo que se va a dibujar, sin lo que muestra el objeto elegido. */
  get drawStyle(): Style { return this.look }
  private get shown(): Doc { return this.draft ?? this.doc }

  on<K extends keyof StageEvents>(name: K, fn: (value: StageEvents[K]) => void): () => void {
    const set = this.listeners.get(name) ?? new Set()
    this.listeners.set(name, set)
    set.add(fn as (v: never) => void)
    return () => { set.delete(fn as (v: never) => void) }
  }
  private emit<K extends keyof StageEvents>(name: K, value: StageEvents[K]): void {
    for (const fn of this.listeners.get(name) ?? []) (fn as (v: StageEvents[K]) => void)(value)
  }

  /** Cambia la imagen y el documento, y empieza un historial nuevo. */
  load(base: BaseImage, doc?: Doc): void {
    this.abandon()
    this.base = base
    this.history = new History(this.checkedDoc(doc))
    this.picked = []
    this.reframe()
    this.announceState()
  }

  /** Imagen final. Antes confirma el texto que se esté escribiendo; un recorte sin confirmar se descarta. */
  flatten(): OffscreenCanvas {
    this.settle()
    return flatten(this.base, this.doc)
  }
  /** Lo que pide main: el documento y la imagen aplanada, o null si es igual a la original. */
  result(): { doc: Doc; flat: Pixels | null } {
    this.settle()
    const same = isPristine(this.doc, this.base.width, this.base.height)
    return { doc: this.doc, flat: same ? null : toPixels(flatten(this.base, this.doc)) }
  }
  /** Termina lo que esté a medio hacer. */
  settle(): void {
    this.editing?.field.finish()
    this.stopDrag()
    if (this.cropping) this.cancelCrop()
  }

  destroy(): void {
    if (this.closed) return
    this.closed = true
    // Quien lo usaba ya siguió: el texto que se cierra acá abajo podría caer en la captura siguiente
    this.listeners.clear()
    this.editing?.field.finish()
    this.gone.abort()
    this.observer.disconnect()
    cancelAnimationFrame(this.frame)
    this.root.remove()
    // Suelta la memoria de video ya, sin esperar al recolector.
    this.canvas.width = this.canvas.height = 0
  }

  // ───── Herramientas y estilo ─────

  allows(t: Tool): boolean { return this.mode === 'free' || liteTools.some(v => v.id === t) || t === 'select' }

  setTool(t: Tool): void {
    if (!this.allows(t) || t === this.current) return
    this.settle()
    this.current = t
    if (t !== 'select') this.select([])
    if (t === 'crop') {
      this.cropping = this.doc.crop
      this.reframe()
      this.emit('crop', this.cropping)
    }
    this.root.style.cursor = this.idleCursor()
    this.emit('tool', t)
    this.emit('style', this.style)
    this.invalidate()
  }

  private toolStyle(t: Tool): Style { return { ...this.look, color: this.look.colors[colorSlot(t)] } }

  /** Cambia el estilo de la selección y el de los próximos objetos. Los cambios seguidos cuentan como un solo paso. */
  setStyle(patch: Partial<Style>): void {
    this.editing?.field.finish()
    const chosen = this.selection, kind = chosen[0]?.t ?? this.current, { color, ...rest } = patch
    this.look = { ...this.look, ...rest }
    if (color !== undefined) this.look = { ...this.look, colors: { ...this.look.colors, [colorSlot(kind)]: color } }
    if (chosen.length) {
      const next = new Map(chosen.map(o => [o.id, restyle(o, patch, this.unit, this.doc.turns)]))
      if (chosen.some(o => next.get(o.id) !== o)) {
        this.commit({ ...this.doc, objs: this.doc.objs.map(o => next.get(o.id) ?? o) }, undefined, `estilo ${Object.keys(patch).join()} ${this.picked.join()}`)
      }
    }
    this.emit('style', this.style)
    const { colors, width, size, redact } = this.look
    this.emit('defaults', { color: colors.draw, highlight: colors.highlight, redactColor: colors.redact, width, fontSize: size, redact })
  }

  setAccent(color: string): void {
    this.accent = color
    this.invalidate()
  }

  // ───── Historial ─────

  undo(): void { this.travel(() => this.history.undo()) }
  redo(): void { this.travel(() => this.history.redo()) }
  private travel(step: () => boolean): void {
    // A mitad de un gesto, deshacer es cancelarlo.
    if (this.drag || this.editing || this.cropping) { this.abandon(); return }
    const was = this.doc
    if (!step()) return
    // En Lite el recorte es la región elegida en pantalla y no forma parte de lo que se deshace.
    if (this.mode === 'fixed') this.history.amend({ ...this.doc, crop: was.crop })
    this.picked = this.picked.filter(id => this.doc.objs.some(o => o.id === id))
    this.after(was)
  }

  private commit(next: Doc, select?: readonly string[], merge?: string): void {
    const was = this.doc
    this.draft = null
    this.history.commit(next, merge)
    if (select) this.picked = select
    this.after(was)
  }
  private after(was: Doc): void {
    if (was.crop !== this.doc.crop || was.turns !== this.doc.turns) this.reframe()
    this.emit('change', this.doc)
    this.announceState()
  }
  private announceState(): void {
    this.emit('history', { canUndo: this.canUndo, canRedo: this.canRedo })
    this.emit('selection', this.selection)
    this.emit('style', this.style)
    this.invalidate()
  }

  // ───── Objetos ─────

  private select(ids: readonly string[]): void {
    if (ids.length === this.picked.length && ids.every(id => this.picked.includes(id))) return
    this.picked = ids
    this.history.seal()
    this.emit('selection', this.selection)
    this.emit('style', this.style)
    this.invalidate()
  }
  selectAll(): void {
    if (this.cropping) return
    this.setTool('select')
    this.select(this.doc.objs.map(o => o.id))
    this.say(`${this.picked.length} objetos seleccionados`)
  }

  remove(): boolean {
    if (!this.picked.length || this.drag) return false
    const n = this.picked.length
    this.commit({ ...this.doc, objs: this.doc.objs.filter(o => !this.picked.includes(o.id)) }, [])
    this.say(n === 1 ? 'Objeto eliminado' : `${n} objetos eliminados`)
    return true
  }
  copy(): boolean {
    if (!this.picked.length) return false
    clipboard = this.selection
    pastes = 0
    return true
  }
  cut(): boolean { return this.copy() && this.remove() }
  paste(): boolean {
    if (!clipboard.length || this.cropping) return false
    this.insert(clipboard, ++pastes)
    return true
  }
  duplicate(): boolean {
    if (!this.picked.length) return false
    this.insert(this.selection, 1)
    return true
  }
  private insert(list: readonly Obj[], times: number): void {
    const d = Math.round(16 * this.unit) * times, c = this.doc.crop
    let made = list.map(o => ({ ...move(o, d, d), id: newId() }))
    if (!made.some(o => overlaps(bounds(o), c))) {
      // Viene de otra captura y caería afuera: se centra.
      const b = union(made.map(bounds))
      // Si no entra, se ve desde su esquina
      made = made.map(o => move(o, Math.round(c.x + Math.max(0, (c.w - b.w) / 2) - b.x), Math.round(c.y + Math.max(0, (c.h - b.h) / 2) - b.y)))
    }
    this.commit({ ...this.doc, objs: [...this.doc.objs, ...made] }, made.map(o => o.id))
  }

  reorder(to: 'front' | 'back' | 'forward' | 'backward'): boolean {
    if (!this.picked.length) return false
    const objs = [...this.doc.objs], on = (o: Obj): boolean => this.picked.includes(o.id)
    let next = objs
    if (to === 'front') next = [...objs.filter(o => !on(o)), ...objs.filter(on)]
    else if (to === 'back') next = [...objs.filter(on), ...objs.filter(o => !on(o))]
    else if (to === 'forward') { for (let i = objs.length - 2; i >= 0; i--) if (on(objs[i]!) && !on(objs[i + 1]!)) [objs[i], objs[i + 1]] = [objs[i + 1]!, objs[i]!] }
    else for (let i = 1; i < objs.length; i++) if (on(objs[i]!) && !on(objs[i - 1]!)) [objs[i], objs[i - 1]] = [objs[i - 1]!, objs[i]!]
    if (next.some((o, i) => o !== this.doc.objs[i])) this.commit({ ...this.doc, objs: next })
    return true
  }

  /** Flechas del teclado: mueven la selección o el recorte; con `size`, cambian su tamaño; sin nada elegido, desplazan la vista. */
  nudge(dir: Pt, step: number, size: boolean): boolean {
    const d = rotPt({ x: dir.x * step, y: dir.y * step }, undoTurns(this.doc.turns)), m = { ratio: false, centre: false }
    if (this.cropping) {
      const all = { w: this.base.width, h: this.base.height }
      const from = size ? { x: 0, y: 0 } : { x: this.cropping.x, y: this.cropping.y }
      cropGesture(this.host, this.cropping, size ? 'se' : 'move', from, all, this.doc.turns).move({ x: from.x + d.x, y: from.y + d.y }, m, [])
      return true
    }
    const list = this.selection
    if (!list.length) {
      if (this.mode === 'fixed') return false
      this.port.pan(-dir.x * 40 * this.port.dpr, -dir.y * 40 * this.port.dpr)
      this.moved()
      return true
    }
    const next = new Map(list.map(o => [o.id, size ? applyHandle(o, handleIds(o).includes('b') ? 'b' : 'se', d, m, this.doc.turns) : move(o, d.x, d.y)]))
    this.commit({ ...this.doc, objs: this.doc.objs.map(o => next.get(o.id) ?? o) }, undefined, `flechas ${size} ${this.picked.join()}`)
    return true
  }

  /** Recorre los objetos con Tab. En los extremos devuelve false para que el foco siga su camino. */
  cycle(step: 1 | -1): boolean {
    const { objs } = this.doc
    if (this.cropping || this.current !== 'select' || !objs.length) return false
    const at = objs.findIndex(o => o.id === this.picked[0]), i = at < 0 ? (step > 0 ? 0 : objs.length - 1) : at + step, o = objs[i]
    if (!o) { this.select([]); return false }
    this.select([o.id])
    this.say(`${objectLabel(o.t)}${isText(o) ? `: ${o.text}` : ''}, ${i + 1} de ${objs.length}`)
    return true
  }

  /** Enter: confirma el recorte, edita el texto elegido o crea un objeto en el centro de la vista. */
  enter(): boolean {
    if (this.cropping) { this.confirmCrop(); return true }
    const [one, more] = this.selection
    if (one && !more && isText(one)) { this.editText(one, false); return true }
    if (one || this.current === 'select' || this.current === 'crop') return false
    const v = this.port.rect(this.doc.crop), cx = Math.max(0, v.x) + (Math.min(this.port.width, v.x + v.w) - Math.max(0, v.x)) / 2
    const cy = Math.max(0, v.y) + (Math.min(this.port.height, v.y + v.h) - Math.max(0, v.y)) / 2, r = 60 * this.port.dpr
    const t = this.current, still = t === 'text' || t === 'step' || t === 'stamp' || t === 'callout'
    const a = this.port.toImage({ x: still ? cx : cx - r, y: still ? cy : cy - r / 2 }), b = this.port.toImage({ x: cx + r, y: cy + r / 2 })
    const g = drawGesture(this.host, t, this.toolStyle(t), a)
    if (!still) g.move(b, { ratio: false, centre: false }, [midpoint(a, b), b])
    g.end(!still)
    return true
  }

  /** Escape, de lo más puntual a lo más general. Devuelve false si no había nada que soltar. */
  escape(): boolean {
    if (this.drag) { this.stopDrag(); return true }
    if (this.cropping) { this.cancelCrop(); return true }
    if (this.picked.length) { this.select([]); return true }
    if (this.mode === 'free' && this.current !== 'select') { this.setTool('select'); return true }
    return false
  }

  // ───── Recorte, giro y tamaño ─────

  confirmCrop(): void {
    const r = this.cropping
    if (!r) return
    this.endCrop()
    const c = this.doc.crop
    if (r.x !== c.x || r.y !== c.y || r.w !== c.w || r.h !== c.h) this.commit({ ...this.doc, crop: r })
    this.say(`Recorte aplicado: ${r.w} por ${r.h} píxeles`)
  }
  cancelCrop(): void { if (this.cropping) this.endCrop() }
  /** Vuelve a la imagen completa durante el recorte. */
  resetCrop(): void { if (this.cropping) this.setCropping({ x: 0, y: 0, w: this.base.width, h: this.base.height }) }
  private endCrop(): void {
    this.cropping = null
    if (this.current === 'crop') this.current = 'select'
    this.root.style.cursor = this.idleCursor()
    this.reframe()
    this.emit('crop', null)
    this.emit('tool', this.current)
    this.emit('style', this.style)
  }
  private setCropping(r: Rect): void {
    this.cropping = r
    this.emit('crop', r)
    this.invalidate()
  }
  /** Lite: la región de pantalla cambió. No crea un paso de deshacer. */
  setRegion(crop: Rect): void {
    this.settle()
    this.history.amend({ ...this.doc, crop: clampCrop(crop, this.base.width, this.base.height) })
    this.reframe()
  }

  rotate(by: 1 | -1 = 1): void {
    if (this.mode === 'fixed') return
    this.settle()
    this.commit(rotateDoc(this.doc, by))
    this.say(by > 0 ? 'Imagen girada a la derecha' : 'Imagen girada a la izquierda')
  }

  /** Escala del resultado. Lanza ImageSizeError si no se puede exportar a ese tamaño. */
  setScale(scale: number): void {
    if (!(scale > 0) || scale === this.doc.scale) return
    const next = { ...this.doc, scale }, out = outputSize(next)
    checkSize(out.width, out.height)
    this.commit(next, undefined, 'escala')
  }

  // ───── Vista ─────

  zoomTo(scale: number, at?: Pt): void { this.port.zoom(scale, at); this.moved() }
  zoomBy(factor: number, at?: Pt): void { this.zoomTo(this.zoom * factor, at) }
  zoomToFit(): void { this.port.fit(); this.moved() }
  private moved(): void {
    this.placeField()
    this.emit('view', { zoom: this.zoom, fit: this.port.fitted })
    this.invalidate()
  }
  private get wholeImage(): Rect { return { x: 0, y: 0, w: this.base.width, h: this.base.height } }
  private get area(): Rect { return this.cropping ? this.wholeImage : this.shown.crop }
  private reframe(): void {
    this.port.turns = this.doc.turns
    this.port.area = this.area
    if (this.mode === 'fixed') this.setSize(0, 0)
    else this.port.fit()
    this.moved()
  }
  private setSize(width: number, height: number): void {
    const dpr = devicePixelRatio
    if (this.mode === 'fixed') {
      // El canvas sobresale un poco para que los controles del borde se vean enteros.
      const bleed = Math.ceil(BLEED * dpr), { w, h } = this.area
      width = w + 2 * bleed
      height = h + 2 * bleed
      Object.assign(this.canvas.style, { left: `${-bleed / dpr}px`, top: `${-bleed / dpr}px`, width: `${width / dpr}px`, height: `${height / dpr}px` })
    }
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width
      this.canvas.height = height
    }
    this.port.resize(width, height, dpr)
  }
  private onResize(e: ResizeObserverEntry): void {
    const d = e.devicePixelContentBoxSize?.[0]
    this.setSize(d?.inlineSize ?? Math.round(e.contentRect.width * devicePixelRatio), d?.blockSize ?? Math.round(e.contentRect.height * devicePixelRatio))
    this.moved()
    // Cambiar el tamaño borra el canvas: se repinta en este mismo cuadro para que no parpadee.
    this.paint()
  }

  // ───── Texto ─────

  private editText(o: TextObj, isNew: boolean, auto?: boolean): void {
    const { turns } = this.doc, before = this.doc
    const u = uprightBox(o, turns), room = rotRect(this.doc.crop, turns), pad = o.size
    const limit = o.t === 'callout' ? Math.min(room.w - pad, o.size * 16) : Math.max(o.size * 6, room.x + room.w - u.x)
    const field = new TextField(this.root, o.text, `Texto de ${objectLabel(o.t).toLowerCase()}`, {
      input: text => {
        const e = this.editing
        if (!e) return
        const next = { ...e.obj, text }
        e.obj = this.fitted(next, e.auto, e.limit)
        this.showEdit()
      },
      done: () => this.endText()
    })
    const grows = auto ?? Math.abs(naturalWidth(o) - u.w) < 2
    this.editing = { field, obj: this.fitted(o, grows, limit), before, isNew, auto: grows, limit }
    this.picked = [o.id]
    this.showEdit()
    field.focus(!isNew)
    this.emit('selection', this.selection)
    this.emit('editing', true)
  }
  private fitted(o: TextObj, auto: boolean, limit: number): TextObj {
    const min = o.t === 'callout' ? o.size * 4 : 0
    const width = auto ? Math.max(min, Math.min(limit, naturalWidth(o))) : undefined
    return fitText(o, this.doc.turns, width, o.t === 'callout' ? { x: 0.5, y: 0.5 } : { x: 0, y: 0 }, o.t === 'callout' ? o.size * 2.2 : 0)
  }
  private showEdit(): void {
    const e = this.editing
    if (!e) return
    const { objs } = e.before, known = objs.some(o => o.id === e.obj.id)
    this.draft = { ...e.before, objs: known ? objs.map(o => o.id === e.obj.id ? e.obj : o) : [...objs, e.obj] }
    this.placeField()
    this.invalidate()
  }
  private placeField(): void {
    const e = this.editing
    if (!e) return
    const r = this.port.rect(box(e.obj)), k = this.port.dpr, off = this.mode === 'fixed' ? Math.ceil(BLEED * k) : 0
    e.field.place(e.obj, this.doc.turns, { x: (r.x - off) / k, y: (r.y - off) / k, w: r.w / k, h: r.h / k }, this.zoom / k,
      e.obj.t === 'callout' ? contrast(e.obj.color) : e.obj.color)
  }
  private endText(): void {
    const e = this.editing
    if (!e) return
    this.editing = null
    const old = e.before.objs.find(o => o.id === e.obj.id), next = this.draft
    this.draft = null
    if (!e.obj.text.trim()) {
      if (e.isNew) { this.picked = []; this.announceState() }
      else this.commit({ ...e.before, objs: e.before.objs.filter(o => o !== old) }, [])
    } else if (next && (e.isNew || (old && isText(old) && old.text !== e.obj.text))) this.commit(next, [e.obj.id])
    else this.announceState()
    if (!this.closed) {
      this.emit('editing', false)
      if (document.activeElement === document.body || e.field.owns(document.activeElement)) this.canvas.focus({ preventScroll: true })
    }
  }

  // ───── Puntero ─────

  private makeHost(): GestureHost {
    const stage = this
    return {
      get doc() { return stage.doc },
      get unit() { return stage.unit },
      get grain() { return stage.port.dpr / stage.zoom },
      preview: doc => { stage.draft = doc; stage.invalidate() },
      commit: (doc, ids) => stage.commit(doc, ids),
      select: ids => stage.select(ids),
      click: (p, add) => stage.clickAt(p, add),
      marquee: r => { stage.band = r; stage.invalidate() },
      cropTo: r => stage.setCropping(r),
      editText: (o, isNew, auto) => stage.editText(o, isNew, auto)
    }
  }

  private clickAt(p: Pt, add: boolean): void {
    const o = hit(this.doc, p, HIT * this.host.grain)
    if (!o) { if (!add) this.select([]); return }
    this.select(!add ? [o.id] : this.picked.includes(o.id) ? this.picked.filter(id => id !== o.id) : [...this.picked, o.id])
  }

  /** De un evento a píxeles del canvas, valga lo que valga el zoom de la página. */
  private at(e: { clientX: number; clientY: number }): Pt {
    const r = this.canvas.getBoundingClientRect()
    return { x: (e.clientX - r.left) * (this.canvas.width / r.width), y: (e.clientY - r.top) * (this.canvas.height / r.height) }
  }

  private handles(): ViewHandle[] {
    const k = this.port.dpr
    if (this.cropping) return this.around(this.port.rect(this.cropping), Object.keys(dirs) as Corner[])
    const [o, more] = this.selection
    if (!o || more || this.editing) return []
    if (o.t === 'arrow' || o.t === 'line') return [{ id: 'a', p: this.port.toView(o.a) }, { id: 'b', p: this.port.toView(o.b) }]
    const list = this.around(this.frameOf(o), handleIds(o).filter(isCorner).filter(id => {
      // En objetos chicos los controles del medio taparían a los de las puntas.
      const f = this.frameOf(o), room = 4 * HANDLE * k
      return dirs[id].x === 0 ? f.w > room : dirs[id].y !== 0 || f.h > room
    }))
    if (o.t === 'callout') list.push({ id: 'tail', p: this.port.toView(o.tail) })
    return list
  }
  private around(r: Rect, ids: readonly Corner[]): ViewHandle[] {
    return ids.map(id => ({ id, p: { x: r.x + (r.w * (dirs[id].x + 1)) / 2, y: r.y + (r.h * (dirs[id].y + 1)) / 2 } }))
  }
  /** Marco de selección: un poco por fuera, para no tapar el borde del objeto. */
  private frameOf(o: Obj): Rect {
    const stroke = o.t === 'rect' || o.t === 'ellipse' || o.t === 'pen' || o.t === 'highlight' ? o.width / 2 : 0
    return grow(this.port.rect(grow(box(o), stroke)), (o.t === 'redact' ? 0 : 5) * this.port.dpr)
  }
  private handleAt(p: Pt, coarse: boolean): ViewHandle | undefined {
    const reach = (coarse ? 20 : 11) * this.port.dpr
    let best: ViewHandle | undefined, d = reach
    // Con igual distancia gana la última: la punta del globo va por encima de las esquinas.
    for (const h of this.handles()) {
      const v = Math.hypot(h.p.x - p.x, h.p.y - p.y)
      if (v <= d) { best = h; d = v }
    }
    return best
  }

  private listen(keys: boolean): void {
    const { signal } = this.gone, r = this.root
    r.addEventListener('pointerdown', e => this.down(e), { signal })
    r.addEventListener('pointermove', e => this.motion(e), { signal })
    r.addEventListener('pointerup', e => this.up(e), { signal })
    r.addEventListener('pointercancel', e => { this.touches.delete(e.pointerId); this.pinch = this.panning = null; this.stopDrag() }, { signal })
    r.addEventListener('dblclick', e => this.double(e), { signal })
    r.addEventListener('wheel', e => this.wheel(e), { signal, passive: false })
    // El botón del medio activa el desplazamiento automático de Chromium.
    r.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault() }, { signal })
    this.canvas.addEventListener('focus', () => { this.ring = this.canvas.matches(':focus-visible'); this.invalidate() }, { signal })
    this.canvas.addEventListener('blur', () => { this.ring = false; this.space = false; this.invalidate() }, { signal })
    this.canvas.addEventListener('contextrestored', () => this.invalidate(), { signal })
    // En la fase de burbuja: un menú abierto encima recibe Escape antes que el editor.
    if (keys) document.addEventListener('keydown', e => { if (this.handleKey(e)) e.stopPropagation() }, { signal })
    document.addEventListener('keydown', e => this.modifiers(e, true), { signal, capture: true })
    document.addEventListener('keyup', e => this.modifiers(e, false), { signal, capture: true })
  }

  /** Atajos del editor. Devuelve true, y cancela el evento, si la tecla se usó. */
  handleKey(e: KeyboardEvent): boolean {
    if (e.defaultPrevented || e.isComposing || isTyping(e.target) || !this.root.checkVisibility()) return false
    const t = e.target instanceof Element ? e.target : document.body
    // Las letras y las flechas eligen dentro de la lista
    if (t instanceof HTMLSelectElement && !e.ctrlKey && !e.metaKey && e.key !== 'Delete') return false
    if (t.closest('dialog, [role=dialog], [role=alertdialog], [popover]') && !this.root.contains(t)) return false
    const used = handleKey(this, e, t === document.body || t === document.documentElement || t === this.canvas)
    if (used) e.preventDefault()
    return used
  }

  private modifiers(e: KeyboardEvent, on: boolean): void {
    if (e.key === ' ' && !isTyping(e.target) && (e.target === this.canvas || e.target === document.body) && this.mode === 'free') {
      if (on) e.preventDefault()
      this.space = on
      this.root.style.cursor = this.idleCursor()
    }
    // Shift y Alt cambian el dibujo en curso aunque el puntero esté quieto.
    if ((e.key === 'Shift' || e.key === 'Alt') && this.drag?.moved) {
      if (e.key === 'Alt') e.preventDefault()
      this.drag.g.move(this.port.toImage(this.at(this.drag.last)), { ratio: e.key === 'Shift' ? on : e.shiftKey, centre: e.key === 'Alt' ? on : e.altKey }, [])
    }
  }

  private down(e: PointerEvent): void {
    if (this.editing) {
      if (this.editing.field.owns(e.target)) return
      // Un clic afuera solo termina de escribir.
      e.preventDefault()
      this.editing.field.finish()
      this.canvas.focus({ preventScroll: true })
      return
    }
    this.canvas.focus({ preventScroll: true })
    // El anillo de foco es para quien usa el teclado.
    if (this.ring) { this.ring = false; this.invalidate() }
    e.preventDefault()
    if (e.pointerType === 'touch') {
      this.touches.set(e.pointerId, this.at(e))
      if (this.touches.size === 2 && this.mode === 'free') {
        this.stopDrag()
        const [a, b] = [...this.touches.values()] as [Pt, Pt]
        this.pinch = { gap: Math.hypot(a.x - b.x, a.y - b.y), mid: midpoint(a, b) }
        return
      }
    }
    if (this.drag || this.panning) return
    if (this.mode === 'free' && (e.button === 1 || (e.button === 0 && this.space))) {
      const p = this.at(e)
      this.panning = { ...p, id: e.pointerId }
      this.root.setPointerCapture(e.pointerId)
      this.root.style.cursor = 'grabbing'
      return
    }
    if (e.button !== 0) return
    const v = this.at(e), p = this.port.toImage(v), g = this.begin(v, p, e)
    if (!g) return
    this.root.setPointerCapture(e.pointerId)
    this.drag = { g, id: e.pointerId, start: v, last: e, moved: false }
  }

  private begin(v: Pt, p: Pt, e: PointerEvent): Gesture | null {
    const h = this.handleAt(v, e.pointerType === 'touch')
    if (this.cropping) {
      const c = this.cropping, all = c.w === this.base.width && c.h === this.base.height
      return cropGesture(this.host, c, h ? h.id : !all && inside(p, c) ? 'move' : 'new', p, { w: this.base.width, h: this.base.height }, this.doc.turns)
    }
    const chosen = this.selection, tol = HIT * this.host.grain
    if (h && chosen[0]) return handleGesture(this.host, chosen[0], h.id, p)
    if (this.current === 'select') {
      const o = hit(this.doc, p, tol)
      if (!o) {
        if (!e.shiftKey) this.select([])
        return marqueeGesture(this.host, p, e.shiftKey ? this.picked : [])
      }
      if (e.shiftKey) { this.clickAt(p, true); return this.picked.includes(o.id) ? moveGesture(this.host, this.picked, p, () => {}) : null }
      const held = this.picked.includes(o.id)
      if (!held) this.select([o.id])
      return moveGesture(this.host, this.picked, p, () => this.select([o.id]))
    }
    const top = this.current === 'text' ? hit(this.doc, p, tol) : undefined
    if (top?.t === 'text') return moveGesture(this.host, [top.id], p, () => this.editText(top, false))
    // Recién dibujado sigue elegido, así se puede acomodar sin cambiar de herramienta.
    if (chosen.some(o => hits(o, p, tol))) return moveGesture(this.host, this.picked, p, () => {})
    if (this.current === 'crop') return null
    this.select([])
    return drawGesture(this.host, this.current, this.toolStyle(this.current), p)
  }

  private motion(e: PointerEvent): void {
    const v = this.at(e)
    if (this.touches.has(e.pointerId)) this.touches.set(e.pointerId, v)
    if (this.pinch) {
      const [a, b] = [...this.touches.values()]
      if (!a || !b) return
      const gap = Math.hypot(a.x - b.x, a.y - b.y), mid = midpoint(a, b)
      this.port.pan(mid.x - this.pinch.mid.x, mid.y - this.pinch.mid.y)
      this.zoomTo(this.zoom * (gap / Math.max(1, this.pinch.gap)), mid)
      this.pinch = { gap, mid }
      return
    }
    if (this.panning?.id === e.pointerId) {
      this.port.pan(v.x - this.panning.x, v.y - this.panning.y)
      this.panning = { ...v, id: e.pointerId }
      this.moved()
      return
    }
    const d = this.drag
    if (!d) { this.root.style.cursor = this.cursorAt(v); return }
    if (d.id !== e.pointerId) return
    d.last = e
    d.moved ||= Math.hypot(v.x - d.start.x, v.y - d.start.y) > 3 * this.port.dpr
    if (!d.moved && !d.g.immediate) return
    const all = d.g.immediate ? e.getCoalescedEvents() : [], m: Mods = { ratio: e.shiftKey, centre: e.altKey }
    d.g.move(this.port.toImage(v), m, (all.length ? all : [e]).map(c => this.port.toImage(this.at(c))))
  }

  private up(e: PointerEvent): void {
    this.touches.delete(e.pointerId)
    if (this.pinch) { if (this.touches.size < 2) this.pinch = null; return }
    if (this.panning?.id === e.pointerId) {
      this.panning = null
      this.root.style.cursor = this.idleCursor()
      return
    }
    const d = this.drag
    if (!d || d.id !== e.pointerId) return
    this.drag = null
    d.g.end(d.moved)
    this.root.style.cursor = this.cursorAt(this.at(e))
  }

  private double(e: MouseEvent): void {
    if (this.editing) return
    const p = this.port.toImage(this.at(e))
    if (this.cropping) { if (inside(p, this.cropping)) this.confirmCrop(); return }
    const o = hit(this.doc, p, HIT * this.host.grain)
    if (o && isText(o) && (this.current === 'select' || this.picked.includes(o.id))) this.editText(o, false)
  }

  private wheel(e: WheelEvent): void {
    if (this.mode === 'fixed') return
    e.preventDefault()
    const k = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 400 : 1, dx = e.deltaX * k, dy = e.deltaY * k
    // El pellizco del panel táctil llega como rueda con Ctrl y pasos chicos; la rueda del mouse, en saltos de 100.
    if (e.ctrlKey || e.metaKey) this.zoomBy(Math.exp(-Math.max(-28, Math.min(28, dy)) * 0.008), this.at(e))
    else {
      const side = e.shiftKey && !dx, r = this.port.dpr
      this.port.pan(-(side ? dy : dx) * r, side ? 0 : -dy * r)
      this.moved()
    }
  }

  private idleCursor(): string { return this.space ? 'grab' : this.current === 'select' ? 'default' : this.current === 'text' ? 'text' : 'crosshair' }
  private cursorAt(v: Pt): string {
    if (this.space || this.editing) return this.idleCursor()
    const h = this.handleAt(v, false), p = this.port.toImage(v), tol = HIT * this.host.grain
    if (h) return isCorner(h.id) ? CURSORS[h.id] : 'move'
    if (this.cropping) return inside(p, this.cropping) && (this.cropping.w < this.base.width || this.cropping.h < this.base.height) ? 'move' : 'crosshair'
    const over = this.current === 'select' ? hit(this.doc, p, tol) : this.selection.find(o => hits(o, p, tol))
    return over ? 'move' : this.idleCursor()
  }

  private stopDrag(): void {
    if (!this.drag) return
    const { id } = this.drag
    this.drag = null
    this.draft = null
    this.band = null
    if (this.root.hasPointerCapture(id)) this.root.releasePointerCapture(id)
    this.invalidate()
  }
  /** Suelta todo lo que esté a medio hacer sin confirmarlo. */
  private abandon(): void {
    this.stopDrag()
    if (this.editing) {
      const e = this.editing
      e.obj = { ...e.obj, text: e.isNew ? '' : (e.before.objs.find(o => o.id === e.obj.id) as TextObj | undefined)?.text ?? '' }
      e.field.finish()
    }
    this.cancelCrop()
  }

  // ───── Montaje y dibujo ─────

  private checkedDoc(doc: Doc | undefined): Doc {
    const d = doc ?? newDoc(this.base.width, this.base.height)
    return { ...d, crop: clampCrop(d.crop, this.base.width, this.base.height) }
  }

  private mount(label: string): void {
    const { container: c, root, canvas, live } = this
    if (getComputedStyle(c).position === 'static') c.style.position = 'relative'
    Object.assign(root.style, {
      position: 'absolute', inset: '0', overflow: this.mode === 'free' ? 'hidden' : 'visible', touchAction: 'none', userSelect: 'none', cursor: this.idleCursor()
    })
    Object.assign(canvas.style, { position: 'absolute', left: '0', top: '0', width: '100%', height: '100%', display: 'block', outline: 'none', pointerEvents: 'none' })
    canvas.tabIndex = 0
    canvas.setAttribute('role', 'application')
    canvas.setAttribute('aria-roledescription', 'Editor de imagen')
    canvas.setAttribute('aria-label', label)
    Object.assign(live.style, { position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clipPath: 'inset(50%)', whiteSpace: 'nowrap' })
    live.setAttribute('aria-live', 'polite')
    root.append(canvas, live)
    c.append(root)
  }
  private say(text: string): void { this.live.textContent = text }

  private invalidate(): void {
    if (!this.frame && !this.closed) this.frame = requestAnimationFrame(() => this.paint())
  }

  /** Dibuja ya, sin esperar al próximo cuadro. */
  paint(): void {
    cancelAnimationFrame(this.frame)
    this.frame = 0
    const { ctx, port, area, base } = this, doc = this.shown, k = port.dpr
    if (!this.canvas.width || !this.canvas.height) return
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height)
    const image = port.rect(area)
    if (!base.opaque && this.mode === 'free') paintChecker(ctx, image, k)
    draw(ctx, base, doc, port.view, intersect(area, outward(grow(port.visible(), 2))))
    if (this.cropping) paintCrop(ctx, image, port.rect(this.cropping), k)
    else this.paintSelection(doc)
    if (this.band) paintMarquee(ctx, port.rect(this.band), this.accent, k)
    paintHandles(ctx, this.drag && !this.cropping && this.picked.length === 0 ? [] : this.handles(), this.accent, k)
    if (this.ring) paintFocus(ctx, this.mode === 'fixed' ? image : { x: 0, y: 0, w: port.width, h: port.height }, this.accent, k)
  }

  private paintSelection(doc: Doc): void {
    if (this.editing) {
      paintFrame(this.ctx, grow(this.port.rect(box(this.editing.obj)), 3 * this.port.dpr), this.accent, this.port.dpr, true)
      return
    }
    for (const o of doc.objs) {
      if (this.picked.includes(o.id) && ((o.t !== 'arrow' && o.t !== 'line') || this.picked.length > 1)) paintFrame(this.ctx, this.frameOf(o), this.accent, this.port.dpr)
    }
  }
}
