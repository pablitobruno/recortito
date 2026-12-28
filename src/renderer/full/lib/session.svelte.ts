import { call } from '../../common'
import { isPristine, type Doc, type Obj, type Rect, type Tool } from '../../../shared/doc'
import type { CaptureFull, Recognition } from '../../../shared/types'
import type { Stage } from '../../editor/stage'
import { defaultStyle, type Style } from '../../editor/style'
import { app } from './app.svelte'
import { messageOf } from './errors'
import { attempt, fail, notices, notify } from './notice.svelte'
import { Saver, type SaveState } from './saver'

interface Question {
  title: string; message: string
  /** Seguir y perderlo. */
  button: string
  /** Guarda todo lo que se perdería. Falla si algo no se pudo. */
  save?: () => Promise<void>
  /** El botón que deja todo como está. */
  stay?: string
}

/** La captura abierta en el editor. Vive fuera de la pantalla: cambiar de sección no la toca. */
class Session {
  full = $state.raw<CaptureFull | null>(null)
  opening = $state(false)
  /** Null hasta que la imagen está lista para editar. */
  stage = $state.raw<Stage | null>(null)
  doc = $state.raw<Doc | null>(null)
  tool = $state.raw<Tool>('select')
  /** Lo que muestran los controles: puede ser el estilo del objeto elegido. */
  style = $state.raw<Style>(defaultStyle())
  /** Con lo que se dibuja en la próxima captura que se abra. */
  drawStyle = defaultStyle()
  selection = $state.raw<readonly Obj[]>([])
  steps = $state.raw({ canUndo: false, canRedo: false })
  view = $state.raw({ zoom: 1, fit: true })
  crop = $state.raw<Rect | null>(null)
  save = $state<SaveState>('saved')
  problem = $state('')
  /** Está en el historial. Si no, dejar esta captura la pierde. */
  stored = $state(true)
  /** Está en el historial, pero el disco no aceptó los últimos cambios. */
  late = $state(false)
  /** Pregunta en curso porque al dejar esta captura se perdería algo. */
  leaving = $state.raw<Question & { answer: (discard: boolean) => void } | null>(null)
  /** Las que se iban a abrir y no se abrieron, la primera en llegar primero. Sin historial no hay otra forma de volver a ellas. */
  waiting = $state.raw<readonly string[]>([])

  panel = $state(false)
  reading = $state(false)
  readError = $state('')
  found = $state.raw<Recognition | null>(null)
  /** El texto se leyó antes del último cambio. */
  outdated = $state(false)

  private saver: Saver | null = null
  private pressed = false
  private typing = false
  private turn = 0
  /** Lo último que se copió, se guardó o se subió. */
  private kept: Doc | null = null
  /** El documento con el que arrancó el editor: es una copia, y deshacer todo vuelve a ella. */
  private first: Doc | null = null
  /** Todo lo que se está abriendo. */
  private going: Promise<unknown> = Promise.resolve()
  /** La app se quiere cerrar: hay una sola pregunta, y cuenta todo. */
  private quitting = false

  id = $derived(this.full?.id ?? null)

  /** `quiet` la abre sin mostrar el editor. */
  open(id: string, quiet = false): Promise<boolean> {
    if (!quiet) app.go('editor')
    const job = this.bring(id)
    this.going = Promise.allSettled([this.going, job])
    return job
  }
  private async bring(id: string): Promise<boolean> {
    if (id === this.id) {
      // Otra que se estaba abriendo ya no hace falta
      this.turn++
      this.opening = false
      return true
    }
    const mine = ++this.turn, left = await this.leave()
    // Aunque ya se esté abriendo otra: esta quedaría perdida
    if (left === 'stay') this.waits(id)
    else if (mine !== this.turn) await this.strand(id)
    if (left === 'stay' || mine !== this.turn) return false
    this.opening = true
    try {
      const full = await call('capture:get', id)
      if (!full) this.dismiss([id])
      if (mine === this.turn && !full) throw new Error('Esa captura ya no está disponible. Puede que se haya borrado del historial.')
      // Mientras llegaba se pudo seguir dibujando en la anterior
      const stay = mine === this.turn && left === 'saved' && await this.leave() === 'stay'
      if (mine !== this.turn || stay) {
        // Primero retenerla: suelta del todo, main puede aplanarla u olvidarla
        if (full && (stay || !full.stored && !full.delivered && id !== this.id)) this.waits(id)
        if (full) this.release(id)
        return false
      }
      if (!full) return false
      this.start(full)
      this.dismiss([id])
      return true
    } catch (e) {
      if (mine === this.turn) fail(e)
      return false
    } finally { if (mine === this.turn) this.opening = false }
  }

