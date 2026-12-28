import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultSettings, type DeepPartial, type Settings } from '../../src/shared/settings'
import { newDoc } from '../../src/shared/doc'
import type { CaptureStore } from '../../src/main/contracts'
import { createCaptures } from '../../src/main/store/captures'
import { createSettings } from '../../src/main/store/settings'
import { ftsQuery } from '../../src/main/store/history-db'
import { images } from '../../src/main/output/images'
import { decodePng } from '../../src/main/output/png'
import { control } from './worker-falso'
import { arrow, draft, meta, picture, plain, redact, settingsIn, tempDir, withObjects } from './apoyo'

vi.mock('electron', () => import('./electron-falso'))
vi.mock('../../src/main/output/worker?nodeWorker', () => import('./worker-falso'))

let t: ReturnType<typeof tempDir>, opened: CaptureStore[], problems: string[]
beforeEach(() => { t = tempDir(); opened = []; problems = [] })
afterEach(async () => { for (const c of opened) { await c.flush(); c.close() } t.clean() })

const dir = (): string => join(t.dir, 'historial')
const files = (): string[] => readdirSync(join(dir(), 'img')).sort()
function open(patch: DeepPartial<Settings> = {}, limits?: { count: number; bytes: number }) {
  const settings = settingsIn(t.dir, patch), store = createCaptures({ dir: dir(), settings, onProblem: m => problems.push(m), ...(limits && { limits }) })
  opened.push(store)
  return { store, settings }
}
/** Cierra y abre de nuevo: lo que se lea sale del disco. */
async function reopen(patch: DeepPartial<Settings> = {}) {
  const last = opened.pop()!
  await last.flush()
  last.close()
  return open(patch).store
}
/** Todo lo que hay en la carpeta, como texto: para comprobar que algo NO está. */
const everything = (): string => readdirSync(dir(), { recursive: true, withFileTypes: true }).filter(f => f.isFile())
  .map(f => readFileSync(join(f.parentPath, f.name)).toString('latin1')).join('\n')

