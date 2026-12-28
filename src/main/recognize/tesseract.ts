// OCR de respaldo. Corre en su propio hilo, creado por tesseract.js, con los idiomas incluidos en la app.
import { access, copyFile, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { createWorker, PSM, type Block, type Worker } from 'tesseract.js'
import type { Pixels } from '../../shared/types'
import { cut, encodePng, enlarge } from './image'
import type { RawLine } from './layout'
import { textTimeout } from './protocol'
import { mergeStrips, strips } from './strips'

const MAX = 8000
const OVERLAP = 300
/** Hasta acá se amplía al doble: baja mucho los errores en texto de 12 px o menos. */
const ENLARGE_UP_TO = 4_000_000

export interface Tesseract { read(px: Pixels): Promise<RawLine[]>; stop(): Promise<void> }

/** tesseract.js busca todos los idiomas en una sola carpeta; en desarrollo cada uno viene en su paquete. */
async function withFolder<T>(files: string[], use: (folder: string) => Promise<T>): Promise<T> {
  // Si falta un archivo, createWorker no avisa y queda esperando para siempre.
  for (const f of files) await access(f)
  const folders = new Set(files.map(f => resolve(dirname(f))))
  if (folders.size === 1) return use([...folders][0])
  const temp = await mkdtemp(join(tmpdir(), 'recortito-tess-'))
  try {
    for (const f of files) await copyFile(f, join(temp, basename(f)))
    return await use(temp)
  } finally { await rm(temp, { recursive: true, force: true }) }
}

export function createTesseract(files: string[]): Tesseract {
  const languages = files.map(f => basename(f).split('.')[0])
  let worker: Promise<Worker> | null = null

  const start = (): Promise<Worker> => withFolder(files, folder => new Promise<Worker>((done, fail) => {
    // langPath local y sin caché: tesseract.js solo usa la red si langPath es una URL.
    createWorker(languages, 1, { langPath: folder, cacheMethod: 'none', gzip: true, errorHandler: e => fail(new Error(String(e))) })
      .then(async w => {
        await w.setParameters({ tessedit_pageseg_mode: PSM.AUTO, user_defined_dpi: '96' })
        done(w)
      }).catch(fail)
  }))

  async function readPart(w: Worker, px: Pixels): Promise<RawLine[]> {
    const scale = px.width * px.height <= ENLARGE_UP_TO ? 2 : 1
    const png = await encodePng(scale === 1 ? px : enlarge(px, scale))
    const blocks = async (): Promise<Block[]> => (await w.recognize(png, {}, { text: false, blocks: true })).data.blocks ?? []
    let found = await blocks()
    if (!found.length) {
      // En recortes mínimos (un botón) el análisis de página a veces no ve nada y la búsqueda dispersa sí.
      await w.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT })
      try { found = await blocks() } finally { await w.setParameters({ tessedit_pageseg_mode: PSM.AUTO }) }
    }
    return found.flatMap(b => b.paragraphs).flatMap(p => p.lines).map(l => l.words.map(({ text, bbox: b }) => ({
      text, box: { x: b.x0 / scale, y: b.y0 / scale, w: (b.x1 - b.x0) / scale, h: (b.y1 - b.y0) / scale }
    })))
  }

  async function stop(): Promise<void> {
    const w = worker
    worker = null
    if (w) await w.then(x => x.terminate(), () => {})
  }

  return {
    stop,
    async read(px) {
      const mine = worker ??= start()
      let timer: NodeJS.Timeout | undefined
      const late = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Tesseract no terminó a tiempo')), textTimeout(px))
      })
      try {
        return await Promise.race([late, (async () => {
          const w = await mine
          const parts = []
          for (const strip of strips(px.width, px.height, MAX, OVERLAP)) {
            const lines = await readPart(w, cut(px, strip))
            parts.push({ strip, lines: lines.map(l => l.map(x => ({ text: x.text, box: { ...x.box, x: x.box.x + strip.x, y: x.box.y + strip.y } }))) })
          }
          return mergeStrips(parts, px.width, px.height)
        })()])
      } catch (e) {
        // Un hilo colgado o a medio iniciar no se reutiliza; no se espera su cierre para no perder el error.
        if (worker === mine) void stop()
        throw e
      } finally { clearTimeout(timer) }
    }
  }
}
