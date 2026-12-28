// Estado de una captura Lite en este monitor. Las coordenadas son píxeles físicos relativos al monitor, salvo que diga CSS.
import { flushSync } from 'svelte'
import { isPristine, newDoc, type Doc, type Pt, type Rect } from '../../shared/doc'
import type { ColorFormat, Settings } from '../../shared/settings'
import type { Action, CaptureMode, CaptureRequest, OverlayBegin, Pixels, Recognition, WindowInfo } from '../../shared/types'
import { call, hideTooltip } from '../common'
import { boxOf, clampCrop } from '../editor/geometry'
import { trimToCrop } from '../editor/scene'
import type { Stage } from '../editor/stage'
import { formatColor } from './color'
import { Frozen } from './frozen'
import { Link, type Choice, type Message, type PickMode } from './link'
import { clampPt, isUncovered, ownerOf, partialNote, slide, span, topAt, visiblePart, windowAt, type Size } from './pick'
import { colorAt, copy, cutShape, paste } from './pixels'
import { placeLoose } from './place'
import { paintShade, type Shade } from './shade'

/** Lo elegido, listo para editar o entregar. */
export interface Shot {
  base: Pixels
  /** Posición de `base` en el monitor. */
  origin: Pt
  /** No está en su lugar de la pantalla: se muestra en un panel centrado. */
  loose: boolean
  /** El recorte se puede seguir ajustando sobre la pantalla. */
  adjustable: boolean
  win: WindowInfo | null
}
interface Drag { from: Pt; moved: boolean }
export type Reading = { s: 'loading' } | { s: 'done'; found: Recognition } | { s: 'error'; message: string }

const COPIED_MS = 650
/** Para descartar lo dibujado hay que pedirlo dos veces seguidas. */
const ARMED_MS = 4000

export const reason = (e: unknown): string => e instanceof Error ? e.message : String(e)

class Lite {
  settings = $state.raw<Settings | null>(null)
  begin = $state.raw<OverlayBegin | null>(null)
  choice = $state.raw<Choice>({ mode: 'region', purpose: 'capture', pointer: false, format: 'hex' })
  /** Punto señalado; null si el puntero no está sobre la imagen. */
  at = $state.raw<Pt | null>(null)
  drag = $state.raw<Drag | null>(null)
  target = $state.raw<WindowInfo | null>(null)
  shot = $state.raw<Shot | null>(null)
  crop = $state.raw<Rect>({ x: 0, y: 0, w: 1, h: 1 })
  reading = $state.raw<Reading | null>(null)
  /** Acción en curso: la interfaz no acepta otra. */
  busy = $state<Action | 'pick' | null>(null)
  problem = $state('')
  armed = $state(false)
  copied = $state('')
  drawn = $state(false)
  /** Se está moviendo o estirando la selección ya hecha. */
  adjusting = $state(false)
  stage = $state.raw<Stage | null>(null)
  view = $state.raw<Size>({ w: innerWidth, h: innerHeight })
  accent = $state('')
  private shape = $state.raw<Path2D | null>(null)
  private others = $state.raw({ drag: false, edit: false, locked: false, last: false })

  private frozen!: Frozen
  private shadeCtx!: CanvasRenderingContext2D
  private mode: CaptureMode = 'region'
  private trail: Pt[] = []
  private pending: Pt | null = null
  private sliding = false
  private timer = 0
  private readonly link = new Link(m => this.heard(m))

  // ───── Lo que ven los componentes ─────

