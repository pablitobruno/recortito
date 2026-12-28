import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DeepPartial, Settings } from '../../src/shared/settings'
import type { CaptureMeta } from '../../src/shared/types'
import { createExporter } from '../../src/main/output/exporter'
import { formatOf } from '../../src/main/output/formats'
import { decodePng } from '../../src/main/output/png'
import type { CaptureStore } from '../../src/main/contracts'
import { createCaptures } from '../../src/main/store/captures'
import { clipboard, copied } from './electron-falso'
import { draft, meta, picture, settingsIn, tempDir, withObjects, arrow } from './apoyo'

vi.mock('electron', () => import('./electron-falso'))
vi.mock('../../src/main/output/worker?nodeWorker', () => import('./worker-falso'))
/** Carpeta que se porta como la raíz de una unidad: existe, pero Windows no deja "crearla". */
const drive = vi.hoisted(() => ({ root: '' }))
vi.mock('node:fs/promises', async original => {
  const real = await original<typeof import('node:fs/promises')>()
  const mkdir = async (dir: string, o: { recursive: true }) => {
    if (dir === drive.root) throw Object.assign(new Error('EPERM: operation not permitted, mkdir'), { code: 'EPERM' })
    return real.mkdir(dir, o)
  }
  return { ...real, mkdir }
})

let t: ReturnType<typeof tempDir>, stores: CaptureStore[]
beforeEach(() => { t = tempDir(); stores = [] })
afterEach(async () => { drive.root = ''; for (const s of stores) { await s.flush(); s.close() } t.clean() })

async function setup(patch: DeepPartial<Settings> = {}, m: Partial<CaptureMeta> = {}) {
  const settings = settingsIn(t.dir, patch), store = createCaptures({ dir: join(t.dir, 'h'), settings })
  stores.push(store)
  const px = picture(30, 20), ref = await store.add(draft(px, { meta: meta(m) }))
  return { settings, store, exporter: createExporter({ store, settings }), px, id: ref.id, folder: join(t.dir, 'Capturas') }
}