describe('historial', () => {
  it('guarda y relee base, documento e imagen final', async () => {
    const { store } = open(), px = picture(60, 40, 1, true), final = picture(30, 20, 9), doc = withObjects(px, arrow)
    const ref = await store.add(draft(px, { doc, flat: final, meta: meta({ region: { x: -5, y: 2, w: 60, h: 40 }, scaleFactor: 1.5 }) }))
    expect(ref).toMatchObject({ width: 30, height: 20, meta: { scaleFactor: 1.5 } })
    const again = await reopen(), full = (await again.get(ref.id))!
    expect(full.base).toEqual(px)
    expect(full.doc).toEqual(doc)
    expect(full.meta.region).toEqual({ x: -5, y: 2, w: 60, h: 40 })
    expect(await again.flat(ref.id)).toEqual(final)
    expect(again.thumb(ref.id)).toMatch(/^data:image\/jpeg;base64,/)
    expect(problems).toEqual([])
  })
  it('escribir el historial no ocupa el hilo de copiar', async () => {
    const quick = vi.spyOn(images, 'quick'), disk = vi.spyOn(images, 'disk')
    try {
      const { store } = open(), ref = await store.add(draft(picture(20, 20)))
      await store.update(ref.id, withObjects(picture(20, 20), arrow), picture(20, 20, 2))
      await store.flush()
      expect(disk.mock.calls.map(([j]) => j.t)).toEqual(['encode', 'encode', 'encode'])
      expect(quick.mock.calls.map(([j]) => j.t)).not.toContain('encode')
    } finally { quick.mockRestore(); disk.mockRestore() }
  })
  it('sin edición alcanza con un archivo', async () => {
    const { store } = open(), ref = await store.add(draft(picture(20, 20)))
    await store.flush()
    expect(files()).toEqual([`${ref.id}.png`])
    await store.update(ref.id, withObjects(picture(20, 20), arrow), picture(20, 20, 2))
    expect(files()).toEqual([`${ref.id}.final.png`, `${ref.id}.png`])
    await store.update(ref.id, newDoc(20, 20), null)
    expect(files()).toEqual([`${ref.id}.png`])
  })
  it('busca sin acentos ni mayúsculas, por prefijo y en todos los campos', async () => {
    const { store } = open(), add = (title: string, app: string) => store.add(draft(picture(8, 8), { meta: meta({ title, app }) }))
    const a = await add('Configuración avanzada', 'Ajustes'), b = await add('Presupuesto', 'Planilla "Ñandú"')
    store.setText(b.id, 'Contraseña: cámara 42-B', b.rev)
    store.tag(a.id, ['Trabajo'])
    const find = (text: string): string[] => store.list({ text }).map(x => x.id)
    expect(find('configuracion')).toEqual([a.id])
    expect(find('AVANZ config')).toEqual([a.id])
    expect(find('contrasena')).toEqual([b.id])
    expect(find('CÁM 42')).toEqual([b.id])
    expect(find('nandu')).toEqual([b.id])
    expect(find('trabajo')).toEqual([a.id])
    for (const odd of ['"', '- *', 'a" OR "b', 'NEAR(', 'title:x', '^', 'zzz']) expect(find(odd)).toEqual([])
    expect(find('   ')).toHaveLength(2)
    expect(ftsQuery('a"b c')).toBe('"a""b"* "c"*')
    expect(store.text(b.id)).toContain('Contraseña')
    expect(store.list({ text: 'contrasena' })[0]).toMatchObject({ hasText: true, app: 'Planilla "Ñandú"' })
  })
  it('pagina de la más nueva a la más vieja', async () => {
    const { store } = open(), ids: string[] = []
    for (let i = 0; i < 7; i++) ids.unshift((await store.add(draft(picture(4, 4, i)))).id)
    const one = store.list({ limit: 3 }), two = store.list({ limit: 3, before: one.at(-1)!.createdAt })
    expect([...one, ...two].map(x => x.id)).toEqual(ids.slice(0, 6))
    expect(new Set(store.list({}).map(x => x.createdAt)).size).toBe(7)
  })
  it('etiquetas: limpia, no repite y filtra', async () => {
    const { store } = open(), a = await store.add(draft(picture(4, 4))), b = await store.add(draft(picture(4, 4)))
    store.tag(a.id, [' Trabajo ', 'trabajo', 'año  nuevo', ''])
    store.tag(b.id, ['TRABAJO'])
    expect(store.list({ tag: 'trabajo' }).map(x => x.id)).toEqual([b.id, a.id])
    expect(store.list({ tag: 'año nuevo' })[0]!.tags).toEqual(['año nuevo', 'Trabajo'])
    expect(store.tags()).toHaveLength(2)
    store.tag(a.id, [])
    expect(store.tags()).toEqual(['TRABAJO'])
    expect(() => store.tag('0000000000000000000', ['x'])).toThrow('no está en el historial')
  })
  it('registra ruta y enlaces sin pisar lo que no cambia', async () => {
    const { store } = open(), { id } = await store.add(draft(picture(4, 4)))
    store.setOutput(id, { path: 'C:\\a.png' })
    store.setOutput(id, { url: 'https://x/1', deleteUrl: 'https://x/borrar', expiresAt: 123 })
    store.setOutput(id, { url: 'https://c/1' })
    expect(store.list({})[0]).toMatchObject({ path: 'C:\\a.png', url: 'https://c/1', removals: [{ url: 'https://x/1', deleteUrl: 'https://x/borrar' }], expiresAt: 123 })
  })
  it('subir otra vez conserva los enlaces de borrado anteriores', async () => {
    const { store } = open(), { id } = await store.add(draft(picture(4, 4)))
    const up = (n: number, deleteUrl: string | null): boolean => store.setOutput(id, { url: `https://x/${n}`, deleteUrl, expiresAt: null })
    expect([up(1, 'https://x/b1'), up(2, 'https://x/b2'), up(3, null)]).toEqual([true, true, true])
    const removals = [{ url: 'https://x/2', deleteUrl: 'https://x/b2' }, { url: 'https://x/1', deleteUrl: 'https://x/b1' }]
    expect((await reopen()).list({})[0]).toMatchObject({ url: 'https://x/3', removals })
    opened.at(-1)!.remove([id])
    expect(opened.at(-1)!.setOutput(id, { url: 'https://x/4', deleteUrl: 'https://x/b4' })).toBe(false)
  })
  it('un enlace de borrado repetido se guarda una vez', async () => {
    const { store } = open(), { id } = await store.add(draft(picture(4, 4)))
    for (const n of [1, 2]) store.setOutput(id, { url: `https://x/${n}`, deleteUrl: 'https://x/mi-cuenta' })
    expect(store.list({})[0]!.removals).toEqual([{ url: 'https://x/1', deleteUrl: 'https://x/mi-cuenta' }])
  })
  it('recupera el enlace de borrado que guardó una versión anterior después de actualizar', async () => {
    const { store } = open(), { id } = await store.add(draft(picture(4, 4)))
    store.setOutput(id, { url: 'https://x/1', deleteUrl: 'https://x/b1' })
    await store.flush(); store.close(); opened.pop()
    const db = new DatabaseSync(join(dir(), 'historial.db'))
    db.exec("UPDATE capture SET url = 'https://x/2', delete_url = 'https://x/b2'")
    db.close()
    const removals = [{ url: 'https://x/2', deleteUrl: 'https://x/b2' }, { url: 'https://x/1', deleteUrl: 'https://x/b1' }]
    expect(open().store.list({})[0]!.removals).toEqual(removals)
    expect((await reopen()).list({})[0]!.removals).toEqual(removals)
  })
  it('una base de la versión 1 conserva su enlace de borrado', async () => {
    const { store } = open(), { id } = await store.add(draft(picture(4, 4)))
    await store.flush(); store.close(); opened.pop()
    const db = new DatabaseSync(join(dir(), 'historial.db'))
    db.exec("DROP TABLE removal; PRAGMA user_version = 1; UPDATE capture SET url = 'https://x/1', delete_url = 'https://x/b1'")
    db.close()
    expect(open().store.list({})).toMatchObject([{ id, url: 'https://x/1', removals: [{ url: 'https://x/1', deleteUrl: 'https://x/b1' }] }])
    expect((await reopen()).list({})[0]!.removals).toHaveLength(1)
    expect(problems).toEqual([])
  })
  it('si el reloj estuvo adelantado, las nuevas llevan la hora real y no se borran', async () => {
    const { store } = open({ history: { maxItems: 2 } }), clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 9e9)
    let ids: string[]
    try { ids = [(await store.add(draft(picture(4, 4)))).id, (await store.add(draft(picture(4, 4)))).id] } finally { clock.mockRestore() }
    const { id, createdAt } = await store.add(draft(picture(4, 4)))
    expect(Math.abs(createdAt - Date.now())).toBeLessThan(5000)
    expect(store.list({}).map(x => x.id).sort()).toEqual([ids[1]!, id].sort())
  })
  it('respeta el máximo y borra los archivos de las que salen', async () => {
    const { store } = open({ history: { maxItems: 3 } }), ids: string[] = []
    for (let i = 0; i < 5; i++) ids.push((await store.add(draft(picture(4, 4, i)))).id)
    await store.flush()
    expect(store.list({}).map(x => x.id)).toEqual(ids.slice(2).reverse())
    expect(files()).toEqual(ids.slice(2).map(i => `${i}.png`).sort())
    expect(await store.get(ids[0]!)).toBeNull()
  })
  it('avisa los cambios', async () => {
    const { store } = open(), fn = vi.fn(), off = store.onChange(fn)
    const { id } = await store.add(draft(picture(4, 4)))
    store.remove([id])
    expect(fn).toHaveBeenCalledTimes(2)
    off()
    store.clear()
    expect(fn).toHaveBeenCalledTimes(2)
  })
})

