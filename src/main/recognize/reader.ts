import type { CaptureStore, Reader, Recognizer, SettingsStore } from '../contracts'
import type { CaptureRef } from '../../shared/types'

export interface ReaderOptions {
  store: Pick<CaptureStore, 'get' | 'flat' | 'setText' | 'onImage'>
  recognizer: Pick<Recognizer, 'recognize' | 'engine'>
  settings: Pick<SettingsStore, 'get'>
  /** Hay una captura en curso: leer le sacaría procesador justo cuando se necesita. */
  busy(): boolean
  log(e: unknown): void
  /** Espera desde que se captura y desde que se guarda una edición, que suele venir seguida de otra. */
  waits?: { added: number; edited: number }
}

/** Tesseract tarda unos segundos por cada pantalla: en segundo plano solo se usa con imágenes de hasta este tamaño. */
const SLOW_LIMIT = 2.5e6
const RETRY_MS = 500

export function createReader({ store, recognizer, settings, busy, log, waits = { added: 1500, edited: 5000 } }: ReaderOptions): Reader {
  const queue = new Map<string, { ref: CaptureRef; at: number }>()
  /** Última versión leída de cada captura. */
  const done = new Map<string, number>()
  let timer: NodeJS.Timeout | null = null, reading = false, stopped = false

  async function read(id: string) {
    // La versión se toma antes que la imagen: si cambia en el medio, el texto se descarta en vez de quedar de más
    const ref = await store.get(id), px = await store.flat(id)
    if (!ref || !px) throw new Error('Esta captura ya no está disponible. Puede que se haya borrado del historial.')
    const found = await recognizer.recognize(px, settings.get().ocr.language)
    const { history } = settings.get()
    // Con la lectura apagada el texto es solo para quien lo pidió: no queda en el historial
    if (found.engine !== 'none' && !stopped && history.enabled && history.readText) {
      store.setText(id, [found.text, ...found.codes.map(c => c.text)].map(t => t.trim()).filter(Boolean).join('\n'), ref.rev)
      done.set(id, ref.rev)
    }
    return found
  }

  function arm(): void {
    if (timer) clearTimeout(timer)
    timer = null
    if (stopped || reading || queue.size === 0) return
    const next = Math.min(...[...queue.values()].map(q => q.at))
    timer = setTimeout(() => void pump(), Math.max(busy() ? RETRY_MS : 0, next - Date.now()))
  }

  async function pump(): Promise<void> {
    const due = [...queue.values()].find(q => q.at <= Date.now())
    if (!due || busy()) { arm(); return }
    const { ref } = due, { history, ocr } = settings.get()
    queue.delete(ref.id)
    if (history.enabled && history.readText && done.get(ref.id) !== ref.rev) {
      reading = true
      try {
        if (ref.width * ref.height <= SLOW_LIMIT || await recognizer.engine(ocr.language) === 'windows') await read(ref.id)
      } catch (e) {
        // Nadie la pidió: la captura sigue en el historial y se puede leer desde el editor
        if (!stopped) log(e)
      } finally { reading = false }
    }
    arm()
  }

  store.onImage(ref => {
    const { history } = settings.get()
    if (!history.enabled || !history.readText) return
    queue.delete(ref.id)
    queue.set(ref.id, { ref, at: Date.now() + (ref.rev > 1 ? waits.edited : waits.added) })
    arm()
  })

  return {
    read,
    stop() {
      stopped = true
      queue.clear()
      if (timer) clearTimeout(timer)
    }
  }
}