describe('guardar', () => {
  it('crea la carpeta y no pisa archivos, ni con otras mayúsculas', async () => {
    const { exporter, id, folder, px } = await setup({ output: { template: 'Captura' } })
    expect(await exporter.save(id)).toBe(join(folder, 'Captura.png'))
    writeFileSync(join(folder, 'CAPTURA (2).PNG'), 'ajeno')
    expect(await exporter.save(id)).toBe(join(folder, 'Captura (3).png'))
    const [a, b] = await Promise.all([exporter.save(id), exporter.save(id)])
    expect(new Set([a, b]).size).toBe(2)
    expect(readFileSync(join(folder, 'CAPTURA (2).PNG'), 'utf8')).toBe('ajeno')
    expect(decodePng(readFileSync(a))).toEqual(px)
    expect(readdirSync(folder)).toHaveLength(5)
  })
  it('usa subcarpetas, datos de la ventana y contador', async () => {
    const { exporter, id, folder, settings } = await setup({ output: { template: '{app}/{ventana} {contador:3} {ancho}x{alto}', counter: 41 } }, { app: 'a/../..', title: '..\\..\\x' })
    expect(await exporter.save(id)).toBe(join(folder, 'a-..-', '-..-x 041 30x20.png'))
    expect(settings.get().output.counter).toBe(42)
    expect(await exporter.save(id)).toContain('042')
  })
  it('guarda la imagen final, no la original', async () => {
    const { exporter, store, id, px } = await setup()
    await store.update(id, withObjects(px, arrow), picture(12, 9, 5))
    expect(decodePng(readFileSync(await exporter.save(id)))).toEqual(picture(12, 9, 5))
  })
  it('una ruta explícita decide el formato y reemplaza', async () => {
    const { exporter, id } = await setup()
    const path = join(t.dir, 'elegida.BMP')
    writeFileSync(path, 'viejo')
    expect(await exporter.save(id, path)).toBe(path)
    expect(readFileSync(path).toString('latin1', 0, 2)).toBe('BM')
    await expect(exporter.save(id, join(t.dir, 'x.webp'))).rejects.toThrow('No se puede guardar como ".webp"')
    expect(formatOf('a.JPEG')).toBe('jpg')
    expect(formatOf('a.tif')).toBe('tiff')
  })
  it('JPG lleva calidad y densidad', async () => {
    const { exporter, id } = await setup({ output: { format: 'jpg', jpgQuality: 81 } }, { scaleFactor: 1.5 })
    const b = readFileSync(await exporter.save(id))
    expect(b.toString('latin1')).toContain('30x20q81')
    expect([b[13], b.readUInt16BE(14), b.readUInt16BE(16)]).toEqual(process.platform === 'darwin' ? [1, 108, 108] : [1, 144, 144])
  })
  it.skipIf(process.platform !== 'win32')('una carpeta imposible da un mensaje que dice qué hacer', async () => {
    const { exporter, id, settings } = await setup({ output: { folder: 'Q:\\no\\existe' } })
    await expect(exporter.save(id)).rejects.toThrow(/No se encontró la carpeta Q:\\no\\existe.*Configuración/)
    writeFileSync(join(t.dir, 'archivo'), '')
    settings.set({ output: { folder: join(t.dir, 'archivo') } })
    await expect(exporter.save(id)).rejects.toThrow(/No se (encontró la carpeta|pudo guardar)/)
  })
  it('guarda directo en la raíz de una unidad', async () => {
    const { exporter, id, folder } = await setup({ output: { template: 'Captura' } })
    drive.root = folder
    await expect(exporter.save(id)).rejects.toThrow('No hay permiso')
    mkdirSync(folder)
    expect(await exporter.save(id)).toBe(join(folder, 'Captura.png'))
  })
  it.skipIf(process.platform !== 'win32')('acorta el nombre para no pasar el límite de Windows', async () => {
    const deep = join('C:\\', 'x'.repeat(100), 'y'.repeat(100))
    const { exporter, id, store, settings } = await setup({ output: { folder: deep, template: '{ventana}' } }, { title: 'z'.repeat(300) })
    const path = await exporter.targetPath((await store.get(id))!, 'png')
    expect(path.length).toBeLessThanOrEqual(259 - 7)
    settings.set({ output: { folder: join(deep, 'w'.repeat(50)) } })
    await expect(exporter.targetPath((await store.get(id))!, 'png')).rejects.toThrow('demasiado larga')
  })
  it('una captura borrada da un error claro', async () => {
    const { exporter, id, store } = await setup()
    store.remove([id])
    await expect(exporter.save(id)).rejects.toThrow('ya no está disponible')
  })
  it('todos los formatos producen datos', async () => {
    const { exporter, px } = await setup()
    const heads = { png: '\x89PNG', jpg: '\xff\xd8', bmp: 'BM', gif: 'GIF89a', tiff: 'II*', pdf: '%PDF' } as const
    for (const [f, head] of Object.entries(heads)) expect((await exporter.encode(px, f as keyof typeof heads, { quality: 90, dpi: 96 })).toString('latin1', 0, head.length)).toBe(head)
    await expect(exporter.encode({ width: 70000, height: 1, data: new Uint8Array(280000) }, 'jpg', { quality: 90, dpi: 96 })).rejects.toThrow('PNG')
  })
})

describe('portapapeles', () => {
  it('escribe un PNG y explica si está ocupado', async () => {
    const { exporter, px } = await setup()
    await exporter.copyImage(px, 1)
    const blob = copied.items[0]!.types['image/png'] as Blob
    expect(decodePng(new Uint8Array(await blob.arrayBuffer()))).toEqual(px)
    clipboard.write.mockRejectedValueOnce(new Error('ocupado'))
    await expect(exporter.copyImage(px, 1)).rejects.toThrow('otro programa')
    expect(existsSync(join(t.dir, 'Capturas'))).toBe(false)
    mkdirSync(join(t.dir, 'Capturas'))
  })
})
