import { appendFileSync, mkdirSync, renameSync, statSync } from 'node:fs'
import { join } from 'node:path'

const MAX = 1 << 20

/** Registro local de errores. No sale de la computadora ni guarda imágenes ni textos capturados. */
export function createLog(dir: string): (e: unknown) => void {
  const file = join(dir, 'recortito.log')
  return e => {
    const text = e instanceof Error ? e.stack ?? e.message : String(e)
    console.error(text)
    try {
      mkdirSync(dir, { recursive: true })
      if ((statSync(file, { throwIfNoEntry: false })?.size ?? 0) > MAX) renameSync(file, `${file}.1`)
      appendFileSync(file, `${new Date().toISOString()} ${text}\n`)
    } catch (err) { console.error('No se pudo escribir el registro', err) }
  }
}
