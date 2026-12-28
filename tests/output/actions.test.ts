import { join } from 'node:path'
import { existsSync, writeFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DeepPartial, Settings } from '../../src/shared/settings'
import type { Action, CaptureMeta, Recognition, ToastData, Together } from '../../src/shared/types'
import type { CaptureStore, Shell } from '../../src/main/contracts'
import { createReader } from '../../src/main/recognize/reader'
import { createActions } from '../../src/main/output/actions'
import { createExporter } from '../../src/main/output/exporter'
import { createCaptures } from '../../src/main/store/captures'
import type { Send } from '../../src/main/share/http'
import { createUploader } from '../../src/main/share/uploader'
import { clipboard, copied, dialog } from './electron-falso'
import { draft, meta, picture, settingsIn, tempDir } from './apoyo'

/** Una carpeta que no se puede crear. */
const NOWHERE = process.platform === 'win32' ? 'Q:\\nada' : '/dev/null/nada'

vi.mock('electron', () => import('./electron-falso'))
vi.mock('../../src/main/output/worker?nodeWorker', () => import('./worker-falso'))

let t: ReturnType<typeof tempDir>, stores: CaptureStore[]
beforeEach(() => { t = tempDir(); stores = []; copied.text = ''; copied.items = []; dialog.showSaveDialog.mockReset() })
afterEach(async () => { for (const s of stores) { await s.flush(); s.close() } t.clean() })

async function setup(patch: DeepPartial<Settings> = {}, m: Partial<CaptureMeta> = {}) {
  const settings = settingsIn(t.dir, { output: { template: 'Captura' }, ...patch, share: { host: 'catbox', ...patch.share } }), store = createCaptures({ dir: join(t.dir, 'h'), settings })
  stores.push(store)
  const toasts: ToastData[] = [], asked: string[] = [], answers: number[] = [], sent: string[] = [], picks: (DeepPartial<Settings['share']> | null)[] = [], kept: string[] = []
  const group: { together: Together | null } = { together: null }
  const shell = {
    toast: (d: ToastData) => { toasts.push(d) }, pin: vi.fn(), openFull: vi.fn(),
    ask: async (o: { message: string }) => { asked.push(o.message); return answers.shift() ?? 0 }
  } satisfies Shell
  const web = { reply: 'https://img.test/a.png', status: 200, once: [] as number[] }
  const send: Send = async r => {
    sent.push(`${r.method} ${new URL(r.url).host} ${/filename="([^"]+)"/.exec(r.body?.toString('latin1') ?? '')?.[1] ?? ''}`)
    if (r.url.includes('is.gd')) return { status: 200, headers: {}, body: '{"shorturl":"https://is.gd/q"}', location: null }
    if (r.url.includes('da.gd')) return { status: 500, headers: {}, body: '', location: null }
    return { status: web.once.shift() ?? web.status, headers: {}, body: web.reply, location: null }
  }
  const seen: Recognition = { text: 'Hola mundo', lines: [], codes: [], engine: 'windows' }
  const uploader = createUploader({ settings, send, ask: shell.ask, secrets: { set: async () => undefined, get: async () => null, has: () => false } })
  const exporter = createExporter({ store, settings })
  const reader = createReader({ store, settings, recognizer: { recognize: async () => seen, engine: async () => 'windows' }, busy: () => true, log: () => undefined })
  const actions = createActions({ store, settings, exporter, uploader, shell, reader, chooseHost: async () => {
    asked.push('¿A dónde?')
    // Todas llegan a preguntar antes de la respuesta
    if (group.together) await new Promise(r => setTimeout(r, 10))
    const share = picks.shift()
    if (share) settings.set({ share })
    return { ok: Boolean(share), host: settings.get().share.host, together: group.together ?? { size: 1, links: [], removals: [], failed: [], refused: [], missed: 0, kept: 0, last: Promise.resolve() } }
  }, keep: id => { kept.push(id) } })
  const px = picture(30, 20), { id } = await store.add(draft(px, { meta: meta(m) }))
  return { kept, group, settings, store, shell, toasts, asked, answers, picks, sent, web, seen, actions, exporter, id, px, folder: join(t.dir, 'Capturas') }
}