  /** Otra se le adelantó antes de abrirse. Si no está en ningún lado, espera su turno. */
  private async strand(id: string): Promise<void> {
    try { if ((await call('app:at-risk', [id])).loose.includes(id) && id !== this.id) this.waits(id) } catch (e) { console.error(e); if (id !== this.id) this.waits(id) }
  }
  private waits(id: string): void {
    if (this.waiting.includes(id)) return
    this.waiting = [...this.waiting, id]
    call('capture:hold', id).catch(e => console.error('Main no recibió el pedido de retener una captura.', e))
  }
  /** Main la dejó acá, ya retenida, porque no quedó en ningún otro lado. */
  keep(id: string): void {
    if (id === this.id || this.waiting.includes(id)) this.release(id)
    else this.waiting = [...this.waiting, id]
  }
  /** Ya no esperan para abrirse. */
  dismiss(ids: readonly string[] = this.waiting): void {
    const gone = this.waiting.filter(id => ids.includes(id))
    if (!gone.length) return
    this.waiting = this.waiting.filter(id => !gone.includes(id))
    for (const id of gone) this.release(id)
  }

  private start(full: CaptureFull): void {
    this.reset()
    // La herramienta y el estilo se conservan entre capturas; la primera vez salen de la configuración.
    if (!this.used) this.style = this.drawStyle = defaultStyle(app.settings.editor)
    this.used = true
    this.full = full
    this.doc = full.doc
    this.stored = full.stored
    this.late = full.late === true
    // Lo que ya llegó dibujado, desde Lite, puede no haber salido a ningún lado
    this.kept = full.doc.objs.length && !full.delivered ? null : full.doc
    this.saver = new Saver({
      busy: () => this.pressed || this.typing || this.crop !== null,
      settle: () => this.stage?.settle(),
      take: () => {
        if (!this.stage) throw new Error('El editor todavía no terminó de abrir la captura. Probá de nuevo en un momento.')
        return this.stage.result()
      },
      send: async ({ doc, flat }) => { const ref = await call('capture:update', full.id, doc, flat); if (this.id === full.id) { this.stored = ref.stored; this.late = ref.late === true } },
      onState: (state, e) => {
        this.save = state
        if (e) { console.error(e); this.problem = messageOf(e) } else if (state === 'saved') this.problem = ''
      }
    })
    if (this.panel) void this.read()
  }
  private used = false

  /** Main la retiene entera mientras se edita. */
  private release(id: string): void { call('capture:close', id).catch(e => console.error('Main no recibió el aviso de cierre.', e)) }

  private reset(): void {
    if (this.full) this.release(this.full.id)
    this.saver?.close()
    this.saver = null
    if (this.stage) this.drawStyle = this.stage.drawStyle
    this.stage = null
    this.full = this.doc = this.crop = this.found = this.kept = this.first = null
    this.stored = true
    this.late = false
    this.selection = []
    this.steps = { canUndo: false, canRedo: false }
    this.save = 'saved'
    this.problem = this.readError = ''
    this.typing = this.pressed = this.outdated = this.reading = false
  }

  ready(stage: Stage): void {
    this.stage = stage
    this.first = stage.doc
    this.tool = stage.tool
    this.style = stage.style
    this.view = { zoom: stage.zoom, fit: true }
  }
  changed(doc: Doc): void {
    this.doc = doc === this.first && this.full ? this.full.doc : doc
    this.outdated = this.found !== null
    this.saver?.touch()
  }
  cropping(r: Rect | null): void { this.crop = r; if (!r) this.saver?.poke() }
  editing(on: boolean): void { this.typing = on; if (!on) this.saver?.poke() }
  /** Mientras el botón está apretado hay un trazo en curso. */
  press(on: boolean): void { this.pressed = on; if (!on) this.saver?.poke() }

