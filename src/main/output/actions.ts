import { existsSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { BrowserWindow, clipboard, dialog } from 'electron'
import type { Actions, CaptureStore, Exporter, Reader, SettingsStore, Shell, Uploader } from '../contracts'
import { DEFAULT_HOST } from '../../shared/settings'
import type { Action, ActionResult, Pixels, Together } from '../../shared/types'
import type { Choice } from '../app/host-choice'
import { formatOf, FORMATS } from './formats'

export interface ActionsOptions {
  store: CaptureStore
  settings: SettingsStore
  exporter: Exporter
  uploader: Uploader
  reader: Pick<Reader, 'read'>
  shell: Shell
  /** Pide elegir un servicio de subida, o completar el elegido. */
  chooseHost(): Promise<Choice>
  /** La deja esperando en el editor de Completa: no está en ningún otro lado. */
  keep(id: string): void
}

/** Después de estas, la imagen queda en algún lado fuera de la app. */
const KEEPS: readonly Action[] = ['copy', 'save', 'save-as', 'upload']

/** Una tanda de acciones sobre la misma captura. */
interface Batch { quiet: boolean; /** Quedó en un archivo. */ saved: boolean; together: Together | null; /** Elegir el servicio aunque haya uno listo. */ elsewhere: boolean; /** El servicio no la recibió. */ refused: boolean; /** Anota que la imagen salió de la app. */ done: (() => void) | null; end(): void }
const batchOf = (quiet: boolean, elsewhere = false, saved = false): Batch => ({ quiet, elsewhere, saved, refused: false, done: null, together: null, end() {} })

const GONE = 'Esta captura ya no está disponible. Puede que se haya borrado del historial.'
const megabytes = (n: number): string => `${(n / 1e6).toLocaleString('es-AR', { maximumFractionDigits: 1 })} MB`

/** "copiada, guardada y fijada" */
const listed = (all: string[]): string => all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} y ${all.at(-1)}`

const DONE: Record<Action, string> = {
  copy: 'copiada', save: 'guardada', 'save-as': 'guardada', upload: 'subida', pin: 'fijada', edit: 'abierta', text: 'leída'
}
const FAILED: Record<Action, string> = {
  copy: 'copiar', save: 'guardar', 'save-as': 'guardar', upload: 'subir', pin: 'fijar', edit: 'abrir', text: 'leer el texto'
}

export function createActions({ store, settings, exporter, uploader, reader, shell, chooseHost, keep }: ActionsOptions): Actions {
  const flat = async (id: string): Promise<Pixels> => {
    const px = await store.flat(id)
    if (!px) throw new Error(GONE)
    return px
  }
  const meta = async (id: string) => {
    const c = await store.get(id)
    if (!c) throw new Error(GONE)
    return c
  }
  const copyText = async (text: string): Promise<void> => {
    try { await clipboard.writeText(text) } catch (e) {
      throw new Error('No se pudo copiar: otro programa está usando el portapapeles. Probá de nuevo.', { cause: e })
    }
  }

  async function saveAs(id: string): Promise<Partial<ActionResult> | null> {
    const ref = await meta(id), { format, folder } = settings.get().output
    // La plantilla puede llevar subcarpetas que todavía no existen: el cuadro abre en la carpeta elegida
    const name = basename(await exporter.targetPath(ref, format))
    const first = FORMATS.find(f => f.format === format)!
    const opts = {
      title: 'Guardar captura', defaultPath: join(folder, name),
      filters: [first, ...FORMATS.filter(f => f !== first)].map(({ name: n, extensions }) => ({ name: n, extensions }))
    }
    const parent = BrowserWindow.getFocusedWindow()
    const r = parent ? await dialog.showSaveDialog(parent, opts) : await dialog.showSaveDialog(opts)
    if (r.canceled || !r.filePath) return null
    if (formatOf(r.filePath)) return { path: await exporter.save(id, r.filePath) }
    // Se escribió un nombre sin extensión conocida: se agrega, y ese archivo nuevo no pasó por la pregunta de reemplazo
    const path = `${r.filePath}.${format}`
    if (existsSync(path)) throw new Error(`Ya existe ${basename(path)} en ${dirname(path)}. Guardá con otro nombre.`)
    return { path: await exporter.save(id, path) }
  }

  const uploading: string[] = []
  async function upload(id: string, batch: Batch): Promise<Partial<ActionResult> | null> {
    uploading.push(id)
    try { return await choose(id, batch) } finally { uploading.splice(uploading.indexOf(id), 1) }
  }

  async function choose(id: string, batch: Batch): Promise<Partial<ActionResult> | null> {
    const px = await flat(id), { host: chosen, accepted } = settings.get().share
    // El que viene de fábrica no lo eligió nadie: la primera vez se muestra junto con los demás
    const fresh = chosen === DEFAULT_HOST && !accepted.length
    if (!batch.elsewhere && !fresh && !uploader.problem(chosen)) return send(id, px, batch, chosen)
    // Elegir un servicio puede llevar un rato, y sin historial la captura solo está en la memoria
    if (!batch.saved) store.undelivered(id)
    store.hold(id)
    batch.end = () => store.release(id)
    const { ok, host, together } = await chooseHost()
    /** Mientras se elegía pudo llegar lo último que se dibujó o se ocultó en el editor. */
    const now = async (): Promise<Pixels> => { batch.done = store.delivering(id); return flat(id) }
    if (together.size < 2) return ok ? send(id, await now(), batch, host) : null
    batch.together = together
    const before = together.last, turn = Promise.withResolvers<void>()
    together.last = turn.promise
    // La siguiente empieza cuando esta terminó del todo: así el último aviso es el que cuenta lo de todas
    batch.end = () => { store.release(id); turn.resolve() }
    await before
    try { return ok ? await send(id, await now(), batch, host) : null } catch (e) {
      together.failed.push((e as Error).message)
      throw e
    }
  }

  async function send(id: string, px: Pixels, batch: Batch, hostId: string): Promise<Partial<ActionResult> | null> {
    const { quiet, together } = batch
    const missing = uploader.problem(hostId)
    if (missing) throw new Error(missing)
    const host = uploader.hosts().find(h => h.id === hostId)!
    if (!await uploader.consent(hostId)) return null

    const name = exporter.uploadName(await meta(id), px)
    let file = { name: `${name}.png`, mime: 'image/png', data: await exporter.encode(px, 'png', { quality: 100, dpi: 96 }) }
    if (host.maxBytes && file.data.length > host.maxBytes) {
      const jpg = await exporter.encode(px, 'jpg', { quality: settings.get().output.jpgQuality, dpi: 96 })
      if (jpg.length > host.maxBytes)
        throw new Error(`La imagen pesa ${megabytes(jpg.length)} aun como JPG y ${host.name} admite hasta ${megabytes(host.maxBytes)}. Recortala o elegí otro destino.`)
      const choice = await shell.ask({
        title: 'Subir captura', message: `La imagen supera el máximo de ${host.name}`,
        detail: `En PNG pesa ${megabytes(file.data.length)} y se admiten ${megabytes(host.maxBytes)}. En JPG pesa ${megabytes(jpg.length)}, con algo menos de calidad.`,
        buttons: ['Subir como JPG', 'Cancelar'], cancel: 1
      })
      if (choice !== 0) return null
      file = { name: `${name}.jpg`, mime: 'image/jpeg', data: jpg }
    }

    if (!quiet) shell.toast({ id, kind: 'progress', title: `Subiendo a ${host.name}…` })
    const { url, deleteUrl, expiresAt } = await uploader.upload(hostId, file).catch((e: unknown) => { batch.refused = true; throw e })
    // Se registra antes de copiar: si algo falla después, el enlace no se pierde
    const kept = store.setOutput(id, { url, deleteUrl, expiresAt })
    let link = url, message: string | undefined
    if (settings.get().share.shorten) {
      try {
        link = await uploader.shorten(url)
        store.setOutput(id, { url: link })
      } catch (e) { message = `${(e as Error).message} Se copió el enlace completo.` }
    }
    // Las que esperaban juntas se copian juntas: si no, solo quedaría el último enlace
    const links = together?.links ?? []
    links.push(link)
    if (deleteUrl && !kept) together?.removals.push(deleteUrl)
    if (quiet && links.length > 1) message = [message, `Se copiaron ${links.length} enlaces, uno por línea.`].filter(Boolean).join(' ')
    try { await copyText(links.join('\n')) } catch (e) { message = `La captura se subió, pero el enlace no se copió. ${(e as Error).message}` }
    return { url: link, ...(message !== undefined && { message }), ...(deleteUrl && !kept && { deleteUrl }) }
  }

  async function text(id: string): Promise<Partial<ActionResult>> {
    const found = await reader.read(id), codes = found.codes.map(c => c.text).join('\n').trim()
    const out = found.text.trim() || codes
    if (!out) throw new Error('No se encontró texto en la captura.')
    await copyText(out)
    return { message: found.text.trim() ? 'Se copió el texto.' : 'Se copió el contenido del código.' }
  }

  /** null = el usuario canceló. */
  async function perform(id: string, action: Action, batch: Batch): Promise<Partial<ActionResult> | null> {
    switch (action) {
      case 'copy': {
        const c = await meta(id)
        await exporter.copyImage(await flat(id), c.meta.scaleFactor)
        return {}
      }
      case 'save': {
        const path = await exporter.save(id)
        store.setOutput(id, { path })
        return { path }
      }
      case 'save-as': {
        const r = await saveAs(id)
        if (r?.path) store.setOutput(id, { path: r.path })
        return r
      }
      case 'upload': return upload(id, batch)
      case 'pin': {
        const [c, px] = [await meta(id), await flat(id)], at = c.meta.region
        // Sobre su lugar original solo si no cambió de tamaño
        if (at && at.w === px.width && at.h === px.height) shell.pin(px, c.meta.scaleFactor, at)
        else shell.pin(px, c.meta.scaleFactor)
        return {}
      }
      case 'edit':
        shell.openFull({ section: 'editor', captureId: id })
        return {}
      case 'text': return text(id)
    }
  }

  async function run(id: string, action: Action, batch: Batch): Promise<ActionResult> {
    batch.done = KEEPS.includes(action) ? store.delivering(id) : null
    try {
      const r = await perform(id, action, batch)
      if (r) batch.done?.()
      if (r?.path) batch.saved = true
      return r ? { action, ok: true, ...r } : { action, ok: false, cancelled: true }
    } catch (e) {
      if (!(e instanceof Error)) throw e
      return { action, ok: false, message: e.message, ...(action === 'upload' && batch.refused && { refused: true }) }
    }
  }

  /** Una captura directa sin acciones automáticas: solo queda en el historial, si está activado. */
  async function reportIdle(id: string, note?: string, cancelled = false): Promise<void> {
    const stored = (await store.get(id))?.stored, thumb = store.thumb(id)
    if (stored && (cancelled || !settings.get().ui.toast)) return
    const detail = [!stored && `No está en el historial${cancelled ? '' : ' y no hay acciones automáticas elegidas'}. Abrila con Editar para no perderla.`, note].filter(Boolean).join(' ')
    shell.toast({ id, ...(thumb && { thumb }), kind: stored ? 'ok' : 'error', title: stored ? 'Captura guardada en el historial' : 'La captura no quedó guardada', ...(detail && { detail }) })
  }

  /** Un solo aviso para todas: cada uno reemplaza al anterior y tiene que contar lo de los que tapó. */
  function reportTogether(id: string, results: ActionResult[], { links, removals, failed, refused, missed, kept }: Together, note?: string): void {
    const n = links.length, thumb = store.thumb(id)
    // Una acción posterior pudo reemplazar los enlaces en el portapapeles
    const replaced = results.findLastIndex(r => r.ok && (r.action === 'copy' || r.action === 'text')) > results.findLastIndex(r => r.action === 'upload')
    const sent = replaced ? (n === 1 ? 'Captura subida' : `${n} capturas subidas`) : n === 1 ? 'Enlace copiado' : `${n} enlaces copiados`
    const not = missed === 1 ? 'no se subió una captura' : `no se subieron ${missed} capturas`
    const title = !n ? `N${not.slice(1)}` : missed ? `${sent}, pero ${not}` : sent
    const other = results.filter(r => r.action !== 'upload' && !r.ok).map(r => r.message)
    const notes = [...new Set([...failed, ...results.filter(r => r.ok).map(r => r.message), ...other])]
    if (kept) notes.push(`${kept === 1 ? 'Hay una que no está' : `Hay ${kept} que no están`} en el historial: te ${kept === 1 ? 'espera' : 'esperan'} en el Editor.`)
    const detail = [...notes, note].filter(Boolean).join(' ') || links.join('\n'), path = results.findLast(r => r.path)?.path
    shell.toast({
      id, kind: missed || other.length ? 'error' : 'ok', title, detail, ...(thumb && { thumb }), ...(path && { path }),
      ...(n && { url: links.join('\n') }), ...(removals.length && { deleteUrl: removals.join('\n') }), ...(refused.length && { refused: [...refused] })
    })
  }

  function report(id: string, results: ActionResult[], saved: boolean, note?: string): void {
    const ok = results.filter(r => r.ok), failed = results.filter(r => !r.ok && !r.cancelled)
    const visible = ok.filter(r => r.action !== 'edit' && r.action !== 'pin')
    const progress = results.some(r => r.action === 'upload')
    // Abrir o fijar ya se ve; un error se avisa siempre, y un "Subiendo…" nunca queda sin cierre
    if (failed.length === 0 && ((visible.length === 0 && !note) || !settings.get().ui.toast) && !(progress && ok.length)) return
    const thumb = store.thumb(id) ?? undefined
    const path = ok.findLast(r => r.path)?.path, url = ok.findLast(r => r.url)?.url, deleteUrl = ok.findLast(r => r.deleteUrl)?.deleteUrl
    const common = { id, ...(thumb && { thumb }), ...(path && { path }), ...(url && { url }), ...(deleteUrl && { deleteUrl }) }
    const done = ok.map(r => DONE[r.action])
    const notes = [...failed, ...ok].map(r => r.message).filter(m => m !== undefined)
    if (note) notes.push(note)
    if (failed.length) {
      const cannot = `no se pudo ${listed(failed.map(r => FAILED[r.action]))}`
      shell.toast({ ...common, kind: 'error', title: done.length ? `Captura ${listed(done)}, pero ${cannot}` : `N${cannot.slice(1)} la captura`, detail: notes.join(' '), ...(failed.some(r => r.refused) && { refused: [{ id, saved }] }) })
      return
    }
    const onlyText = ok.length === 1 && ok[0]!.action === 'text'
    const title = onlyText ? 'Texto copiado' : url && ok.length === 1 ? 'Enlace copiado' : `Captura ${listed([...new Set(done)])}`
    if (onlyText) notes.shift()
    const detail = notes.join(' ') || (url ?? path)
    shell.toast({ ...common, kind: 'ok', title, ...(detail && { detail }) })
  }

  return {
    uploading: () => [...new Set(uploading)],
    async run(id, action, elsewhere) {
      const batch = batchOf(true, elsewhere)
      try { return await run(id, action, batch) } finally { batch.end() }
    },
    async runAll(id, actions, note, elsewhere) {
      const results: ActionResult[] = [], batch = batchOf(false, elsewhere !== undefined, elsewhere?.saved)
      try {
        // De a una y en orden: copiar y subir usan el mismo portapapeles, y gana la última
        for (const a of actions) results.push(await run(id, a, batch))
        // Se canceló todo: sin historial, la captura no quedó en ningún lado
        const cancelled = results.length > 0 && results.every(r => r.cancelled)
        const { together } = batch
        // El aviso de esta lo va a tapar el de la que sigue, y copiar tampoco alcanza: la que sigue usa el mismo portapapeles
        if (together) {
          // Recién acá se sabe si otra acción de la tanda la guardó
          if (batch.refused) together.refused.push({ id, saved: batch.saved })
          const up = results.find(r => r.action === 'upload'), alone = !batch.saved && !results.some(r => r.ok && r.action === 'upload') && (await store.get(id))?.stored === false
          if (alone) { together.kept++; store.undelivered(id); keep(id) }
          if (up && !up.ok && (alone || !up.cancelled)) together.missed++
        }
        if (together && together.links.length + together.missed > 1) reportTogether(id, results, together, note)
        // Desistir de otro intento no cambia nada, salvo que no esté en ningún lado
        else if (cancelled && elsewhere && !store.loose(id)) return results
        else if (cancelled || !actions.length) await reportIdle(id, note, cancelled)
        else report(id, results, batch.saved, note)
        return results
      } finally { batch.end() }
    }
  }
}