describe('acciones', () => {
  it('copiar y guardar dan un solo aviso con miniatura y ruta', async () => {
    const { actions, id, toasts, folder, store } = await setup(), path = join(folder, 'Captura.png')
    expect(await actions.runAll(id, ['copy', 'save'])).toEqual([{ action: 'copy', ok: true }, { action: 'save', ok: true, path }])
    expect(toasts).toEqual([{ id, kind: 'ok', title: 'Captura copiada y guardada', detail: path, path, thumb: expect.stringMatching(/^data:image/) as string }])
    expect(existsSync(path)).toBe(true)
    expect(copied.items).toHaveLength(1)
    expect(store.list({})[0]!.path).toBe(path)
  })
  it('sigue después de un fallo y lo cuenta', async () => {
    const { actions, id, toasts, shell } = await setup({ output: { folder: NOWHERE } })
    const r = await actions.runAll(id, ['save', 'copy', 'edit'])
    expect(r.map(x => x.ok)).toEqual([false, true, true])
    expect(toasts).toHaveLength(1)
    expect(toasts[0]).toMatchObject({ kind: 'error', title: 'Captura copiada y abierta, pero no se pudo guardar' })
    expect(toasts[0]!.detail).toContain(NOWHERE)
    expect(shell.openFull).toHaveBeenCalledWith({ section: 'editor', captureId: id })
    clipboard.write.mockRejectedValueOnce(new Error('x'))
    await actions.runAll(id, ['copy'])
    expect(toasts[1]!.title).toBe('No se pudo copiar la captura')
  })
  it('cuenta en el aviso lo que hay que saber de la captura', async () => {
    const { actions, id, toasts } = await setup()
    await actions.runAll(id, ['copy'], 'Salió con lo que la tapaba.')
    await actions.runAll(id, ['pin'], 'Salió con lo que la tapaba.')
    await actions.runAll(id, ['text'], 'Salió con lo que la tapaba.')
    expect(toasts.map(x => [x.title, x.detail])).toEqual(['Captura copiada', 'Captura fijada', 'Texto copiado'].map(x => [x, 'Salió con lo que la tapaba.']))
  })
  it('sin avisos solo se muestran los errores', async () => {
    const { actions, id, toasts, settings } = await setup({ ui: { toast: false } })
    await actions.runAll(id, ['copy'])
    expect(toasts).toEqual([])
    settings.set({ output: { folder: NOWHERE } })
    await actions.runAll(id, ['save'])
    expect(toasts).toHaveLength(1)
  })
  it('sin acciones automáticas dice dónde quedó la captura', async () => {
    const on = await setup(), off = await setup({ history: { enabled: false }, ui: { toast: false } })
    await on.actions.runAll(on.id, [], 'Salió con lo que la tapaba.')
    expect(on.toasts).toEqual([{ id: on.id, kind: 'ok', title: 'Captura guardada en el historial', detail: 'Salió con lo que la tapaba.', thumb: expect.any(String) as string }])
    on.settings.set({ ui: { toast: false } })
    await on.actions.runAll(on.id, [])
    expect(on.toasts).toHaveLength(1)
    // Si no quedó en ningún lado se avisa siempre, y desde el aviso se puede abrir
    await off.actions.runAll(off.id, [])
    expect(off.toasts).toMatchObject([{ id: off.id, kind: 'error', title: 'La captura no quedó guardada' }])
  })
  it('fijar usa el lugar original solo si coincide el tamaño', async () => {
    const region = { x: -100, y: 5, w: 30, h: 20 }, a = await setup({}, { region, scaleFactor: 1.5 })
    await a.actions.runAll(a.id, ['pin'])
    expect(a.shell.pin).toHaveBeenLastCalledWith(a.px, 1.5, region)
    expect(a.toasts).toEqual([])
    await a.store.update(a.id, { v: 1, crop: { x: 0, y: 0, w: 5, h: 5 }, turns: 0, scale: 1, objs: [] }, picture(5, 5))
    await a.actions.run(a.id, 'pin')
    expect(a.shell.pin).toHaveBeenLastCalledWith(picture(5, 5), 1.5)
  })
  it('texto: copia y guarda lo reconocido, o avisa que no hay', async () => {
    const { actions, id, store, seen, toasts } = await setup()
    expect(await actions.runAll(id, ['text'])).toMatchObject([{ ok: true }])
    expect(copied.text).toBe('Hola mundo')
    expect(store.text(id)).toBe('Hola mundo')
    expect(toasts[0]!.title).toBe('Texto copiado')
    seen.text = ''
    seen.codes = [{ format: 'QRCode', text: 'https://qr.test', points: [] }]
    expect(await actions.run(id, 'text')).toMatchObject({ ok: true, message: 'Se copió el contenido del código.' })
    expect(copied.text).toBe('https://qr.test')
    seen.codes = []
    expect(await actions.run(id, 'text')).toMatchObject({ ok: false, message: 'No se encontró texto en la captura.' })
  })
  it('guardar como: formato por extensión, cancelar y nombre sin extensión', async () => {
    const { actions, id } = await setup(), pick = (filePath: string, canceled = false) => dialog.showSaveDialog.mockResolvedValueOnce({ filePath, canceled })
    pick('', true)
    expect(await actions.run(id, 'save-as')).toEqual({ action: 'save-as', ok: false, cancelled: true })
    pick(join(t.dir, 'uno.pdf'))
    expect(await actions.run(id, 'save-as')).toMatchObject({ ok: true, path: join(t.dir, 'uno.pdf') })
    const opts = dialog.showSaveDialog.mock.calls[0]![0] as { defaultPath: string; filters: { extensions: string[] }[] }
    expect(opts.defaultPath).toBe(join(t.dir, 'Capturas', 'Captura.png'))
    expect(opts.filters.map(f => f.extensions[0])).toEqual(['png', 'jpg', 'bmp', 'gif', 'tiff', 'pdf'])
    pick(join(t.dir, 'v1.2'))
    expect(await actions.run(id, 'save-as')).toMatchObject({ path: join(t.dir, 'v1.2.png') })
    writeFileSync(join(t.dir, 'dos.png'), 'ajeno')
    pick(join(t.dir, 'dos'))
    expect(await actions.run(id, 'save-as')).toMatchObject({ ok: false, message: expect.stringContaining('Ya existe dos.png') as string })
  })
})