describe('privacidad', () => {
  it('con algo oculto, el original nunca llega al disco', async () => {
    const { store } = open(), px = plain(32, 32, 1, 2, 3), flat = plain(32, 32, 9, 9, 9), doc = withObjects(px, { ...redact, id: 'zona-oculta' })
    const { id } = await store.add(draft(px, { doc, flat }))
    await store.flush()
    expect(files()).toEqual([`${id}.final.png`])
    expect(everything()).not.toContain('zona-oculta')
    // Mientras siga abierta se puede editar
    expect((await store.get(id))!.base).toEqual(px)
    const again = await reopen(), full = (await again.get(id))!
    expect(full.base).toEqual(flat)
    expect(full.doc).toEqual(newDoc(32, 32))
  })
  it('al ocultar después, borra el original, el documento y el texto reconocido', async () => {
    const { store } = open(), px = picture(32, 32), flat = plain(20, 10, 9, 9, 9)
    const { id, rev } = await store.add(draft(px, { doc: withObjects(px, { ...arrow, id: 'marca-previa' }), flat: px }))
    store.setText(id, 'claveultrasecreta', rev)
    await store.flush()
    expect(files()).toHaveLength(2)
    for (const there of ['claveultrasecreta', 'marca-previa']) expect(everything()).toContain(there)
    const ref = await store.update(id, withObjects(px, redact), flat)
    expect(ref).toMatchObject({ width: 20, height: 10 })
    expect(files()).toEqual([`${id}.final.png`])
    expect(decodePng(readFileSync(join(dir(), 'img', files()[0]!)))).toEqual(flat)
    expect(store.text(id)).toBe('')
    expect(store.list({ text: 'claveultra' })).toEqual([])
    for (const gone of ['claveultrasecreta', 'marca-previa']) expect(everything()).not.toContain(gone)
  })
  it('un texto leído antes de tapar no se guarda después', async () => {
    const { store } = open(), px = picture(16, 16), { id, rev } = await store.add(draft(px))
    const next = await store.update(id, withObjects(px, redact), picture(16, 16, 2))
    store.setText(id, 'lo que se tapó', rev)
    expect(store.text(id)).toBe('')
    store.setText(id, 'lo que quedó', next.rev)
    expect(store.text(id)).toBe('lo que quedó')
  })
  it('lo tapado se puede deshacer mientras está abierta, y al cerrarla ya no', async () => {
    const { store } = open(), px = picture(16, 16), flat = picture(16, 16, 2), { id } = await store.add(draft(px))
    store.hold(id); store.hold(id)
    await store.update(id, withObjects(px, redact), flat)
    store.release(id)
    await store.flush()
    expect((await store.get(id))!.base).toEqual(px)
    store.release(id)
    await store.flush()
    expect(await store.get(id)).toMatchObject({ base: flat, doc: newDoc(16, 16) })
    expect(await store.flat(id)).toEqual(flat)
  })
  it('keepOriginal conserva todo', async () => {
    const { store } = open({ history: { keepOriginal: true } }), px = picture(16, 16), doc = withObjects(px, redact)
    const { id } = await store.add(draft(px, { doc, flat: picture(16, 16, 2) }))
    const again = await reopen({ history: { keepOriginal: true } })
    expect(await again.get(id)).toMatchObject({ doc })
  })
  it('dejar de conservar los originales borra los que ya estaban', async () => {
    const { store, settings } = open({ history: { keepOriginal: true } }), px = picture(16, 16), flat = picture(16, 16, 2)
    const hidden = await store.add(draft(px, { doc: withObjects(px, { ...redact, id: 'zona-oculta' }), flat })), open1 = await store.add(draft(px, { doc: withObjects(px, redact), flat }))
    const plainOne = await store.add(draft(px, { doc: withObjects(px, arrow), flat }))
    store.hold(open1.id)
    await store.flush()
    settings.set({ history: { keepOriginal: false } })
    await store.flush()
    expect(files()).toEqual([hidden.id, open1.id, plainOne.id].flatMap(id => id === hidden.id ? [`${id}.final.png`] : [`${id}.final.png`, `${id}.png`]).sort())
    expect(await store.get(hidden.id)).toMatchObject({ base: flat, doc: newDoc(16, 16) })
    expect(everything()).not.toContain('zona-oculta')
    store.release(open1.id)
    await store.flush()
    expect(files()).not.toContain(`${open1.id}.png`)
    const again = await reopen()
    expect(await again.get(open1.id)).toMatchObject({ base: flat, doc: newDoc(16, 16) })
    expect(await again.get(plainOne.id)).toMatchObject({ base: px })
  })
  it('al abrir termina de aplanar lo que quedó a medias en un cierre brusco', async () => {
    const { store } = open({ history: { keepOriginal: true } }), px = picture(16, 16), flat = picture(16, 16, 2)
    const hidden = await store.add(draft(px, { doc: withObjects(px, { ...redact, id: 'zona-oculta' }), flat })), plainOne = await store.add(draft(px, { doc: withObjects(px, arrow), flat }))
    const again = await reopen({ history: { keepOriginal: false } })
    await again.flush()
    expect(files()).toEqual([`${hidden.id}.final.png`, `${plainOne.id}.final.png`, `${plainOne.id}.png`].sort())
    expect(everything()).not.toContain('zona-oculta')
    expect(await again.get(hidden.id)).toMatchObject({ base: flat, doc: newDoc(16, 16) })
    expect(problems).toEqual([])
  })
  it('mientras no se puede leer la configuración no borra ni guarda nada, y después se pone al día', async () => {
    const { store } = open({ history: { keepOriginal: true, maxItems: 600 } }), px = picture(16, 16), flat = picture(16, 16, 2)
    const { id } = await store.add(draft(px, { doc: withObjects(px, redact), flat }))
    await store.flush(); store.close(); opened.pop()
    const file = join(t.dir, 'ajustes.json'), good = readFileSync(file, 'utf8').replace('"keepOriginal": true', '"keepOriginal": false')
    rmSync(file); mkdirSync(file)
    const settings = createSettings({ file, defaults: defaultSettings('win32', t.dir), onProblem: m => problems.push(m) })
    const again = createCaptures({ dir: dir(), settings, onProblem: m => problems.push(m) })
    opened.push(again)
    await again.add(draft(px))
    again.hold(id); again.release(id)
    await again.flush()
    expect(files()).toEqual([`${id}.final.png`, `${id}.png`])
    expect(again.list({})).toHaveLength(1)
    rmSync(file, { recursive: true }); writeFileSync(file, good)
    settings.set({})
    await again.flush()
    expect(files()).toEqual([`${id}.final.png`])
    expect(problems).toHaveLength(1)
  })
  it('con la configuración dañada o perdida no borra originales, ni después de cambiar otro ajuste', async () => {
    const { store } = open({ history: { keepOriginal: true } }), px = picture(16, 16), flat = picture(16, 16, 2)
    const { id } = await store.add(draft(px, { doc: withObjects(px, redact), flat }))
    await store.flush(); store.close(); opened.pop()
    const file = join(t.dir, 'ajustes.json'), both = [`${id}.final.png`, `${id}.png`]
    const start = () => {
      const settings = createSettings({ file, defaults: defaultSettings('win32', t.dir), used: () => true, onProblem: m => problems.push(m) })
      const store = createCaptures({ dir: dir(), settings, onProblem: m => problems.push(m) })
      opened.push(store)
      return { settings, store }
    }
    for (const lose of [() => writeFileSync(file, '{"v":1,'), () => rmSync(file), () => { rmSync(file); mkdirSync(file) }]) {
      lose()
      const first = start()
      if (statSync(file).isDirectory()) { rmSync(file, { recursive: true }); writeFileSync(file, '{') }
      first.settings.set({ liteAutoSave: true })
      await first.store.flush(); first.store.close(); opened.pop()
      const second = start()
      await second.store.flush(); second.store.close(); opened.pop()
      expect(files()).toEqual(both)
    }
  })
  it('no borra el original si la imagen aplanada está dañada', async () => {
    const { store } = open({ history: { keepOriginal: true } }), px = picture(16, 16), flat = picture(16, 16, 2)
    const [one, two] = [await store.add(draft(px, { doc: withObjects(px, redact), flat })), await store.add(draft(px, { doc: withObjects(px, redact), flat }))]
    await store.flush(); store.close(); opened.pop()
    const bad = join(dir(), 'img', `${one.id}.final.png`)
    writeFileSync(bad, readFileSync(bad).subarray(0, 60))
    const { store: again, settings } = open({ history: { keepOriginal: false } })
    await again.flush()
    expect(files()).toEqual([`${one.id}.final.png`, `${one.id}.png`, `${two.id}.final.png`].sort())
    expect(problems).toEqual([expect.stringContaining('se conserva su original')])
    // Rehacerla desde el editor alcanza para que se vaya el original
    again.hold(one.id)
    expect(await again.get(one.id)).toMatchObject({ base: px })
    await again.update(one.id, withObjects(px, redact), flat)
    again.release(one.id)
    await again.flush()
    expect(files()).toEqual([`${one.id}.final.png`, `${two.id}.final.png`].sort())
    // Con la imagen aplanada todavía en memoria se vuelve a escribir sola
    settings.set({ history: { keepOriginal: true } })
    const three = await again.add(draft(px, { doc: withObjects(px, redact), flat }))
    await again.flush()
    const last = join(dir(), 'img', `${three.id}.final.png`)
    writeFileSync(last, 'roto')
    settings.set({ history: { keepOriginal: false } })
    await again.flush()
    expect(files()).not.toContain(`${three.id}.png`)
    expect(decodePng(readFileSync(last))).toEqual(flat)
    expect(problems).toHaveLength(1)
  })
  it('dejar de conservar los originales mientras se agrega una captura no deja a la vista lo tapado', async () => {
    const { store, settings } = open({ history: { keepOriginal: true } }), px = picture(16, 16), flat = picture(16, 16, 2)
    let free = (): void => {}
    control.hold = new Promise(r => { free = r })
    const adding = store.add(draft(px, { doc: withObjects(px, redact), flat }))
    settings.set({ history: { keepOriginal: false } })
    await new Promise(r => setTimeout(r, 20))
    free(); control.hold = null
    const { id } = await adding
    await store.flush()
    for (const name of files()) expect(decodePng(readFileSync(join(dir(), 'img', name)))).toEqual(flat)
    expect(await (await reopen()).flat(id)).toEqual(flat)
  })
  it('se niega a guardar una edición sin su imagen final', async () => {
    const { store } = open(), px = picture(16, 16)
    await expect(store.add(draft(px, { doc: withObjects(px, redact) }))).rejects.toThrow('Falta la imagen final')
    const { id } = await store.add(draft(px))
    await expect(store.update(id, withObjects(px, redact), null)).rejects.toThrow('Falta la imagen final')
    expect((await store.get(id))!.doc.objs).toEqual([])
  })
  it('borrar elimina archivos y rastros de la base', async () => {
    const { store } = open(), { id, rev } = await store.add(draft(picture(8, 8), { meta: meta({ title: 'titulomuyprivado' }) }))
    store.setText(id, 'textomuyprivado', rev)
    expect(everything()).toContain('textomuyprivado')
    store.remove([id])
    await store.flush()
    expect(files()).toEqual([])
    expect(await store.get(id)).toBeNull()
    for (const gone of ['titulomuyprivado', 'textomuyprivado']) expect(everything()).not.toContain(gone)
  })
  it('historial desactivado = solo memoria', async () => {
    const { store, settings } = open({ history: { enabled: false } }), px = picture(8, 8), { id, stored } = await store.add(draft(px))
    // Encender el historial después no guarda las que ya estaban abiertas
    settings.set({ history: { enabled: true } })
    expect([stored, (await store.get(id))!.stored]).toEqual([false, false])
    const { rev } = await store.update(id, withObjects(px, arrow), picture(8, 8, 2))
    store.setText(id, 'hola', rev)
    await store.flush()
    expect(files()).toEqual([])
    expect(store.list({})).toEqual([])
    expect(await store.flat(id)).toEqual(picture(8, 8, 2))
    expect(store.text(id)).toBe('hola')
    expect(store.thumb(id)).not.toBeNull()
  })
  it('vaciar el historial no toca las que viven solo en memoria', async () => {
    const { store, settings } = open(), px = picture(8, 8), kept = await store.add(draft(px))
    settings.set({ history: { enabled: false } })
    const loose = await store.add(draft(px)), flat = picture(8, 8, 2)
    store.hold(loose.id)
    store.clear()
    await store.flush()
    expect([await store.get(kept.id), store.list({}), files()]).toEqual([null, [], []])
    expect((await store.get(loose.id))?.base).toEqual(px)
    await store.update(loose.id, withObjects(px, arrow), flat)
    expect(await store.flat(loose.id)).toEqual(flat)
  })
  it('no acepta ids con rutas', async () => {
    const { store } = open()
    writeFileSync(join(t.dir, 'ajeno.png'), 'x')
    for (const id of ['../../ajeno', '..\\..\\ajeno', 'C:/x', '', "' OR 1=1"]) {
      expect(await store.get(id)).toBeNull()
      expect(await store.flat(id)).toBeNull()
      expect(store.thumb(id)).toBeNull()
      store.remove([id])
      await expect(store.update(id, newDoc(1, 1), picture(1, 1))).rejects.toThrow('ya no está')
    }
    expect(existsSync(join(t.dir, 'ajeno.png'))).toBe(true)
  })
})

