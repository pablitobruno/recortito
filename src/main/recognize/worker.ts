// utilityProcess: Tesseract y lectura de códigos, fuera del proceso principal.
import type { CodeHit, Pixels } from '../../shared/types'
import { loadCodes, readCodes } from './codes'
import type { RawLine } from './layout'
import type { FromWorker, ToWorker } from './protocol'
import { createTesseract, type Tesseract } from './tesseract'

let tesseract: Tesseract | null = null
let wasm = ''
let codes: Promise<void> | null = null

async function run(kind: 'text' | 'codes', px: Pixels): Promise<RawLine[] | CodeHit[]> {
  if (kind === 'text') {
    if (!tesseract) throw new Error('Falta iniciar el lector de texto')
    return tesseract.read(px)
  }
  codes ??= loadCodes(wasm)
  try { await codes } catch (e) { codes = null; throw e }
  return readCodes(px)
}

process.parentPort.on('message', ({ data }: { data: ToWorker }) => {
  if (data.kind === 'init') {
    tesseract = createTesseract(data.tessdata)
    wasm = data.wasm
    return
  }
  const { id, kind, pixels } = data
  const send = (m: FromWorker): void => process.parentPort.postMessage(m)
  run(kind, pixels).then(
    value => send({ id, ok: true, value }),
    (e: unknown) => send({ id, ok: false, error: e instanceof Error ? e.message : String(e) })
  )
})