describe('subir', () => {
  it('usa el nombre configurado, sin la ventana, y el número del archivo guardado', async () => {
    const { actions, id, sent } = await setup({ output: { template: 'Informe {ventana} {contador} {ancho}', counter: 7 }, share: { accepted: ['catbox'] } }, { title: 'Sueldos' })
    const [saved] = await actions.runAll(id, ['save', 'upload'])
    expect(saved!.path).toContain('Informe Sueldos 7 30')
    expect(sent).toEqual(['POST catbox.moe Informe_7_30.png'])
  })
  it('pide permiso la primera vez, copia el enlace y lo registra', async () => {
    const { actions, id, asked, answers, sent, toasts, store } = await setup()
    answers.push(1)
    expect(await actions.runAll(id, ['upload'])).toEqual([{ action: 'upload', ok: false, cancelled: true }])
    expect([sent, toasts]).toEqual([[], []])
    expect(await actions.runAll(id, ['upload'])).toEqual([{ action: 'upload', ok: true, url: 'https://img.test/a.png' }])
    expect(asked).toEqual(['¿Subir la captura a Catbox?', '¿Subir la captura a Catbox?'])
    expect(sent).toEqual(['POST catbox.moe Captura.png'])
    expect(toasts.map(x => [x.kind, x.title])).toEqual([['progress', 'Subiendo a Catbox…'], ['ok', 'Enlace copiado']])
    expect(copied.text).toBe('https://img.test/a.png')
    expect(store.list({})[0]!.url).toBe('https://img.test/a.png')
    expect(store.list({})[0]!.expiresAt ?? null).toBeNull()
  })
  it('sin historial, el enlace de borrado se muestra en el momento', async () => {
    const custom = { id: 'propio-1', name: 'Mío', builtin: false, method: 'POST', url: 'https://mio.test/', body: 'multipart', urlTemplate: '{json:u}', deleteTemplate: '{json:d}', notice: '' } as const
    const share = { host: 'propio-1', custom: [custom], accepted: ['propio-1'] }
    const off = await setup({ history: { enabled: false }, share }), reply = JSON.stringify({ u: 'https://mio.test/a', d: 'https://mio.test/borrar' })
    off.web.reply = reply
    expect(await off.actions.runAll(off.id, ['upload'])).toMatchObject([{ ok: true, deleteUrl: 'https://mio.test/borrar' }])
    expect(off.toasts.at(-1)).toMatchObject({ kind: 'ok', deleteUrl: 'https://mio.test/borrar' })
    const on = await setup({ history: { enabled: true }, share })
    on.web.reply = reply
    expect((await on.actions.run(on.id, 'upload')).deleteUrl).toBeUndefined()
    expect(on.store.list({})[0]!.removals).toEqual([{ url: 'https://mio.test/a', deleteUrl: 'https://mio.test/borrar' }])
  })
  it('un fallo de subida cierra el "Subiendo…" con un error', async () => {
    const { actions, id, web, toasts } = await setup()
    web.status = 503
    await actions.runAll(id, ['upload', 'copy'])
    expect(toasts.at(-1)).toMatchObject({ kind: 'error', title: 'Captura copiada, pero no se pudo subir' })
    expect(copied.items).toHaveLength(1)
  })
  it('si el servicio no la recibe, deja elegir otro', async () => {
    const { actions, id, web, toasts, picks, asked, sent, settings } = await setup({ share: { accepted: ['catbox', 'tmpfiles'] } })
    web.once.push(412, 412)
    expect(await actions.run(id, 'upload')).toMatchObject({ ok: false, refused: true, message: expect.stringContaining('error 412') as string })
    await actions.runAll(id, ['copy', 'upload'])
    expect(toasts.at(-1)).toMatchObject({ kind: 'error', refused: [{ id, saved: false }], title: 'Captura copiada, pero no se pudo subir' })
    expect(asked).toEqual([])
    // Aunque el de siempre esté listo, pregunta; y desistir no dice que se perdió algo
    const n = toasts.length
    expect(await actions.runAll(id, ['upload'], undefined, { saved: false })).toEqual([{ action: 'upload', ok: false, cancelled: true }])
    expect([asked, toasts.length]).toEqual([['¿A dónde?'], n])
    web.reply = '{"data":{"url":"https://tmpfiles.org/1/captura.png"}}'
    picks.push({ host: 'tmpfiles' })
    expect(await actions.run(id, 'upload', true)).toEqual({ action: 'upload', ok: true, url: 'https://tmpfiles.org/1/captura.png' })
    expect([sent.at(-1), settings.get().share.host]).toEqual(['POST tmpfiles.org Captura.png', 'tmpfiles'])
  })
  it('sin historial, desistir de otro intento avisa solo si no quedó en ningún lado', async () => {
    const kept = await setup({ history: { enabled: false } }), lost = await setup({ history: { enabled: false } })
    kept.web.once.push(412); lost.web.once.push(412)
    // Solo copiada no alcanza: para elegir el servicio puede hacer falta copiar una clave
    await kept.actions.runAll(kept.id, ['save', 'upload']); await lost.actions.runAll(lost.id, ['copy', 'upload'])
    for (const s of [kept, lost]) await s.actions.runAll(s.id, ['upload'], undefined, { saved: s.toasts.at(-1)!.refused![0]!.saved })
    expect([kept.store.loose(kept.id), lost.store.loose(lost.id)]).toEqual([false, true])
    expect(kept.toasts.at(-1)!.title).toBe('Captura guardada, pero no se pudo subir')
    expect(lost.toasts.at(-1)!.title).toBe('La captura no quedó guardada')
  })
  it('en grupo, ofrece otro servicio para todas, y la guardada no pasa por perdida', async () => {
    const a = await setup({ share: { host: '', accepted: ['catbox'] }, history: { enabled: false } }), other = await a.store.add(draft(a.px, { meta: meta({}) }))
    a.group.together = { size: 2, links: [], removals: [], failed: [], refused: [], missed: 0, kept: 0, last: Promise.resolve() }
    a.picks.push({ host: 'catbox' }, { host: 'catbox' }); a.web.once.push(412, 412)
    await Promise.all([a.actions.runAll(a.id, ['upload'], undefined, { saved: true }), a.actions.runAll(other.id, ['upload'])])
    expect(a.toasts.at(-1)).toMatchObject({ kind: 'error', title: 'No se subieron 2 capturas', refused: [{ id: a.id, saved: true }, { id: other.id, saved: false }] })
    expect(a.kept).toEqual([other.id])
    // Guardar después de subir también cuenta
    const b = await setup({ share: { host: '', accepted: ['catbox'] }, history: { enabled: false } }), last = await b.store.add(draft(b.px, { meta: meta({}) }))
    b.group.together = { size: 2, links: [], removals: [], failed: [], refused: [], missed: 0, kept: 0, last: Promise.resolve() }
    b.picks.push({ host: 'catbox' }, { host: 'catbox' }); b.web.once.push(412, 412)
    await Promise.all([b.id, last.id].map(id => b.actions.runAll(id, ['upload', 'save'])))
    expect([b.toasts.at(-1)!.refused!.map(r => r.saved), b.kept]).toEqual([[true, true], []])
  })
  it('sube lo que haya al terminar de elegir, no lo de antes', async () => {
    const a = await setup({ share: { host: '', accepted: ['catbox'] }, history: { enabled: false } }), seen: number[] = [], encode = a.exporter.encode
    a.exporter.encode = (px, ...rest) => { seen.push(px.width); return encode(px, ...rest) }
    a.group.together = { size: 1, links: [], removals: [], failed: [], refused: [], missed: 0, kept: 0, last: Promise.resolve() }
    a.picks.push({ host: 'catbox' })
    const job = a.actions.run(a.id, 'upload'), { doc } = (await a.store.get(a.id))!
    await a.store.update(a.id, { ...doc, crop: { x: 0, y: 0, w: 12, h: 20 } }, picture(12, 20))
    expect(await job).toMatchObject({ ok: true })
    expect([seen, a.store.loose(a.id)]).toEqual([[12], false])
  })
  it('sin permiso o sin clave no ofrece otro: el problema no es del servicio', async () => {
    const { actions, id, picks } = await setup({ share: { host: '' } })
    picks.push({ host: 'imgbb' })
    expect((await actions.run(id, 'upload')).refused).toBeUndefined()
  })
  it('acorta si está activado y, si no puede, deja el enlace completo', async () => {
    const a = await setup({ share: { shorten: true } })
    expect(await a.actions.run(a.id, 'upload')).toEqual({ action: 'upload', ok: true, url: 'https://is.gd/q' })
    expect(a.asked).toHaveLength(2)
    expect(a.store.list({})[0]!.url).toBe('https://is.gd/q')
    const b = await setup({ share: { shorten: true, accepted: ['catbox'] } })
    b.answers.push(1)
    expect(await b.actions.run(b.id, 'upload')).toMatchObject({ ok: true, url: 'https://img.test/a.png', message: expect.stringContaining('Se copió el enlace completo') as string })
    expect(copied.text).toBe('https://img.test/a.png')
  })
  it('el que viene de fábrica se muestra la primera vez, y después sube directo', async () => {
    const { actions, id, asked, sent, picks, web, store } = await setup({ share: { host: 'tmpfiles' } })
    web.reply = '{"data":{"url":"https://tmpfiles.org/1/a.png"}}'
    picks.push({ accepted: ['tmpfiles'] })
    for (let n = 0; n < 2; n++) expect(await actions.run(id, 'upload')).toMatchObject({ ok: true, url: 'https://tmpfiles.org/1/a.png' })
    expect([asked, sent]).toEqual([['¿A dónde?'], ['POST tmpfiles.org Captura.png', 'POST tmpfiles.org Captura.png']])
    expect(store.list({})[0]!.expiresAt).toBeGreaterThan(Date.now())
  })
  it('sin servicio, sin clave o con uno que ya no está, primero hace elegir', async () => {
    for (const host of ['', 'imgbb', 'borrado']) {
      const { actions, id, asked, sent, picks, toasts } = await setup({ share: { host } })
      expect(await actions.runAll(id, ['upload'])).toEqual([{ action: 'upload', ok: false, cancelled: true }])
      expect([asked, sent, toasts]).toEqual([['¿A dónde?'], [], []])
      picks.push({ host: 'catbox', accepted: ['catbox'] })
      expect(await actions.run(id, 'upload')).toMatchObject({ ok: true, url: 'https://img.test/a.png' })
      expect([asked, sent]).toEqual([['¿A dónde?', '¿A dónde?'], ['POST catbox.moe Captura.png']])
      expect(await actions.run(id, 'upload')).toMatchObject({ ok: true })
      expect(asked).toHaveLength(2)
    }
  })
  it('si lo elegido tampoco sirve, lo dice', async () => {
    const { actions, id, picks, sent } = await setup({ share: { host: '' } })
    picks.push({ host: 'imgbb' })
    expect(await actions.run(id, 'upload')).toMatchObject({ ok: false, message: 'Falta la clave de ImgBB. Cargala en Compartir.' })
    expect(sent).toEqual([])
  })
  it('cancelada y sin historial, avisa cómo no perderla', async () => {
    const { actions, id, toasts } = await setup({ share: { host: '' }, history: { enabled: false } })
    await actions.runAll(id, ['upload'])
    expect(toasts).toMatchObject([{ id, kind: 'error', title: 'La captura no quedó guardada', detail: 'No está en el historial. Abrila con Editar para no perderla.' }])
  })
  it('si el PNG no entra, ofrece JPG', async () => {
    const custom = { id: 'propio-1', name: 'Chico', builtin: false, method: 'POST', url: 'https://chico.test/', body: 'multipart', urlTemplate: '{response}', notice: '', maxBytes: 200 } as const
    const { actions, id, asked, sent, answers } = await setup({ share: { host: 'propio-1', custom: [custom], accepted: ['propio-1'] } })
    answers.push(1)
    expect(await actions.run(id, 'upload')).toMatchObject({ cancelled: true })
    expect(await actions.run(id, 'upload')).toMatchObject({ ok: true })
    expect(asked[0]).toContain('supera el máximo de Chico')
    expect(sent).toEqual(['POST chico.test Captura.jpg'])
  })
})