describe('memoria y fallos', () => {
  it('la que está abierta no se suelta ni la saca el límite del historial', async () => {
    const { store } = open({ history: { maxItems: 1 } }, { count: 2, bytes: 1e9 }), px = picture(16, 16), { id } = await store.add(draft(px))
    store.hold(id)
    for (let i = 0; i < 4; i++) await store.add(draft(picture(4, 4, i)))
    await store.flush()
    await store.update(id, withObjects(px, arrow), picture(16, 16, 3))
    expect(store.list({}).map(x => x.id)).toContain(id)
    store.release(id)
    await store.flush()
    expect(store.list({}).map(x => x.id)).not.toContain(id)
    expect(files()).toHaveLength(1)
  })
  it('suelta las viejas y las relee del disco', async () => {
    const { store } = open({}, { count: 2, bytes: 1e9 }), refs = []
    for (let i = 0; i < 5; i++) refs.push(await store.add(draft(picture(16, 16, i))))
    await store.flush()
    for (const [i, r] of refs.entries()) expect((await store.get(r.id))!.base).toEqual(picture(16, 16, i))
  })
  it('una edición vieja de una captura ya aplanada solo cambia la imagen final', async () => {
    const { store } = open({}, { count: 2, bytes: 1e9 }), px = picture(64, 64), small = plain(20, 20, 5, 5, 5)
    const { id } = await store.add(draft(px, { doc: withObjects(px, redact), flat: small }))
    for (let i = 0; i < 4; i++) await store.add(draft(picture(4, 4, i)))
    await store.flush()
    const ref = await store.update(id, withObjects(px, arrow), plain(64, 64, 7, 7, 7))
    expect(ref).toMatchObject({ width: 64, height: 64 })
    expect((await store.get(id))!.base).toEqual(plain(64, 64, 7, 7, 7))
  })
  it('sobrevive a archivos que faltan o están rotos', async () => {
    const { store } = open(), px = picture(16, 16), a = await store.add(draft(px)), b = await store.add(draft(px, { doc: withObjects(px, arrow), flat: picture(16, 16, 2) })), c = await store.add(draft(px))
    await store.flush()
    unlinkSync(join(dir(), 'img', `${a.id}.png`))
    unlinkSync(join(dir(), 'img', `${b.id}.png`))
    writeFileSync(join(dir(), 'img', `${c.id}.png`), 'roto')
    const again = await reopen()
    expect(await again.get(a.id)).toBeNull()
    expect((await again.get(b.id))!.base).toEqual(picture(16, 16, 2))
    expect(await again.flat(c.id)).toBeNull()
    expect(again.list({})).toHaveLength(3)
    await expect(again.update(a.id, newDoc(16, 16), null)).rejects.toThrow('ya no está')
  })
  it('si falta la versión editada, no entrega la original', async () => {
    const { store } = open({ history: { keepOriginal: true } }), px = picture(16, 16), { id } = await store.add(draft(px, { doc: withObjects(px, redact), flat: picture(16, 16, 2) }))
    await store.flush()
    unlinkSync(join(dir(), 'img', `${id}.final.png`))
    expect(await (await reopen({ history: { keepOriginal: true } })).flat(id)).toBeNull()
  })
  it('al abrir limpia restos de un cierre brusco', async () => {
    const { store } = open(), { id } = await store.add(draft(picture(8, 8)))
    await store.flush()
    writeFileSync(join(dir(), 'img', `${id}.final.png`), 'sobra')
    writeFileSync(join(dir(), 'img', '000000000aaaaaaaaaa.png'), 'huérfana')
    writeFileSync(join(dir(), 'img', `${id}.png.ab12.tmp`), 'a medias')
    await reopen()
    expect(files()).toEqual([`${id}.png`])
  })
  it('una base dañada se aparta y se recuperan las imágenes', async () => {
    const { store } = open(), px = picture(24, 12), { id, createdAt } = await store.add(draft(px))
    await store.flush(); store.close(); opened.pop()
    for (const f of readdirSync(dir())) if (/-(wal|shm)$/.test(f)) rmSync(join(dir(), f))
    writeFileSync(join(dir(), 'historial.db'), 'esto no es una base de datos '.repeat(200))
    const again = open().store
    await again.flush()
    expect(problems.join()).toContain('dañado')
    expect(again.list({})).toMatchObject([{ id, createdAt, width: 24, height: 12 }])
    expect(again.thumb(id)).not.toBeNull()
    expect((await again.get(id))!.base).toEqual(px)
    const kept = (): boolean => readdirSync(dir()).some(f => f.includes('.danada-'))
    expect(kept()).toBe(true)
    // Puede tener el texto de lo que ahora se tapa
    await again.update(id, withObjects(px, redact), picture(24, 12, 2))
    expect(kept()).toBe(false)
  })
  it('la copia de una base dañada se borra al abrir bien la vez siguiente', async () => {
    open()
    writeFileSync(join(dir(), 'historial.db.danada-1'), 'x'); writeFileSync(join(dir(), 'historial.db-wal.danada-1'), 'x')
    await reopen()
    expect(readdirSync(dir()).filter(f => f.includes('.danada-'))).toEqual([])
  })
  describe('disco que no deja escribir', () => {
    const img = (): string => join(dir(), 'img')
    const block = (): void => { rmSync(img(), { recursive: true }); writeFileSync(img(), 'no es una carpeta') }
    it('una captura nueva queda en memoria y no deja una fila rota', async () => {
      const { store } = open(), px = picture(16, 16)
      block()
      const { id } = await store.add(draft(px))
      await store.flush()
      expect(problems.join()).toContain('queda solo en memoria')
      expect(store.list({})).toEqual([])
      expect((await store.get(id))!.base).toEqual(px)
      rmSync(img())
      const b = await store.add(draft(px))
      await store.flush()
      expect(files()).toEqual([`${b.id}.png`])
    })
    it('una edición sigue en memoria, avisa una vez y se guarda cuando se puede', async () => {
      const { store } = open({}, { count: 1, bytes: 1 }), px = picture(16, 16), flat = picture(16, 16, 2), { id } = await store.add(draft(px))
      await store.flush()
      block()
      await store.update(id, withObjects(px, arrow), picture(16, 16, 3))
      await store.update(id, withObjects(px, arrow, redact), flat)
      await store.update(id, withObjects(px, arrow, redact), flat)
      expect(problems).toHaveLength(2)
      expect(problems[1]).toContain('Lo que ocultaste sigue a la vista')
      expect(await store.flat(id)).toEqual(flat)
      await store.flush()
      expect([store.late(), store.loose(id)]).toEqual([[{ id, exposed: true }], false])
      rmSync(img())
      expect(await (await reopen()).flat(id)).toEqual(flat)
      expect(files()).toEqual([`${id}.final.png`])
    })
  })
  it('si la carpeta no sirve, sigue en memoria y avisa', async () => {
    writeFileSync(join(t.dir, 'historial'), 'es un archivo')
    const { store } = open(), { id } = await store.add(draft(picture(4, 4)))
    expect(problems.join()).toContain('solo en memoria')
    expect(await store.get(id)).not.toBeNull()
    expect(store.list({})).toEqual([])
  })
  it('rechaza píxeles que no coinciden con las medidas', async () => {
    const { store } = open()
    await expect(store.add(draft({ width: 10, height: 10, data: new Uint8Array(4) }))).rejects.toThrow('no es válida')
  })
})
