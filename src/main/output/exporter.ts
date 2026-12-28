import { readdir, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, extname, join, resolve, sep } from 'node:path'
import { clipboard, ClipboardItem, nativeImage } from 'electron'
import type { CaptureStore, Exporter, SettingsStore } from '../contracts'
import { expandName, shorten, uploadName, usesCounter, type NameContext } from '../../shared/filename'
import type { CaptureRef, Format, Pixels } from '../../shared/types'
import { ensureDir, writeAtomic } from '../store/files'
import { formatOf } from './formats'
import { images } from './images'

export interface ExporterOptions { store: Pick<CaptureStore, 'get' | 'flat'>; settings: SettingsStore }

const isMac = process.platform === 'darwin'
/** Puntos por pulgada para que la imagen pegada en un documento mida lo mismo que en pantalla. */
const dpiOf = (scaleFactor: number): number => Math.round((isMac ? 72 : 96) * (scaleFactor > 0 ? scaleFactor : 1))
const MAX_PATH = process.platform === 'win32' ? 259 : 1000

function explain(e: unknown, path: string): Error {
  const code = (e as NodeJS.ErrnoException).code ?? '', folder = dirname(path)
  const why = code === 'ENOSPC' ? `No hay espacio en el disco para guardar en ${folder}. Liberá espacio o elegí otra carpeta.`
    : code === 'EACCES' || code === 'EPERM' || code === 'EROFS'
      ? `No hay permiso para guardar en ${folder}. Elegí otra carpeta en Configuración o permití el acceso en la seguridad del sistema.`
      : code === 'ENOENT' || code === 'ENOTDIR' || code === 'ENXIO' || code === 'EIO'
        ? `No se encontró la carpeta ${folder}. Si está en otra unidad, conectala; si no, elegí otra carpeta en Configuración.`
        : code === 'EBUSY' ? `Otro programa está usando ${path}. Cerralo o guardá con otro nombre.`
          : `No se pudo guardar en ${path}. (${(e as Error).message})`
  return new Error(why, { cause: e })
}

/** Densidad en la cabecera JFIF: Chromium siempre la deja en 1:1. */
function stampJpegDpi(jpg: Buffer, dpi: number): Buffer {
  if (jpg.toString('latin1', 6, 10) === 'JFIF') { jpg[13] = 1; jpg.writeUInt16BE(dpi, 14); jpg.writeUInt16BE(dpi, 16) }
  return jpg
}

async function encode(px: Pixels, format: Format, { quality, dpi }: { quality: number; dpi: number }): Promise<Buffer> {
  if ((format === 'jpg' || format === 'gif') && Math.max(px.width, px.height) > 65535)
    throw new Error(`La imagen es demasiado grande para ${format.toUpperCase()}: el máximo es 65535 píxeles por lado. Guardala como PNG.`)
  if (format === 'jpg') {
    const { data, width, height } = await images.slow({ t: 'bgra', px })
    const jpg = nativeImage.createFromBitmap(Buffer.from(data.buffer, data.byteOffset, data.byteLength), { width, height }).toJPEG(quality)
    if (jpg.length === 0) throw new Error('No se pudo crear el JPG. Probá guardar como PNG.')
    return stampJpegDpi(jpg, dpi)
  }
  const out = await images.slow({ t: 'encode', px, format, dpi, level: 6 })
  return Buffer.from(out.buffer, out.byteOffset, out.byteLength)
}