describe('subidas que esperaron juntas', () => {
  const together = (): Together => ({ size: 2, links: [], removals: [], failed: [], refused: [], missed: 0, kept: 0, last: Promise.resolve() })
  async function pair(picked: boolean, all: Action[] = ['upload']) {
    const a = await setup({ history: { enabled: false }, share: { host: '' } }), other = await a.store.add(draft(picture(9, 9)))
    a.group.together = together()
    a.picks.push(...(picked ? [{ host: 'catbox' }, { host: 'catbox' }] : [null, null]))
    return { ...a, other: other.id, go: () => { a.settings.set({ share: { host: '' } }); return Promise.all([a.actions.runAll(a.id, all), a.actions.runAll(other.id, all)]) } }
  }
  it('van de a una, y el último aviso y el portapapeles tienen todos los enlaces', async () => {
    const a = await pair(true)
    await a.go()
    expect(a.sent.filter(s => s.startsWith('POST'))).toHaveLength(2)
    expect(copied.text).toBe('https://img.test/a.png\nhttps://img.test/a.png')
    expect(a.toasts.at(-1)).toMatchObject({ kind: 'ok', title: '2 enlaces copiados', url: copied.text })
    expect(a.kept).toEqual([])
  })
  it('al cancelar, las que no están en el historial quedan en el editor y un aviso las cuenta', async () => {
    const a = await pair(false)
    await a.go()
    expect(a.kept).toEqual([a.id, a.other])
    expect(a.toasts.at(-1)).toMatchObject({ kind: 'error', title: 'No se subieron 2 capturas' })
  })
  it('una guardada en un archivo no hace falta retenerla', async () => {
    const a = await pair(false, ['upload', 'save'])
    await a.go()
    expect(a.kept).toEqual([])
  })
  it('si fallan, no se pierde ninguna', async () => {
    const a = await pair(true)
    a.web.status = 500
    await a.go()
    expect(a.kept).toEqual([a.id, a.other])
    expect(a.toasts.at(-1)).toMatchObject({ kind: 'error', title: 'No se subieron 2 capturas' })
    expect(a.toasts.at(-1)!.detail).toContain('Hay 2 que no están en el historial')
  })
  it('van al servicio aceptado aunque mientras tanto se elija otro', async () => {
    const a = await pair(true), job = a.go()
    await vi.waitFor(() => expect(a.sent.length).toBeGreaterThan(0))
    a.settings.set({ share: { host: 'basepic', accepted: ['catbox', 'basepic'] } })
    await job
    expect(a.sent.filter(s => s.startsWith('POST')).map(s => s.split(' ')[1])).toEqual(['catbox.moe', 'catbox.moe'])
  })
  it('una subida y otra perdida se cuentan juntas', async () => {
    const a = await pair(true)
    a.web.once = [500]
    await a.go()
    expect(a.toasts.at(-1)).toMatchObject({ kind: 'error', title: 'Enlace copiado, pero no se subió una captura', url: 'https://img.test/a.png' })
    expect(a.kept).toEqual([a.id])
  })
  it('copiarlas no alcanza: la segunda copia reemplaza a la primera', async () => {
    for (const all of [['copy', 'upload'], ['upload', 'copy']] as Action[][]) {
      const a = await pair(false, all)
      await a.go()
      expect(a.kept).toEqual([a.id, a.other])
      expect(a.kept.map(id => a.store.loose(id))).toEqual([true, true])
    }
  })
  it('lo que se perdería: sin historial, y sin copiar, guardar ni subir esa versión', async () => {
    const a = await setup({ history: { enabled: false } }), { store, id } = a
    expect([store.loose(id), (await store.get(id))!.delivered]).toEqual([true, false])
    await a.actions.run(id, 'copy')
    expect([store.loose(id), (await store.get(id))!.delivered]).toEqual([false, true])
    await store.update(id, (await store.get(id))!.doc, picture(30, 20))
    expect(store.loose(id)).toBe(true)
    const job = a.actions.run(id, 'upload')
    expect(a.actions.uploading()).toEqual([id])
    await job
    expect([a.actions.uploading(), store.loose(id)]).toEqual([[], false])
  })
})
