import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultSettings, type DeepPartial, type Settings } from '../../src/shared/settings'
import { createSettings } from '../../src/main/store/settings'
import { createSecrets } from '../../src/main/store/secrets'
import { safeStorage } from './electron-falso'
import { tempDir } from './apoyo'

vi.mock('electron', () => import('./electron-falso'))
let t: ReturnType<typeof tempDir>, file: string, defaults: Settings
beforeEach(() => { t = tempDir(); file = join(t.dir, 'sub', 'ajustes.json'); defaults = defaultSettings('win32', join(t.dir, 'Imágenes')) })
afterEach(() => t.clean())
const open = (problems: string[] = []) => createSettings({ file, defaults, onProblem: m => problems.push(m) })

describe('configuración', () => {
  it('combina, avisa y vuelve a leer lo guardado', () => {
    const s = open(), seen: [Settings, Settings][] = []
    s.onChange((a, b) => seen.push([a, b]))
    s.set({ output: { format: 'jpg' }, hotkeys: { lite: null }, direct: ['pin'] })
    expect(s.get().output).toEqual({ ...defaults.output, format: 'jpg' })
    expect(s.get().hotkeys.full).toBe(defaults.hotkeys.full)
    expect(seen).toHaveLength(1)
    expect(seen[0]![1].output.format).toBe('png')
    expect(open().get()).toEqual(s.get())
    expect(readdirSync(join(t.dir, 'sub'))).toEqual(['ajustes.json'])
  })
  it('get devuelve una copia', () => {
    const s = open()
    s.get().output.folder = 'x'
    expect(s.get().output.folder).toBe(defaults.output.folder)
  })
  it('acota rangos y descarta valores imposibles', () => {
    const s = open()
    const bad = {
      output: { jpgQuality: 500, format: 'exe', folder: 'relativa', counter: -4, otra: 1 }, capture: { delay: 4 }, history: { maxItems: NaN },
      share: { s3: { linkDays: 90 }, host: '../x' }, ocr: { language: 'es; rm' }, editor: { color: 'red', width: 0 }, direct: ['copy', 'copy', 'text', 'x'], nueva: true
    } as unknown as DeepPartial<Settings>
    const r = s.set(bad)
    expect(r.output).toEqual({ ...defaults.output, jpgQuality: 100, counter: 0 })
    expect(r.capture.delay).toBe(0)
    expect(r.history.maxItems).toBe(500)
    expect(r.share.s3.linkDays).toBe(7)
    expect(r.share.host).toBe('tmpfiles')
    expect(r.ocr.language).toBe('es')
    expect(r.editor).toEqual({ ...defaults.editor, width: 1 })
    expect(r.direct).toEqual(['copy'])
    expect(r).not.toHaveProperty('nueva')
    s.set(JSON.parse('{"__proto__":{"roto":true}}') as DeepPartial<Settings>)
    expect(({} as Record<string, unknown>).roto).toBeUndefined()
  })
  it('un archivo dañado queda como .bak y se usan los valores iniciales', () => {
    open().set({ liteAutoSave: true })
    for (const broken of ['{"v":1,', '[]', 'null', '']) {
      writeFileSync(file, broken)
      const problems: string[] = []
      // Con los iniciales se recortaría un historial largo y se borrarían originales sin que nadie lo pida
      expect(open(problems).get()).toEqual({ ...defaults, history: { ...defaults.history, maxItems: 10_000, keepOriginal: true } })
      expect(problems).toHaveLength(1)
      expect(readFileSync(`${file}.bak`, 'utf8')).toBe(broken)
    }
  })
  it('sin archivo, distingue la primera vez de una configuración perdida', () => {
    const problems: string[] = [], start = (used: boolean) => createSettings({ file, defaults, used: () => used, onProblem: m => problems.push(m) })
    expect(start(false).get()).toEqual(defaults)
    // Ya quedó escrita: haber capturado después no la hace pasar por perdida
    expect(start(true).get()).toEqual(defaults)
    expect(problems).toEqual([])
    rmSync(file)
    const safe = { ...defaults, history: { ...defaults.history, maxItems: 10_000, keepOriginal: true } }
    expect(start(true).get()).toEqual(safe)
    expect(start(true).get()).toEqual(safe)
    expect(problems).toEqual([expect.stringContaining('No se encontró la configuración')])
  })
  it('conserva los campos buenos de un archivo a medias o de una versión futura', () => {
    open().set({})
    writeFileSync(file, '\uFEFF{"v":9,"output":{"format":"gif"},"ui":7}')
    expect(open().get()).toEqual({ ...defaults, output: { ...defaults.output, format: 'gif' } })
    expect(existsSync(`${file}.bak`)).toBe(true)
  })
  it('sin servicio elegido, o con Litterbox, queda el de fábrica', () => {
    open().set({})
    const from = (v: number, share: object): [string, string[]] => { writeFileSync(file, JSON.stringify({ v, share })); const s = open().get().share; return [s.host, s.accepted] }
    expect(from(1, { host: 'litterbox', accepted: [] })).toEqual(['tmpfiles', []])
    expect(from(2, { host: '', accepted: ['imgbb'] })).toEqual(['tmpfiles', ['imgbb']])
    expect(from(2, { host: 'litterbox', accepted: ['litterbox', 'catbox'] })).toEqual(['tmpfiles', ['catbox']])
    expect(from(2, { host: 'imgbb' })).toEqual(['imgbb', []])
    // Quitar un servicio propio deja sin ninguno a propósito
    expect(from(3, { host: '' })).toEqual(['', []])
  })
  it('un destino propio que cambia de dirección pierde el permiso', () => {
    const s = open(), host = { id: 'propio-1', name: 'Mío', builtin: false, method: 'POST', url: 'https://a.test/up', body: 'multipart', urlTemplate: '{response}', notice: '' } as const
    s.set({ share: { custom: [host], accepted: ['propio-1', 'catbox'] } })
    expect(s.get().share.accepted).toEqual(['propio-1', 'catbox'])
    expect(s.set({ share: { custom: [{ ...host, url: 'https://b.test/up' }] } }).share.accepted).toEqual(['catbox'])
    for (const url of ['http://a.test/up', 'https://{key}.a.test/', 'https://u:p@a.test/', 'file:///x']) expect(s.set({ share: { custom: [{ ...host, url }] } }).share.custom).toEqual([])
  })
  it('si no se puede escribir, lo dice y no cambia nada', () => {
    writeFileSync(join(t.dir, 'sub'), 'es un archivo')
    const s = open([])
    expect(() => s.set({ liteAutoSave: true })).toThrow(/No se pudieron guardar los ajustes/)
    expect(s.get().liteAutoSave).toBe(false)
  })
  it('un archivo que no se pudo leer no se pisa con los valores iniciales', () => {
    open().set({ liteAutoSave: true, ui: { theme: 'dark' } })
    const good = readFileSync(file, 'utf8'), problems: string[] = []
    rmSync(file); mkdirSync(file)
    const s = open(problems)
    // Sin saber qué eligió la persona, no se guarda ni se borra nada del historial
    expect(s.get()).toEqual({ ...defaults, history: { ...defaults.history, enabled: false, maxItems: 10_000, keepOriginal: true } })
    expect(problems).toHaveLength(1)
    expect(() => s.set({ capture: { delay: 3 } })).toThrow(/No se pudieron guardar los ajustes/)
    rmSync(file, { recursive: true }); writeFileSync(file, good)
    expect(s.set({ capture: { delay: 3 } })).toMatchObject({ liteAutoSave: true, ui: { theme: 'dark' }, capture: { delay: 3 } })
    expect(open().get()).toEqual(s.get())
  })
  it('si no se pudo leer, vuelve a intentar solo y avisa cuando puede', () => {
    vi.useFakeTimers()
    try {
      open().set({ history: { enabled: false, maxItems: 2000 }, ui: { theme: 'dark' } })
      const good = readFileSync(file, 'utf8'), seen: [Settings, Settings][] = []
      rmSync(file); mkdirSync(file)
      const s = open()
      s.onChange((now, before) => seen.push([now, before]))
      vi.advanceTimersByTime(5000)
      expect([seen.length, s.get().history.keepOriginal]).toEqual([0, true])
      rmSync(file, { recursive: true }); writeFileSync(file, good)
      vi.advanceTimersByTime(2000)
      expect(s.get()).toMatchObject({ history: { enabled: false, maxItems: 2000, keepOriginal: false }, ui: { theme: 'dark' } })
      expect(seen.map(x => x.map(v => v.history.keepOriginal))).toEqual([[false, true]])
      expect(readFileSync(file, 'utf8')).toBe(good)
      vi.advanceTimersByTime(10_000)
      expect(seen).toHaveLength(1)
    } finally { vi.useRealTimers() }
  })
})