  get dirty(): boolean { return this.saver?.dirty ?? false }
  /** Deja en main la versión que se ve en pantalla. Falla si no se pudo. */
  async flush(): Promise<void> { await this.saver?.flush() }
  /** `doc` quedó copiado, guardado o subido. */
  delivered(id: string, doc: Doc): void { if (id === this.id) this.kept = doc }
  /** Cambió el historial: main pudo terminar de escribir esta captura, o no poder. */
  async recheck(): Promise<void> {
    const { id } = this
    if (!id || !this.stored) return
    try {
      const risk = await call('app:at-risk', [id])
      if (id !== this.id) return
      if (risk.loose.includes(id)) this.stored = false
      this.late = risk.late.includes(id)
    } catch (e) { console.error(e) }
  }
  retry(): void { void attempt(() => this.flush()) }
  /** La app se está cerrando y no hay tiempo de esperar. */
  last(): void { this.saver?.last() }

  /** Lo que se perdería al dejar esta captura. null = nada. */
  private async loss(): Promise<{ failed: string } | 'loose' | null> {
    try {
      do await this.flush(); while (this.dirty)
    } catch (e) { return { failed: `No se pudieron guardar los últimos cambios de la captura abierta. ${messageOf(e)}` } }
    const { id } = this
    if (!id || this.stored || !this.touched) return null
    // Pudo subirse desde el aviso flotante, sin pasar por esta página
    try { return (await call('app:at-risk', [id])).loose.includes(id) ? 'loose' : null } catch (e) { console.error(e); return 'loose' }
  }
  /** Tiene algo que no se copió, guardó ni subió. */
  private get touched(): boolean {
    const { doc, full } = this
    return doc !== null && full !== null && doc !== this.kept && !isPristine(doc, full.base.width, full.base.height)
  }
  /** stay = se perdería algo y la persona prefirió quedarse. */
  private async leave(): Promise<'saved' | 'discard' | 'stay'> {
    const loss = await this.loss()
    if (!loss) return 'saved'
    if (this.quitting) return 'stay'
    return this.ask(loss === 'loose'
      ? { title: 'Esta captura no está en el historial', message: 'Tiene cambios que no copiaste, guardaste ni subiste. Si seguís, se pierden.', button: 'Descartar captura' }
      : { title: 'Hay cambios sin guardar', message: loss.failed, button: 'Descartar cambios' })
  }
  /** Se está por cerrar la app: false = se perdería algo y la persona prefirió quedarse. `asking` avisa que hay que mostrarle la pregunta. */
  async mayQuit(asking: () => void): Promise<boolean> {
    /** Quedaron en un archivo, o la persona aceptó perderlas. */
    const settled = new Set<string>()
    this.quitting = true
    try {
      // La que se iba a abrir pasa a esperar, y así entra en la cuenta
      this.leaving?.answer(false)
      for (;;) {
        const { going } = this
        await going
        // Igual que al guardar: un recorte a medio ajustar vale
        this.stage?.confirmCrop()
        const risk = await this.risk(settled)
        // Mientras se miraba pudo empezar a abrirse otra
        if (!risk && going !== this.going) continue
        if (!risk) return true
        asking()
        // Irse de Compartir cancelaría la subida por la que se pregunta
        if (risk.editor && !app.waiting) app.go('editor')
        if (await this.ask(risk) === 'stay') return false
        // Mientras se preguntaba pudo llegar otra
        for (const id of risk.ids) settled.add(id)
      }
    } finally { this.quitting = false }
  }
  /** Todo lo que se perdería al cerrar la app, menos lo ya resuelto. null = nada. */
  private async risk(settled: Set<string>): Promise<Question & { ids: string[]; editor: boolean } | null> {
    const id = this.id
    let loss = id && !settled.has(id) ? await this.loss() : null
    const main = await call('app:at-risk', [...(id ? [id] : []), ...this.waiting])
    // Main pudo no lograr escribirla después de abrirla
    if (id && id === this.id && main.loose.includes(id) && !settled.has(id)) {
      this.stored = false
      if (!loss && this.touched) loss = 'loose'
    }
    const failed = loss !== null && loss !== 'loose' ? loss.failed : '', open = loss && id ? [id] : []
    const left = (all: string[], not: string[] = []): string[] => all.filter(x => !settled.has(x) && !open.includes(x) && !not.includes(x))
    const others = left(main.loose, id ? [id] : []), uploads = left(main.uploads, id ? [...others, id] : others), late = left(main.late), ids = [...open, ...others, ...uploads, ...late]
    if (!ids.length) return null
    const some = (n: number, one: string, many: string): string => n === 0 ? '' : n === 1 ? one : many
    const what = [
      failed || loss && 'La captura abierta no está en el historial y tiene cambios que no copiaste, guardaste ni subiste.',
      some(others.length, 'Quedó una captura sin abrir que no está en el historial.', `Quedaron ${others.length} capturas sin abrir que no están en el historial.`),
      some(uploads.length, 'Hay una captura que no está en el historial y todavía no se terminó de subir.', `Hay ${uploads.length} capturas que no están en el historial y todavía no se terminaron de subir.`),
      some(late.length, 'Los últimos cambios de una captura no se pudieron escribir en el historial.', `Los últimos cambios de ${late.length} capturas no se pudieron escribir en el historial.`),
      late.length > 0 && main.exposed && 'Lo que ocultaste sigue a la vista en la copia del historial.'
    ].filter(Boolean).join(' ')
    return {
      ids, editor: open.length + others.length > 0,
      title: 'Hay cambios sin guardar', message: `${what} Si salís ahora, se ${ids.length === 1 && !loss && !late.length ? 'pierde' : 'pierden'}.`, button: 'Salir sin guardar',
      ...(!loss && { stay: 'No salir' }),
      // Si main no recibió los últimos cambios, guardar dejaría una versión vieja
      ...(!failed && { save: async () => {
        // Si una falla, volver a intentar sigue desde ahí
        for (const one of ids.filter(x => !settled.has(x))) {
          const r = await call('capture:run', one, 'save')
          if (!r.ok) throw new Error(r.message ?? 'No se pudo guardar. Probá de nuevo.')
          settled.add(one)
          if (one === this.id && this.doc) this.delivered(one, this.doc)
          this.dismiss([one])
        }
      } })
    }
  }
  private async ask(question: Question): Promise<'discard' | 'stay'> {
    // Llegó otra mientras se preguntaba: la de antes queda esperando
    this.leaving?.answer(false)
    const { promise, resolve: answer } = Promise.withResolvers<boolean>(), mine = { ...question, answer }
    this.leaving = mine
    const discard = await promise
    if (this.leaving === mine) this.leaving = null
    return discard ? 'discard' : 'stay'
  }