  /** Píxeles físicos por píxel CSS. */
  get k(): number { return devicePixelRatio }
  get size(): Size { return { w: this.begin?.bounds.w ?? 1, h: this.begin?.bounds.h ?? 1 } }
  get frame(): HTMLCanvasElement { return this.frozen.canvas }
  get editing(): boolean { return this.shot !== null && this.begin?.intent !== 'direct' }
  /** Al cerrar queda en el historial. */
  get keeps(): boolean { return this.drawn && this.settings?.history.enabled === true }
  get hasLast(): boolean { return this.begin?.lastRegion != null || this.others.last }
  /** Una sola barra, en el monitor donde estaba el puntero. */
  get showBar(): boolean {
    const b = this.begin
    return b !== null && b.active && b.intent !== 'direct' && !this.shot && !this.drag && !this.busy && !this.others.drag && !this.others.edit
  }
  get region(): Rect | null { return this.drag?.moved && this.choice.mode === 'region' && this.at ? span(this.drag.from, this.at) : null }
  /** Lo elegido, en píxeles CSS de la pantalla. */
  get onScreen(): Rect | null {
    const { shot, crop, k } = this
    if (!shot) return null
    if (shot.loose) return placeLoose(crop, this.view, k)
    return { x: (shot.origin.x + crop.x) / k, y: (shot.origin.y + crop.y) / k, w: crop.w / k, h: crop.h / k }
  }
  get showLoupe(): boolean {
    if (!this.begin || !this.at || this.shot || this.busy) return false
    const { mode, purpose } = this.choice
    return purpose === 'color' || (mode === 'region' || mode === 'freehand') && this.settings?.capture.magnifier !== false
  }
  colorAt(p: Pt): { r: number; g: number; b: number } { return this.frozen.px ? colorAt(this.frozen.px, p) : { r: 0, g: 0, b: 0 } }

  get shade(): Shade {
    const { choice: { mode, purpose }, at, drag, target, shot, crop, size } = this, none = { hole: null, shape: null, hint: null, cross: null, deep: false }
    if (shot?.loose) return { ...none, deep: true }
    if (shot) return this.shape ? { ...none, shape: this.shape } : { ...none, hole: { ...crop, x: shot.origin.x + crop.x, y: shot.origin.y + crop.y } }
    if (purpose === 'color') return { ...none, hole: { x: 0, y: 0, ...size } }
    if (mode === 'monitor') return { ...none, hole: at && { x: 0, y: 0, ...size } }
    if (mode === 'window') return { ...none, hole: target && visiblePart(target.bounds, size) }
    const cross = mode === 'region' && this.settings?.capture.crosshair ? at : null
    if (mode === 'freehand') return { ...none, shape: this.shape }
    return { ...none, hole: this.region, hint: drag?.moved || !target ? null : visiblePart(target.bounds, size), cross }
  }

  // ───── Sesión ─────

  attach(frozen: HTMLCanvasElement, shade: HTMLCanvasElement): void {
    this.frozen = new Frozen(frozen)
    this.shadeCtx = shade.getContext('2d')!
    this.lookChanged()
  }
  lookChanged(): void { this.accent = getComputedStyle(document.documentElement).getPropertyValue('--accent-fill').trim() }

  start(b: OverlayBegin): void {
    this.reset()
    const direct: Partial<Record<CaptureMode, PickMode>> = { freehand: 'freehand', window: 'window', monitor: 'monitor' }
    const purpose = b.intent === 'text' || b.intent === 'color' ? b.intent : 'capture'
    this.choice = { mode: direct[b.mode] ?? 'region', purpose, pointer: b.includeCursor, format: this.settings?.capture.colorFormat ?? 'hex' }
    // Primero se pinta y se avisa: la interfaz se arma mientras main descubre la ventana
    this.frozen.show(b.frame, b.cursor, b.includeCursor && purpose !== 'color')
    const { canvas } = this.shadeCtx
    canvas.width = b.frame.width
    canvas.height = b.frame.height
    canvas.style.width = `${b.frame.width / this.k}px`
    canvas.style.height = `${b.frame.height / this.k}px`
    this.begin = b
    this.view = { w: b.frame.width / this.k, h: b.frame.height / this.k }
    this.paint()
    call('overlay:painted', b.session).catch(e => console.error('Main no recibió el aviso de pintado.', e))
    this.link.join(b.session)
    this.link.say({ t: 'hello', hasLast: b.lastRegion !== null, ask: true })
    if (b.mode === 'last-region' && b.lastRegion) this.takeLast()
    else if (b.active && (b.mode === 'fullscreen' || b.mode === 'monitor' && b.monitors === 1)) void this.takeAll()
  }

  paint(): void { if (this.begin) paintShade(this.shadeCtx, this.shade) }

  end(session: string): void {
    if (this.begin?.session !== session) return
    this.reset()
    // Los nodos con partes de la captura se van ahora, antes de que main oculte la ventana
    flushSync()
  }

  private reset(): void {
    clearTimeout(this.timer)
    hideTooltip()
    this.link.join('')
    this.begin = this.at = this.drag = this.target = this.shot = this.reading = this.busy = this.shape = this.pending = null
    this.problem = this.copied = ''
    this.armed = this.drawn = this.adjusting = this.sliding = false
    this.trail = []
    this.others = { drag: false, edit: false, locked: false, last: false }
    this.frozen.clear()
    this.shadeCtx.canvas.width = this.shadeCtx.canvas.height = 1
  }