describe('claves', () => {
  const secrets = (p: string[] = []) => createSecrets({ file: join(t.dir, 'claves.json'), onProblem: m => p.push(m) })
  it('guarda cifrado, relee y borra', async () => {
    const s = secrets()
    await s.set('imgbb', 'clave-súper-secreta')
    expect(readFileSync(join(t.dir, 'claves.json'), 'utf8')).not.toContain('secreta')
    const again = secrets()
    expect(again.has('imgbb')).toBe(true)
    expect(await again.get('imgbb')).toBe('clave-súper-secreta')
    await again.set('imgbb', '')
    expect(again.has('imgbb')).toBe(false)
    expect(await again.get('imgbb')).toBeNull()
  })
  it('un archivo de claves que no se pudo leer no se pisa', async () => {
    const path = join(t.dir, 'claves.json')
    await secrets().set('imgbb', 'una')
    const good = readFileSync(path, 'utf8')
    rmSync(path); mkdirSync(path)
    const s = secrets()
    await expect(s.set('s3', 'dos')).rejects.toThrow('No se pudo guardar la clave')
    rmSync(path, { recursive: true }); writeFileSync(path, good)
    await s.set('s3', 'dos')
    expect([await secrets().get('imgbb'), await secrets().get('s3')]).toEqual(['una', 'dos'])
  })
  it('sin cifrado del sistema no guarda nada', async () => {
    safeStorage.available = false
    try { await expect(secrets().set('s3', 'x')).rejects.toThrow(/no se guardó/) } finally { safeStorage.available = true }
    expect(existsSync(join(t.dir, 'claves.json'))).toBe(false)
  })
  it('vuelve a cifrar cuando el sistema lo pide', async () => {
    const s = secrets()
    await s.set('a', 'uno')
    const n = safeStorage.encrypted
    safeStorage.rotated = true
    expect(await s.get('a')).toBe('uno')
    expect(safeStorage.encrypted).toBe(n + 1)
  })
  it('una clave de otra computadora da un mensaje claro y un archivo roto se copia', async () => {
    writeFileSync(join(t.dir, 'claves.json'), JSON.stringify({ a: Buffer.from('ajeno').toString('base64') }))
    await expect(secrets().get('a')).rejects.toThrow('Volvé a escribirla')
    writeFileSync(join(t.dir, 'claves.json'), '{')
    const p: string[] = []
    expect(secrets(p).has('a')).toBe(false)
    expect(p).toHaveLength(1)
    expect(existsSync(join(t.dir, 'claves.json.bak'))).toBe(true)
  })
})
