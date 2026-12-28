import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { safeStorage } from 'electron'
import type { Secrets } from '../contracts'
import { keepBackup, readTextSync, writeAtomicSync } from './files'

/**
 * Claves cifradas por el sistema (DPAPI o Llavero). Sin cifrado disponible no se guarda nada:
 * nunca hay una copia en texto plano. El nombre de cada clave es el id del destino de subida.
 */
export function createSecrets({ file, onProblem = m => console.warn(m) }: { file: string; onProblem?: (message: string) => void }): Secrets {
  const items = new Map<string, string>()
  function load(source: string | null): void {
    if (source === null) return
    try {
      for (const [k, v] of Object.entries(JSON.parse(source) as object)) if (typeof v === 'string' && v) items.set(k, v)
    } catch {
      onProblem('No se pudieron leer las claves guardadas. Volvé a escribirlas en Compartir.')
      try { keepBackup(file) } catch (err) { onProblem(`No se pudo copiar el archivo de claves dañado: ${(err as Error).message}`) }
    }
  }
  /** El archivo está pero no se pudo leer: escribir encima borraría las claves guardadas. */
  let unread = false
  try { load(readTextSync(file)) } catch (e) {
    unread = true
    onProblem(`No se pudieron leer las claves guardadas. Cerrá y volvé a abrir la app. (${(e as Error).message})`)
  }

  const persist = (change: (next: Map<string, string>) => void): void => {
    if (unread) {
      try { load(readTextSync(file)) } catch (e) {
        throw new Error(`No se pudo guardar la clave: el archivo de claves está ocupado o sin permiso. Probá de nuevo en un rato. (${(e as Error).message})`)
      }
      unread = false
    }
    const next = new Map(items)
    change(next)
    mkdirSync(dirname(file), { recursive: true })
    writeAtomicSync(file, JSON.stringify(Object.fromEntries(next)))
    items.clear()
    for (const [k, v] of next) items.set(k, v)
  }

  const encrypt = async (value: string): Promise<string> => {
    if (!await safeStorage.isAsyncEncryptionAvailable())
      throw new Error('El sistema no ofrece un lugar seguro para guardar la clave, así que no se guardó.')
    return (await safeStorage.encryptStringAsync(value)).toString('base64')
  }

  return {
    async set(name, value) {
      const enc = value ? await encrypt(value) : null
      persist(next => { if (enc) next.set(name, enc); else next.delete(name) })
    },
    async get(name) {
      const enc = items.get(name)
      if (!enc) return null
      const data = Buffer.from(enc, 'base64')
      let value: string, stale: boolean
      try {
        const first = await safeStorage.decryptStringAsync(data)
        stale = first.shouldReEncrypt
        // Con la clave del sistema rotada, el resultado definitivo es el de la segunda lectura
        value = stale ? (await safeStorage.decryptStringAsync(data)).result : first.result
      } catch {
        // Copiado de otra computadora u otro usuario. El detalle no se registra: podría traer datos de la clave.
        throw new Error('No se pudo leer la clave guardada. Volvé a escribirla en Compartir.')
      }
      if (stale) {
        try {
          const again = await encrypt(value)
          // Mientras tanto pudo cambiar: solo se reemplaza la misma versión que se leyó
          if (items.get(name) === enc) persist(next => next.set(name, again))
        } catch { onProblem('No se pudo renovar el cifrado de una clave guardada. Se vuelve a intentar en el próximo uso.') }
      }
      return value
    },
    has: name => items.has(name)
  }
}