  cancel(): void {
    const id = this.begin?.session
    if (id) call('overlay:cancel', id).catch(e => { this.problem = reason(e) })
  }

  restart(delay: number): void {
    const { begin: b, choice } = this
    if (!b || this.busy) return
    const req: CaptureRequest = { intent: choice.purpose === 'text' ? 'text' : 'lite', mode: choice.mode, delay }
    call('overlay:restart', b.session, req).catch(e => { if (this.begin === b) this.problem = reason(e) })
  }

  private heard(m: Message): void {
    switch (m.t) {
      case 'hello':
        if (m.hasLast) this.others = { ...this.others, last: true }
        if (m.ask) this.link.say({ t: 'hello', hasLast: this.begin?.lastRegion != null, ask: false })
        break
      case 'choice':
        this.choice = m.choice
        this.showPointer()
        break
      case 'drag':
        this.others = { ...this.others, drag: m.on }
        if (m.on) { this.at = this.target = null; if (this.shot) this.leaveShot() }
        break
      case 'edit':
        this.others = { ...this.others, edit: m.on, locked: m.locked }
        if (m.on) this.at = this.target = null
        break
      case 'take-last': this.takeLast(); break
      case 'back': if (this.shot) this.back(); break
    }
  }

  // ───── Barra ─────

  choose(patch: Partial<Choice>): void {
    this.problem = ''
    this.choice = { ...this.choice, ...patch }
    if (patch.format) this.remember({ colorFormat: patch.format })
    this.showPointer()
    this.link.say({ t: 'choice', choice: this.choice })
    this.aim(this.at)
    // Las teclas vuelven a la imagen
    if (document.activeElement instanceof HTMLElement && !patch.format) document.activeElement.blur()
  }
  setMode(mode: PickMode): void {
    this.choose({ mode, ...(this.choice.purpose === 'color' ? { purpose: 'capture' } : {}) })
    if (mode === 'monitor' && this.begin?.monitors === 1) void this.takeAll()
  }
  setPointer(on: boolean): void {
    this.choose({ pointer: on })
    this.remember({ includeCursor: on })
  }
  private remember(capture: { includeCursor: boolean } | { colorFormat: ColorFormat }): void {
    call('settings:set', { capture }).catch(e => { this.problem = reason(e) })
  }
  private showPointer(): void { this.frozen.setPointer(this.choice.pointer && this.choice.purpose !== 'color') }

  // ───── Elegir ─────

  private aim(p: Pt | null): void {
    this.at = p
    const { mode, purpose } = this.choice
    this.target = p && this.begin && !this.shot && purpose !== 'color' && (mode === 'window' || mode === 'region') ? windowAt(this.begin.windows, p) : null
  }

  down(p: Pt): void {
    if (!this.begin || this.busy || this.reading || this.others.locked) return
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    if (this.shot) { if (!this.drawn) this.pending = p; return }
    if (this.choice.purpose === 'color') { this.at = clampPt(p, this.size); void this.copyColor(); return }
    this.press(clampPt(p, this.size))
  }
  private press(p: Pt): void {
    this.problem = ''
    this.aim(p)
    this.drag = { from: p, moved: false }
    this.trail = [p]
    this.link.say({ t: 'drag', on: true })
  }

  move(p: Pt): void {
    if (!this.begin || this.busy || this.others.locked) return
    const to = clampPt(p, this.size)
    if (this.pending) {
      if (!this.far(this.pending, to)) return
      const from = this.pending
      this.leaveShot()
      this.press(from)
    }
    if (!this.shot) this.moveTo(to)
  }
  private far(a: Pt, b: Pt): boolean { return Math.hypot(a.x - b.x, a.y - b.y) > 4 * this.k }

