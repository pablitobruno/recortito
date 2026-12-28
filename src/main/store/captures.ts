import { randomBytes } from 'node:crypto'
import { closeSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, renameSync, rmSync } from 'node:fs'
import { readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { nativeImage } from 'electron'
import type { CaptureStore, SettingsStore } from '../contracts'
import { hasRedaction, isPristine, newDoc, type Doc } from '../../shared/doc'
import type { CaptureMeta, CaptureRef, HistoryItem, Pixels } from '../../shared/types'
import { images } from '../output/images'
import { pngSize } from '../output/png'
import { writeAtomic } from './files'
import { openHistoryDb, type HistoryDb, type Output, type Row } from './history-db'

interface Entry {
  ref: Omit<CaptureRef, 'stored' | 'late'>
  base: Pixels
  doc: Doc
  /** null = igual que base. 'disk' = hay un archivo que todavía no se leyó. */
  flat: Pixels | null | 'disk'
  /** Tiene fila en el historial; si no, vive solo en memoria. */
  stored: boolean
  /** Escrituras en curso: mientras haya alguna no se puede soltar de la memoria. */
  writing: number
  text: string
  thumb: Uint8Array | null
  /** El disco tiene una versión anterior porque no se pudo escribir. 'hide': además, en esta se tapó algo. */
  late?: 'edit' | 'hide'
  /** La versión (`ref.rev`) que ya se copió, se guardó en un archivo o se subió. */
  out?: number
}

export interface CapturesOptions {
  dir: string
  settings: SettingsStore
  /** Fallos en segundo plano (disco lleno, base dañada) que no tienen a quién devolverse. */
  onProblem?: (message: string) => void
  limits?: { count: number; bytes: number }
}

const THUMB = { width: 480, height: 360 }
const ID = /^[0-9a-z]{19}$/
const GONE = 'Esta captura ya no está disponible. Puede que se haya borrado del historial.'

const newId = (created: number): string => created.toString(36).padStart(9, '0') + randomBytes(5).toString('hex')
const createdOf = (id: string): number => parseInt(id.slice(0, 9), 36)
const dataUrl = (jpeg: Uint8Array | null): string => jpeg ? `data:image/jpeg;base64,${Buffer.from(jpeg).toString('base64')}` : ''
const refOf = (e: Entry): CaptureRef => ({ ...e.ref, stored: e.stored, ...(e.late && { late: true }) })
const weight = (e: Entry): number => e.base.data.length + (e.flat && e.flat !== 'disk' ? e.flat.data.length : 0)

function checkPixels(px: Pixels): void {
  if (!Number.isInteger(px.width) || !Number.isInteger(px.height) || px.width < 1 || px.height < 1 || px.data.length !== px.width * px.height * 4)
    throw new Error('La imagen de la captura no es válida. Volvé a capturar.')
}

/** Sin imagen final, un documento editado se guardaría como la imagen base: lo oculto quedaría a la vista. */
function checkEdit(base: Pixels, doc: Doc, flat: Pixels | null): void {
  if (flat) checkPixels(flat)
  else if (!isPristine(doc, base.width, base.height)) throw new Error('Falta la imagen final de la edición, así que no se guardó. Probá de nuevo.')
}

const inside = (doc: Doc, base: Pixels): boolean =>
  doc.crop.x >= 0 && doc.crop.y >= 0 && doc.crop.x + doc.crop.w <= base.width && doc.crop.y + doc.crop.h <= base.height

function readDoc(json: string | null, base: Pixels): Doc {
  if (json) {
    const d = JSON.parse(json) as Partial<Doc>
    if (d.v === 1 && d.crop && Array.isArray(d.objs) && inside(d as Doc, base)) return d as Doc
  }
  return newDoc(base.width, base.height)
}

const cleanTags = (tags: string[]): string[] => {
  const seen = new Set<string>()
  return tags.map(t => t.replace(/[\u0000-\u001f]/g, ' ').trim().replace(/\s+/g, ' ').slice(0, 40))
    .filter(t => t && !seen.has(t.toLowerCase()) && !!seen.add(t.toLowerCase())).slice(0, 20)
}

export function createCaptures({ dir, settings, onProblem = m => console.warn(m), limits = { count: 8, bytes: 400e6 } }: CapturesOptions): CaptureStore {
  const imgDir = join(dir, 'img')
  const basePath = (id: string): string => join(imgDir, `${id}.png`)
  const finalPath = (id: string): string => join(imgDir, `${id}.final.png`)

  /** En orden de uso: la primera es la que hace más que no se toca. */
  const memory = new Map<string, Entry>()
  const loading = new Map<string, Promise<Entry | null>>()
  /** Cuántos la tienen abierta para editar. */
  const holds = new Map<string, number>()
  /** Versión de cada imagen en esta sesión de la app. */
  const revs = new Map<string, number>()
  const revOf = (id: string): number => revs.get(id) ?? 0
  const nextRev = (id: string): number => { const n = revOf(id) + 1; revs.set(id, n); return n }
  const watchers = new Set<(ref: CaptureRef) => void>()
  const listeners = new Set<() => void>()
  /** Rutas de esta sesión: sin historial, no quedan en ningún otro lado. */
  const paths = new Set<string>()
  const emit = (): void => { for (const fn of listeners) fn() }

  // Las escrituras van de a una y en orden: una edición nunca se adelanta a la captura original
  let queue: Promise<unknown> = Promise.resolve()
  const enqueue = <T>(job: () => Promise<T>): Promise<T> => {
    const p = queue.then(job)
    queue = p.catch(() => undefined)
    return p
  }

  images.warm()
  const { db, persistent } = open()
  let last = db.lastCreated()
  let closed = false

  function open(): { db: HistoryDb; persistent: boolean } {
    const file = join(dir, 'historial.db')
    try {
      mkdirSync(imgDir, { recursive: true })
      const fresh = !readdirSync(dir).includes('historial.db')
      const d = openHistoryDb(file)
      if (fresh) recover(d); else { sweep(d); dropDamaged() }
      return { db: d, persistent: true }
    } catch (e) {
      const code = (e as { errcode?: number }).errcode
      const damaged = code === 11 || code === 26 || (e as Error).message.startsWith('Base dañada')
      if (damaged) {
        try {
          const mark = `.danada-${Date.now()}`
          for (const ext of ['', '-wal', '-shm']) if (readdirSync(dir).includes(`historial.db${ext}`)) renameSync(file + ext, file + ext + mark)
          const d = openHistoryDb(file)
          recover(d)
          onProblem('El historial estaba dañado. Se recuperaron las imágenes, pero no las etiquetas ni los enlaces, tampoco los de borrado. La base dañada queda en la carpeta de datos hasta la próxima vez que abras la app o borres algo.')
          return { db: d, persistent: true }
        } catch (again) { e = again }
      }
      onProblem(`No se pudo abrir el historial en ${dir}: las capturas nuevas quedan solo en memoria. (${(e as Error).message})`)
      return { db: openHistoryDb(':memory:'), persistent: false }
    }
  }

  /** La copia de una base dañada puede tener textos e imágenes de lo que después se borra u oculta. */
  function dropDamaged(): void {
    for (const name of readdirSync(dir)) if (/^historial\.db(-wal|-shm)?\.danada-\d+$/.test(name)) drop(join(dir, name))
  }

  /** Borra lo que quedó de cierres a mitad de una operación. */
  function sweep(d: HistoryDb): void {
    const known = d.files()
    for (const name of readdirSync(imgDir)) {
      const m = /^([0-9a-z]{19})(\.final)?\.png$/.exec(name), row = m && known.get(m[1]!)
      if (row && (m[2] ? row.final : row.base)) continue
      if (m || name.endsWith('.tmp')) drop(join(imgDir, name))
    }
  }

  /** Sin base de datos, el historial se rearma con los archivos que haya. */
  function recover(d: HistoryDb): void {
    const names = new Set(readdirSync(imgDir))
    const ids = new Set([...names].map(n => /^([0-9a-z]{19})(\.final)?\.png$/.exec(n)?.[1]).filter(x => x !== undefined))
    for (const id of [...ids].sort()) {
      const hasFinal = names.has(`${id}.final.png`), file = hasFinal ? finalPath(id) : basePath(id)
      const head = Buffer.alloc(33), fd = openSync(file, 'r')
      try { readSync(fd, head, 0, 33, 0) } finally { closeSync(fd) }
      const size = pngSize(head)
      if (!size) continue
      const meta: CaptureMeta = { mode: 'region', app: '', title: '', scaleFactor: 1, region: null }
      d.insert({ id, created: createdOf(id), ...size, meta, doc: null, hasBase: !hasFinal, hasFinal, thumb: null })
      void enqueue(async () => {
        const row = db.get(id)
        if (closed || !row) return
        db.edit({ ...row, thumb: await makeThumb(await readPng(file)) })
        emit()
      }).catch(e => onProblem(`No se pudo leer una captura recuperada: ${(e as Error).message}`))
    }
  }

  function drop(file: string): void {
    try { rmSync(file, { force: true }) } catch (e) { onProblem(`No se pudo borrar ${file}. Se intenta de nuevo al reiniciar la app. (${(e as Error).message})`) }
  }

  const dropAsync = async (file: string): Promise<void> => {
    try { await rm(file, { force: true, maxRetries: 4, retryDelay: 50 }) } catch (e) {
      onProblem(`No se pudo borrar ${file}. Se intenta de nuevo al reiniciar la app. (${(e as Error).message})`)
    }
  }

  const readPng = async (file: string): Promise<Pixels> => images.quick({ t: 'decode', png: await readFile(file) })
  /** null si el archivo falta o está dañado: el resto del historial sigue funcionando. */
  const tryPng = async (file: string): Promise<Pixels | null> => {
    try { return await readPng(file) } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') onProblem(`No se pudo leer ${file}: ${(e as Error).message}`)
      return null
    }
  }

  async function makeThumb(px: Pixels): Promise<Uint8Array | null> {
    const small = await images.quick({ t: 'bgra', px, max: THUMB })
    return nativeImage.createFromBitmap(Buffer.from(small.data.buffer, small.data.byteOffset, small.data.byteLength), { width: small.width, height: small.height }).toJPEG(80)
  }

  function trimMemory(): void {
    let bytes = [...memory.values()].reduce((n, e) => n + weight(e), 0)
    // Las guardadas se pueden volver a leer; las que viven solo en memoria se sueltan al final
    for (const onlyStored of [true, false]) {
      const count = onlyStored ? limits.count : limits.count * 3
      for (const [id, e] of memory) {
        if (memory.size <= 2 || (memory.size <= count && bytes <= limits.bytes)) return
        if (e.writing || e.late || holds.has(id) || e.stored !== onlyStored) continue
        memory.delete(id)
        bytes -= weight(e)
      }
    }
  }

  const remember = (e: Entry): void => { memory.delete(e.ref.id); memory.set(e.ref.id, e); trimMemory() }

  async function load(id: string): Promise<Entry | null> {
    if (!ID.test(id)) return null
    const hit = memory.get(id)
    if (hit) { remember(hit); return hit }
    const running = loading.get(id)
    if (running) return running
    const p = (async (): Promise<Entry | null> => {
      const row = db.get(id)
      if (!row) return null
      const base = row.hasBase ? await tryPng(basePath(id)) : null
      const only = base ?? (row.hasFinal ? await tryPng(finalPath(id)) : null)
      if (!only || !db.get(id)) return null
      const e: Entry = {
        ref: { id, width: row.width, height: row.height, createdAt: row.created, meta: row.meta, rev: revOf(id) },
        base: only, doc: base ? readDoc(row.doc, base) : newDoc(only.width, only.height),
        flat: base && row.hasFinal ? 'disk' : null, stored: true, writing: 0, text: '', thumb: row.thumb
      }
      remember(e)
      return e
    })()
    loading.set(id, p)
    try { return await p } finally { loading.delete(id) }
  }

  /** Qué va al disco. Con algo oculto y sin permiso de conservar el original, solo la imagen aplanada. */
  function plan(e: Entry): Pick<Row, 'doc' | 'hasBase' | 'hasFinal'> {
    if (hasRedaction(e.doc) && !settings.get().history.keepOriginal) return { doc: null, hasBase: false, hasFinal: true }
    return { doc: JSON.stringify(e.doc), hasBase: true, hasFinal: e.flat !== null }
  }

  const writePng = async (file: string, px: Pixels): Promise<void> => {
    mkdirSync(imgDir, { recursive: true })
    await writeAtomic(file, await images.disk({ t: 'encode', px, format: 'png', dpi: 96, level: 3 }))
  }

  /** Deja el disco como la memoria. Si no se puede, avisa una vez y queda pendiente para la próxima escritura. */
  async function persist(e: Entry): Promise<void> {
    const { id, width, height } = e.ref, hide = hasRedaction(e.doc) || e.late === 'hide'
    try {
      if (db.get(id)) {
        const what = plan(e)
        if (what.hasFinal) await writePng(finalPath(id), e.flat && e.flat !== 'disk' ? e.flat : e.base)
        if (what.hasBase) await writePng(basePath(id), e.base)
        if (db.edit({ id, width, height, thumb: e.thumb, ...what })) {
          // Se leyó antes de ocultar: el texto buscable podría contener justo eso
          if (hide) db.setText(id, '')
          if (!what.hasBase) await dropAsync(basePath(id))
          if (!what.hasFinal) await dropAsync(finalPath(id))
          if (hide) { db.scrub(); dropDamaged() }
        } else {
          // La borraron mientras se escribía
          await dropAsync(basePath(id)); await dropAsync(finalPath(id))
        }
      }
      delete e.late
    } catch (err) {
      if (!e.late || (hide && e.late === 'edit'))
        onProblem(`Los cambios de la captura no se pudieron guardar en el historial. ${hide ? 'Lo que ocultaste sigue a la vista en la copia del disco. ' : ''}Revisá el espacio libre: se intenta de nuevo con el próximo cambio y al salir. (${(err as Error).message})`)
      e.late = hide ? 'hide' : 'edit'
    }
  }
  const catchUp = async (): Promise<void> => {
    let done = false
    for (const e of [...memory.values()]) if (e.late && !closed) { await persist(e); done ||= !e.late }
    // El editor deja de decir que faltaba escribirla
    if (done) emit()
  }

  async function busy<T>(e: Entry, job: () => Promise<T>): Promise<T> {
    e.writing++
    try { return await job() } finally { e.writing--; trimMemory() }
  }

  function trimHistory(): boolean {
    const old = db.beyond(settings.get().history.maxItems).filter(id => !holds.has(id))
    if (old.length) removeAll(old)
    return old.length > 0
  }

  /** Nadie la edita más: en memoria tiene que quedar lo mismo que en el disco, sin lo que se tapó. */
  async function seal(id: string): Promise<void> {
    if (holds.has(id) || settings.get().history.keepOriginal) return
    const e = memory.get(id)
    if (e && hasRedaction(e.doc)) {
      const px = e.flat === 'disk' ? await readPng(finalPath(id)).catch(() => null) : e.flat
      if (holds.has(id)) return
      if (px) Object.assign(e, { base: px, doc: newDoc(px.width, px.height), flat: null, ...(e.late && { late: 'hide' }) })
    }
    // Se guardó cuando se permitía conservar el original
    const row = closed ? null : db.get(id)
    if (!row?.hasBase || !row.hasFinal || !row.doc || !hasRedaction(JSON.parse(row.doc) as Doc)) return
    // Un corte de luz puede dejar a medias la imagen aplanada: sin ella, borrar el original perdería la captura
    const fits = (px: Pixels | null | undefined): px is Pixels => px?.width === row.width && px.height === row.height
    if (!fits(await readPng(finalPath(id)).catch(() => null))) {
      if (!e || e.flat !== null || !fits(e.base)) {
        onProblem(`Está dañada la imagen final de la captura del ${new Date(row.created).toLocaleString('es-AR')}, así que se conserva su original, con lo que ocultaste a la vista. Abrila en el editor y hacele un cambio para rehacerla, o borrala del historial.`)
        return
      }
      await writePng(finalPath(id), e.base)
    }
    // La abrieron o la borraron mientras se leía
    if (closed || holds.has(id) || !db.edit({ ...row, doc: null, hasBase: false })) return
    await dropAsync(basePath(id))
    db.scrub()
  }
  /** Una que falla no frena a las demás. */
  const sealSoon = (ids: () => Iterable<string>): void => {
    const failed = (e: unknown): void => onProblem(`No se pudo borrar el original de algo que ocultaste. Se intenta de nuevo al reiniciar la app. (${(e as Error).message})`)
    enqueue(async () => {
      if (!closed) for (const id of ids()) await seal(id).catch(failed)
    }).catch(failed)
  }
  const originals = (): string[] => db.withOriginal().map(r => r.id)
  let keep = settings.get().history.keepOriginal
  if (!keep) {
    // La app pudo cerrarse antes de aplanar estas
    const left = originals()
    sealSoon(() => left)
  }
  settings.onChange(s => {
    const was = keep
    keep = s.history.keepOriginal
    // Primero las que están en memoria: pueden tener algo tapado que todavía no llegó al disco
    if (was && !keep && !closed) sealSoon(() => new Set([...memory.keys(), ...originals()]))
  })

  function removeAll(ids: string[]): void {
    db.remove(ids)
    for (const id of ids) { memory.delete(id); revs.delete(id) }
    db.scrub()
    dropDamaged()
    void enqueue(async () => { for (const id of ids) { await dropAsync(basePath(id)); await dropAsync(finalPath(id)) } })
  }

  return {
    async add(draft) {
      checkPixels(draft.base)
      checkEdit(draft.base, draft.doc, draft.flat)
      const now = Date.now()
      // Única y en orden, salvo que el reloj se haya atrasado: ahí vale la hora de verdad
      const createdAt = last = last - now > 5000 ? now : Math.max(now, last + 1), id = newId(createdAt), final = draft.flat ?? draft.base
      const e: Entry = {
        ref: { id, width: final.width, height: final.height, createdAt, meta: draft.meta, rev: nextRev(id) },
        base: draft.base, doc: draft.doc, flat: draft.flat, stored: false, writing: 1, text: '', thumb: null
      }
      remember(e)
      try {
        try { e.thumb = await makeThumb(final) } catch (err) { onProblem(`No se pudo crear la miniatura: ${(err as Error).message}`) }
        if (!persistent || closed || !settings.get().history.enabled) return refOf(e)
        // Mientras se hacía la miniatura pudo quedar aplanada: van al disco las imágenes de este momento, no las del pedido
        const what = plan(e), { base, flat } = e
        try {
          db.insert({ id, created: createdAt, width: final.width, height: final.height, meta: draft.meta, thumb: e.thumb, ...what })
        } catch (err) {
          onProblem(`La captura no se guardó en el historial y queda solo en memoria. (${(err as Error).message})`)
          return refOf(e)
        }
        e.stored = true
        // No se espera al disco: copiar y compartir usan la imagen en memoria
        void busy(e, () => enqueue(async () => {
          if (!db.get(id)) return
          try {
            if (what.hasBase) await writePng(basePath(id), base)
            if (what.hasFinal) await writePng(finalPath(id), flat && flat !== 'disk' ? flat : base)
          } catch (err) {
            // Sin sus archivos, la fila sería una captura que no se puede abrir
            e.stored = false
            onProblem(`La captura no se pudo guardar en el historial y queda solo en memoria. Revisá el espacio libre en el disco. (${(err as Error).message})`)
            if (closed) return
            db.remove([id])
            await dropAsync(basePath(id)); await dropAsync(finalPath(id))
            emit()
            return
          }
          await catchUp()
        })).catch((err: unknown) => onProblem(`Falló una escritura del historial. (${(err as Error).message})`))
        trimHistory()
        emit()
        for (const fn of watchers) fn(refOf(e))
        return refOf(e)
      } finally { e.writing--; trimMemory() }
    },

    async get(id) {
      const e = await load(id)
      return e && { ...refOf(e), base: e.base, doc: e.doc, delivered: e.out === e.ref.rev }
    },

    async flat(id) {
      const e = await load(id)
      if (!e) return null
      if (e.flat === 'disk') {
        const px = await tryPng(finalPath(id))
        // Falta la versión editada: devolver la original podría mostrar algo que estaba oculto
        if (!px) return null
        // Mientras se leía pudo guardarse una edición más nueva
        const now = e as Entry
        if (now.flat === 'disk') { now.flat = px; trimMemory() }
        return now.flat ?? now.base
      }
      return e.flat ?? e.base
    },

    update: (id, doc, flat) => enqueue(async () => {
      if (flat) checkPixels(flat)
      let e = await load(id)
      // La edición abierta es más vieja que lo que quedó guardado: solo sirve su imagen final
      if (flat && (e ? !inside(doc, e.base) : ID.test(id) && db.get(id))) {
        const row = db.get(id), ref = e?.ref ?? { id, width: 0, height: 0, createdAt: row!.created, meta: row!.meta, rev: revOf(id) }
        e = { ref, base: flat, doc: newDoc(flat.width, flat.height), flat: null, stored: row !== null, writing: 0, text: '', thumb: null }
        doc = e.doc
      }
      if (!e) throw new Error(GONE)
      checkEdit(e.base, doc, flat)
      const entry = e
      return busy(entry, async () => {
        const final = flat ?? entry.base, thumb = await makeThumb(final)
        // Desde acá, un texto leído de la imagen anterior ya no se acepta
        Object.assign(entry, { doc, flat, ref: { ...entry.ref, width: final.width, height: final.height, rev: nextRev(id) }, thumb, ...(hasRedaction(doc) && { text: '' }) })
        remember(entry)
        // Lo que se copia o se comparte sale de la memoria: un disco lleno no hace perder la edición
        if (entry.stored) await persist(entry)
        if (!entry.late) await catchUp()
        emit()
        for (const fn of watchers) fn(refOf(entry))
        return refOf(entry)
      })
    }),

    setText(id, text, rev) {
      if (rev !== revOf(id)) return
      const e = memory.get(id)
      if (e) e.text = text
      if (ID.test(id) && db.setText(id, text.slice(0, 200_000))) emit()
    },
    setOutput(id, out: Output) {
      if (out.path) paths.add(out.path)
      const kept = ID.test(id) && db.setOutput(id, out)
      if (kept) emit()
      return kept
    },
    thumb(id) {
      const jpeg = memory.get(id)?.thumb ?? (ID.test(id) ? db.thumb(id) : null)
      return jpeg ? dataUrl(jpeg) : null
    },
    list: q => db.list(q).map((r): HistoryItem => ({
      id: r.id, createdAt: r.created, width: r.width, height: r.height, app: r.meta.app, title: r.meta.title, mode: r.meta.mode,
      tags: r.tags, path: r.path, url: r.url, removals: r.removals, expiresAt: r.expiresAt, thumb: dataUrl(r.thumb), hasText: r.hasText
    })),
    tags: () => db.tags(),
    tag(id, tags) {
      if (!ID.test(id) || !db.get(id)) throw new Error('Esta captura no está en el historial, así que no se puede etiquetar.')
      db.setTags(id, cleanTags(tags))
      emit()
    },
    text: id => ID.test(id) ? db.text(id) || (memory.get(id)?.text ?? '') : '',
    remove(ids) {
      const safe = ids.filter(id => ID.test(id))
      if (safe.length === 0) return
      removeAll(safe)
      emit()
    },
    clear() {
      // Las que no están en el historial pueden seguir abiertas en el editor, y no hay otra copia
      removeAll([...db.files().keys()])
      emit()
    },
    delivering(id) {
      const rev = revOf(id)
      return () => { const e = memory.get(id); if (e) e.out = rev }
    },
    undelivered(id) { delete memory.get(id)?.out },
    loose: id => { const e = memory.get(id); return e !== undefined && !e.stored && e.out !== e.ref.rev },
    late: () => [...memory.values()].filter(e => e.late).map(e => ({ id: e.ref.id, exposed: e.late === 'hide' })),
    wrote: path => paths.has(path) || db.hasPath(path),
    onChange(fn) { listeners.add(fn); return () => { listeners.delete(fn) } },
    onImage(fn) { watchers.add(fn); return () => { watchers.delete(fn) } },
    hold(id) { holds.set(id, (holds.get(id) ?? 0) + 1) },
    release(id) {
      const n = (holds.get(id) ?? 0) - 1
      if (n > 0) { holds.set(id, n); return }
      if (!holds.delete(id)) return
      sealSoon(() => [id])
      if (!closed && trimHistory()) emit()
      trimMemory()
    },
    async flush() {
      await queue
      if (!closed) await enqueue(catchUp)
    },
    close() {
      if (closed) return
      closed = true
      listeners.clear()
      watchers.clear()
      db.close()
    }
  }
}
