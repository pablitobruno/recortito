import { utilityProcess } from 'electron'
import type { CodeHit, Pixels, Recognition } from '../../shared/types'
import type { Recognizer } from '../contracts'
import { createHelper, pickLanguage, type OcrHelper } from './helper'
import { opaque } from './image'
import { readingOrder, union, type RawLine } from './layout'
import type { ResourcePaths } from './paths'
import { createService, type Service, type ServiceProcess } from './service'
import { readWithWindows, tempFolder } from './windows'

export { resourcePaths, type ResourcePaths } from './paths'

interface Extras {
  log?: (message: string) => void
  platform?: string
  helper?: OcrHelper
  service?: Service
}

export function createRecognizer(paths: ResourcePaths, extras: Extras = {}): Recognizer {
  const log = extras.log ?? (m => console.warn(m))
  const temp = tempFolder()
  const helper = (extras.platform ?? process.platform) === 'win32' ? extras.helper ?? createHelper({ script: paths.ocrScript, log }) : null
  const service = extras.service ?? createService({
    tessdata: paths.tessdata,
    wasm: paths.wasm,
    fork: () => utilityProcess.fork(paths.worker, [], { serviceName: 'Lectura de texto', stdio: 'ignore' }) as ServiceProcess
  })

  let stops = 0

  async function engine(language: string): Promise<'windows' | 'tesseract'> {
    // Si el lector de Windows no arranca, leer también va a pasar a Tesseract: el motivo se registra ahí
    try { return helper && pickLanguage(language, await helper.languages()) ? 'windows' : 'tesseract' } catch { return 'tesseract' }
  }

  async function readText(px: Pixels, language: string): Promise<{ lines: RawLine[]; engine: 'windows' | 'tesseract' }> {
    if (helper) {
      const before = stops
      try {
        const installed = pickLanguage(language, await helper.languages())
        if (installed) return { lines: await readWithWindows(helper, temp, px, installed), engine: 'windows' }
        log(`Windows no tiene instalado el idioma "${language}" para leer texto; se usa Tesseract.`)
      } catch (e) {
        // Al salir de la app no hay que arrancar el respaldo.
        if (stops !== before) throw e
        log(`No se pudo leer el texto con Windows; se usa Tesseract. ${message(e)}`)
      }
    }
    return { lines: await service.ask('text', px), engine: 'tesseract' }
  }

  return {
    async recognize(input, language) {
      const { width, height } = input
      if (!(width > 0 && height > 0) || input.data.byteLength < width * height * 4) throw new Error('La imagen está vacía o incompleta. Probá capturar de nuevo.')
      const px = opaque(compact(input))
      const [text, codes] = await Promise.allSettled([readText(px, language), service.ask('codes', px)])

      if (codes.status === 'rejected') log(`No se pudieron buscar códigos: ${message(codes.reason)}`)
      const found: CodeHit[] = codes.status === 'fulfilled' ? codes.value : []
      if (text.status === 'rejected') {
        log(`No se pudo leer el texto: ${message(text.reason)}`)
        if (!found.length) throw new Error('No se pudo leer el texto de la imagen. Probá de nuevo o elegí una zona más chica.')
        return { text: '', lines: [], codes: found, engine: 'none' } satisfies Recognition
      }
      const lines = readingOrder(outside(text.value.lines, found))
      return { text: lines.map(l => l.text).join('\n'), lines, codes: found, engine: text.value.engine }
    },
    engine,
    warm() { if (helper) void helper.languages().catch(e => log(`El lector de Windows no arrancó. ${message(e)}`)) },
    stop() {
      stops++
      helper?.stop()
      service.stop()
      temp.clear()
    }
  }
}

/** Los cuadraditos de un QR se leen como letras sueltas: lo que cae adentro de un código no es texto. */
const outside = (lines: RawLine[], codes: CodeHit[]): RawLine[] => {
  const boxes = codes.filter(c => c.points.length).map(c => union(c.points.map(p => ({ ...p, w: 0, h: 0 }))))
  return lines.map(l => l.filter(({ box }) => {
    const x = box.x + box.w / 2
    const y = box.y + box.h / 2
    return !boxes.some(b => x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h)
  }))
}

/** Al pasar una vista a otro proceso se copia todo su buffer, aunque la imagen sea un pedazo. */
const compact = (px: Pixels): Pixels => px.data.byteLength === px.data.buffer.byteLength ? px : { ...px, data: px.data.slice() }

const message = (e: unknown): string => e instanceof Error ? e.message : String(e)