  private moveTo(p: Pt): void {
    const { drag, at } = this
    if (!drag) { this.aim(p); return }
    if (this.sliding && at && this.choice.mode === 'region') {
      const [from, to] = slide(drag.from, at, { x: p.x - at.x, y: p.y - at.y }, this.size)
      this.drag = { from, moved: true }
      this.at = to
      return
    }
    this.at = p
    if (!drag.moved && this.far(drag.from, p)) this.drag = { ...drag, moved: true }
    if (this.choice.mode === 'freehand') {
      this.trail.push(p)
      this.shape = this.outline()
    }
    if (this.choice.mode === 'window') this.target = windowAt(this.begin!.windows, p)
  }
  private outline(closed = false): Path2D {
    const path = new Path2D()
    for (const q of this.trail) path.lineTo(q.x + .5, q.y + .5)
    if (closed) path.closePath()
    return path
  }

  up(): void {
    this.pending = null
    const { drag, at } = this
    if (!drag || !at) return
    this.drag = null
    this.link.say({ t: 'drag', on: false })
    const { mode } = this.choice
    if (mode === 'monitor') void this.takeAll('monitor')
    else if (mode === 'window' || mode === 'region' && !drag.moved) { if (this.target) void this.takeWindow(this.target) }
    else if (mode === 'region') this.takeRegion(span(drag.from, at), 'region')
    else this.takeShape()
  }
  leave(): void { if (!this.drag) { this.at = null; this.target = null } }

  /** Con Espacio apretado el arrastre mueve la selección entera. */
  slide(on: boolean): void { this.sliding = on }

  /** Flechas: mueven el punto señalado, también en medio de un arrastre. */
  nudge(d: Pt): void {
    const p = this.at ?? this.rest()
    this.moveTo(clampPt({ x: p.x + d.x, y: p.y + d.y }, this.size))
  }
  private rest(): Pt {
    const c = this.begin?.cursor
    return c ? { x: c.x, y: c.y } : { x: this.size.w >> 1, y: this.size.h >> 1 }
  }
  /** Recorre las ventanas con el teclado, incluso las que otra tapa. */
  cycle(step: 1 | -1): void {
    const list = this.begin?.windows.filter(w => !w.own) ?? [], i = this.target ? list.indexOf(this.target) : -1
    if (list.length) this.target = list[i < 0 ? (step > 0 ? 0 : list.length - 1) : (i + step + list.length) % list.length]!
  }
  /** Enter: marca la primera esquina, la segunda, o confirma lo resaltado. */
  confirm(): void {
    if (this.busy || this.others.edit) return
    const { mode, purpose } = this.choice
    if (purpose === 'color') { if (this.at) void this.copyColor() }
    else if (mode === 'monitor') void this.takeAll('monitor')
    else if (mode === 'window') { if (this.target) void this.takeWindow(this.target) }
    else if (this.drag) { this.drag = { ...this.drag, moved: true }; this.up() }
    else if (mode === 'region') this.press(this.at ?? this.rest())
  }

  private takeRegion(r: Rect, mode: CaptureMode): void {
    this.mode = mode
    this.enter({ base: this.frozen.px!, origin: { x: 0, y: 0 }, loose: false, adjustable: true, win: ownerOf(this.begin!.windows, r) }, r)
  }

  private takeShape(): void {
    const { w, h } = this.size, b = boxOf(this.trail), box = clampCrop({ ...b, w: b.w + 1, h: b.h + 1 }, w, h)
    if (this.trail.length < 3 || box.w < 4 || box.h < 4) { this.shape = null; return }
    this.shape = this.outline(true)
    this.mode = 'freehand'
    try {
      const base = cutShape(this.frozen.px!, this.shape, box)
      this.enter({ base, origin: { x: box.x, y: box.y }, loose: false, adjustable: false, win: ownerOf(this.begin!.windows, box) }, { x: 0, y: 0, w: box.w, h: box.h })
    } catch (e) {
      this.shape = null
      this.problem = reason(e)
    }
  }

  private takeLast(): void {
    const r = this.begin?.lastRegion
    if (r && !this.shot && !this.busy) this.takeRegion(clampCrop(r, this.size.w, this.size.h), 'last-region')
  }
  last(): void { if (this.begin?.lastRegion) this.takeLast(); else this.link.say({ t: 'take-last' }) }