export function createExporter({ store, settings }: ExporterOptions): Exporter {
  /** Número con el que se guardó cada una: al subirla después lleva el mismo que el archivo. */
  const numbers = new Map<string, number>()
  const context = (ref: CaptureRef, counter: number): NameContext =>
    ({ date: new Date(ref.createdAt), title: ref.meta.title, app: ref.meta.app, counter, width: ref.width, height: ref.height, mode: ref.meta.mode })

  /** Ruta deseada, sin mirar si ya existe. Nunca queda fuera de la carpeta elegida. */
  function wanted(ref: CaptureRef, format: Format): string {
    const { folder, template, counter } = settings.get().output, root = resolve(folder)
    const relative = expandName(template, context(ref, counter))
    const path = join(root, ...relative.split('/')), dir = dirname(path)
    if (dir !== root && !dir.startsWith(root.endsWith(sep) ? root : root + sep)) throw new Error('El nombre configurado sale de la carpeta elegida. Corregilo en Configuración.')
    // Se reserva lugar para " (9999)" y la extensión
    const room = MAX_PATH - dir.length - 1 - 7 - format.length - 1
    if (room < 8) throw new Error('La ruta de la carpeta es demasiado larga. Elegí en Configuración una carpeta con un nombre más corto.')
    return join(dir, shorten(basename(path), room, 230).trimEnd())
  }

  async function* candidates(stem: string, format: Format): AsyncGenerator<string> {
    let taken: Set<string>
    // Sin distinguir mayúsculas, como Windows y macOS
    try { taken = new Set((await readdir(dirname(stem))).map(n => n.toLowerCase())) } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw explain(e, stem)
      taken = new Set()
    }
    for (let n = 1; n < 10_000; n++) {
      const path = `${stem}${n === 1 ? '' : ` (${n})`}.${format}`
      if (!taken.has(basename(path).toLowerCase())) yield path
    }
    throw new Error(`Ya hay demasiados archivos con ese nombre en ${dirname(stem)}. Agregá {hora} o {contador} al nombre en Configuración.`)
  }

  async function writeNew(ref: CaptureRef, format: Format, data: Buffer): Promise<string> {
    const stem = wanted(ref, format)
    try { await ensureDir(dirname(stem)) } catch (e) { throw explain(e, stem) }
    for await (const path of candidates(stem, format)) {
      // "wx" falla si otro programa creó el archivo recién: nunca se pisa nada
      try { await writeFile(path, data, { flag: 'wx' }); return path } catch (e) {
        if ((e as NodeJS.ErrnoException).code === 'EEXIST') continue
        // Un archivo a medias por falta de espacio confunde más que ninguno
        if ((e as NodeJS.ErrnoException).code === 'ENOSPC') await rm(path, { force: true })
        throw explain(e, path)
      }
    }
    throw new Error('No se encontró un nombre libre para el archivo.')
  }

  return {
    encode,

    async targetPath(ref, format) {
      for await (const path of candidates(wanted(ref, format), format)) return path
      throw new Error('No se encontró un nombre libre para el archivo.')
    },

    uploadName(ref, { width, height }) {
      const { template, counter } = settings.get().output
      return uploadName(template, context({ ...ref, width, height }, numbers.get(ref.id) ?? counter))
    },

    async save(id, path) {
      const [full, px] = [await store.get(id), await store.flat(id)]
      if (!full || !px) throw new Error('Esta captura ya no está disponible, así que no se pudo guardar.')
      const { output } = settings.get()
      const format = path ? formatOf(path) : output.format
      if (!format) throw new Error(`No se puede guardar como "${extname(path!)}". Usá PNG, JPG, BMP, GIF, TIFF o PDF.`)
      const data = await encode(px, format, { quality: output.jpgQuality, dpi: dpiOf(full.meta.scaleFactor) })
      if (path) {
        // La ruta la eligió el usuario en el cuadro del sistema, que ya preguntó si reemplazar
        try { await writeAtomic(path, data) } catch (e) { throw explain(e, path) }
        return path
      }
      const { counter } = settings.get().output
      const saved = await writeNew({ ...full, width: px.width, height: px.height }, format, data)
      if (usesCounter(output.template)) {
        numbers.set(id, counter)
        // El archivo ya está: un contador que no avanza no es motivo para decir que falló
        try { settings.set({ output: { counter: settings.get().output.counter + 1 } }) } catch (e) { console.error('No avanzó el contador de nombres', e) }
      }
      return saved
    },

    // Con image/png, Electron publica en Windows PNG, DIBV5, DIB y mapa de bits: sirve para Office, navegadores y chats
    async copyImage(px, scaleFactor) {
      const png = await images.quick({ t: 'encode', px, format: 'png', dpi: dpiOf(scaleFactor), level: 1 })
      try {
        await clipboard.write([new ClipboardItem({ 'image/png': new Blob([png as Uint8Array<ArrayBuffer>], { type: 'image/png' }) })])
      } catch (e) {
        throw new Error('No se pudo copiar: otro programa está usando el portapapeles. Probá de nuevo.', { cause: e })
      }
    }
  }
}