  async close(): Promise<void> {
    const mine = ++this.turn
    // Una que se estaba abriendo quedó cancelada
    this.opening = false
    if (await this.leave() !== 'stay' && mine === this.turn) this.reset()
  }
  /** Se borró del historial: no queda dónde guardar. */
  forget(ids: readonly string[] | 'all'): void {
    if (ids !== 'all') this.dismiss(ids)
    // Vaciar el historial no toca la que no está ahí
    else if (!this.stored) return
    if (this.id && (ids === 'all' || ids.includes(this.id))) { this.turn++; this.opening = false; this.reset() }
  }

  async read(): Promise<void> {
    const id = this.id
    if (!id || this.reading) return
    this.panel = this.reading = true
    this.readError = ''
    try {
      // Se lee lo que se ve ahora: lo que se dibuje mientras se guarda ya no entra
      const saved = this.flush(), read = this.doc
      await saved
      const r = await call('capture:recognize', id)
      if (id !== this.id) return
      this.found = r
      this.outdated = this.doc !== read
    } catch (e) {
      console.error(e)
      if (id === this.id) this.readError = messageOf(e)
    } finally { if (id === this.id) this.reading = false }
  }
}

export const session = new Session()

/** Abre lo que devuelva una de las llamadas que crean capturas. */
export async function openNew(from: 'file' | 'clipboard'): Promise<void> {
  notices.settle()
  app.skipWelcome()
  await attempt(async () => {
    const ref = await call(from === 'file' ? 'capture:open-file' : 'capture:from-clipboard')
    if (ref) await session.open(ref.id)
    else if (from === 'clipboard') notify({ kind: 'info', text: 'No hay ninguna imagen en el portapapeles. Copiá una y probá de nuevo.' })
  })
}