  /** Este monitor entero o, si hay varios y se pide pantalla completa, todos juntos. */
  async takeAll(mode: 'monitor' | 'fullscreen' = 'fullscreen'): Promise<void> {
    const b = this.begin, px = this.frozen.px
    if (!b || !px || this.busy) return
    this.mode = b.monitors > 1 ? mode : 'monitor'
    const win = b.windows.find(w => !w.own) ?? null
    if (this.mode === 'monitor') {
      this.enter({ base: px, origin: { x: 0, y: 0 }, loose: false, adjustable: true, win }, { x: 0, y: 0, ...this.size })
      return
    }
    const base = await this.fetch(() => call('overlay:all-monitors', b.session, this.choice.pointer))
    if (base) this.enter({ base, origin: { x: 0, y: 0 }, loose: true, adjustable: false, win }, { x: 0, y: 0, w: base.width, h: base.height })
  }

  async takeWindow(win: WindowInfo): Promise<void> {
    const b = this.begin, px = this.frozen.px, seen = visiblePart(win.bounds, this.size)
    if (!b || !px || !seen || this.busy) return
    const origin = { x: 0, y: 0 }
    let partial = ''
    // Solo hace falta pedirla de nuevo si algo la tapa o se sale del monitor
    if (!isUncovered(win, b.windows, this.size)) {
      const got = await this.fetch(() => call('overlay:grab-window', b.session, win.id))
      if (this.begin !== b) return
      if (got) {
        const { x, y, w, h } = win.bounds, c = b.cursor
        const placed = got.width === w && got.height === h && seen.w === w && seen.h === h
        const base = placed ? copy(px) : got, at = placed ? origin : { x, y }
        if (placed) paste(base, got, x, y)
        if (this.choice.pointer && c && topAt(b.windows, { x: c.x, y: c.y }) === win) paste(base, c, c.x - at.x, c.y - at.y)
        this.mode = 'window'
        this.enter({ base, origin, loose: !placed, adjustable: placed, win }, placed ? seen : { x: 0, y: 0, w: got.width, h: got.height })
        return
      }
      partial = this.problem || partialNote(win, b.windows)
    }
    this.mode = 'window'
    this.enter({ base: px, origin, loose: false, adjustable: true, win }, seen)
    this.problem = partial
  }

  /** Pide una imagen a main con la interfaz en pausa. Un fallo se avisa y se sigue eligiendo. */
  private async fetch(ask: () => Promise<Pixels | null>): Promise<Pixels | null> {
    const b = this.begin
    this.busy = 'pick'
    try { return await ask() } catch (e) {
      if (this.begin === b) this.problem = reason(e)
      return null
    } finally { if (this.begin === b) this.busy = null }
  }

  async copyColor(): Promise<void> {
    const b = this.begin
    if (!this.at || this.copied) return
    const text = formatColor(this.colorAt(this.at), this.choice.format)
    try {
      await call('clipboard:text', text)
      if (this.begin !== b) return
      this.copied = text
      this.timer = window.setTimeout(() => { if (this.begin === b) this.cancel() }, COPIED_MS)
    } catch (e) { if (this.begin === b) this.problem = `No se pudo copiar el color. ${reason(e)}` }
  }

  // ───── Editar y entregar ─────

  private enter(shot: Shot, crop: Rect): void {
    this.crop = crop
    this.shot = shot
    this.at = this.target = null
    this.drawn = this.armed = false
    this.link.say({ t: 'edit', on: true, locked: false })
    // «Última región» puede caer en un monitor que no tiene el teclado
    if (this.begin && !document.hasFocus()) call('overlay:focus', this.begin.session).catch(console.error)
    if (this.begin?.intent === 'direct') void this.finishDirect()
    else if (this.choice.purpose === 'text') void this.read()
  }
  private leaveShot(): void {
    this.shot = this.reading = this.shape = this.pending = null
    this.drawn = this.armed = this.adjusting = false
    this.link.say({ t: 'edit', on: false, locked: false })
  }

  setCrop(r: Rect): void {
    const { shot } = this
    if (!shot) return
    this.crop = clampCrop(r, shot.base.width, shot.base.height)
    this.mode = 'region'
    this.stage?.setRegion(this.crop)
  }
  docChanged(doc: Doc): void {
    const drawn = doc.objs.length > 0
    this.armed = false
    if (drawn === this.drawn) return
    this.drawn = drawn
    this.link.say({ t: 'edit', on: true, locked: drawn })
  }

  /** Solo la zona elegida: nada de lo que quedó afuera sale de esta página. */
  private output(): { base: Pixels; doc: Doc; flat: Pixels | null } {
    const { shot, stage } = this
    if (!shot) throw new Error('No hay nada elegido para capturar.')
    stage?.settle()
    const drawn = stage !== null && stage.doc.objs.length > 0
    const flat = drawn ? stage.result().flat : null
    const { base, doc } = trimToCrop(shot.base, { ...(stage?.doc ?? newDoc(shot.base.width, shot.base.height)), crop: this.crop })
    return { base, doc, flat: isPristine(doc, base.width, base.height) ? null : flat }
  }

  async finish(actions: Action[]): Promise<void> {
    const b = this.begin, { shot, crop, mode } = this
    if (!b || !shot || this.busy) return
    this.busy = actions[0] ?? 'pick'
    this.problem = ''
    this.armed = false
    try {
      const region = mode === 'region' || mode === 'last-region' ? { ...crop, x: b.bounds.x + shot.origin.x + crop.x, y: b.bounds.y + shot.origin.y + crop.y } : null
      const meta = { mode, app: shot.win?.app ?? '', title: shot.win?.title ?? '', scaleFactor: b.scaleFactor, region }
      await call('overlay:finish', b.session, { ...this.output(), meta }, actions)
    } catch (e) {
      if (this.begin !== b) { console.error(e); return } // la capa ya se cerró: main avisa por su cuenta
      this.problem = reason(e)
      this.busy = null
    }
  }
  /** Copiar, y además guardar si así está configurado. */
  copy(): void { void this.finish(this.settings?.liteAutoSave ? ['copy', 'save'] : ['copy']) }

  private async finishDirect(): Promise<void> {
    const b = this.begin
    try { this.settings ??= await call('settings:get') } catch (e) { this.problem = reason(e); return }
    if (this.begin === b) await this.finish(this.settings.direct)
  }

  /** Cierra esta captura y abre la interfaz Completa. */
  openFull(): void {
    if (this.begin && !this.busy) call('app:open-full').catch(e => { this.problem = reason(e) })
  }

  async read(): Promise<void> {
    const b = this.begin
    if (this.busy) return
    const mine: Reading = { s: 'loading' }
    this.reading = mine
    const settle = (r: Reading): void => { if (this.begin === b && this.reading === mine) this.reading = r }
    try {
      const { base, flat } = this.output()
      settle({ s: 'done', found: await call('recognize:pixels', flat ?? base) })
    } catch (e) { settle({ s: 'error', message: reason(e) }) }
  }

  /** Cierra antes de abrir: si no, la pantalla congelada taparía el navegador. */
  async openLink(url: string): Promise<void> {
    const id = this.begin?.session
    if (!id) return
    await call('overlay:cancel', id)
    // Sin capa a la vista, si el enlace no abre lo avisa main
    await call('app:open-external', url).catch(e => console.error(e))
  }

  /** Esc o clic derecho: suelta lo más reciente y, si no queda nada, cierra. */
  back(): void {
    if (this.busy || !this.begin) return
    // Lo que hay que soltar está en el otro monitor: cerrar desde acá se llevaría lo dibujado sin avisar
    if (this.others.edit && !this.shot) { this.link.say({ t: 'back' }); return }
    this.problem = ''
    if (this.drag) {
      this.drag = this.shape = null
      this.sliding = false
      this.link.say({ t: 'drag', on: false })
      this.aim(this.at)
    } else if (this.reading && this.begin.intent === 'lite' && this.choice.purpose !== 'text') this.reading = null
    // Con una herramienta elegida, Esc la suelta y vuelven los tiradores: lo marcado no se pierde
    else if (this.shot && !this.drawn && this.stage && this.stage.tool !== 'select') this.stage.setTool('select')
    else if (this.shot) this.discard(() => this.leaveShot())
    else if (this.begin.intent === 'lite' && this.choice.purpose !== 'capture') this.choose({ purpose: 'capture' })
    else this.cancel()
  }
  /** La X no descarta lo dibujado si hay un historial donde dejarlo. Para descartarlo está Esc. */
  close(): void {
    if (this.busy) return
    this.stage?.settle()
    if (this.keeps) void this.finish([])
    else this.discard(() => this.cancel())
  }
  private discard(go: () => void): void {
    // Un texto a medio escribir también cuenta como dibujado
    this.stage?.settle()
    if (!this.drawn || this.armed) { go(); return }
    this.armed = true
    clearTimeout(this.timer)
    this.timer = window.setTimeout(() => { this.armed = false }, ARMED_MS)
  }
}

export const lite = new Lite()
