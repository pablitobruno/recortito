import { copyFileSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { mkdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'

const tmpName = (file: string): string => `${file}.${randomBytes(4).toString('hex')}.tmp`
/** En Windows un antivirus puede tener abierto el destino un instante. */
const busy = (e: unknown): boolean => ['EPERM', 'EBUSY', 'EACCES'].includes((e as NodeJS.ErrnoException).code ?? '')

function retrySync<T>(job: () => T): T {
  for (let i = 0; ; i++) {
    try { return job() } catch (e) {
      if (i >= 5 || !busy(e)) throw e
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10 * (i + 1))
    }
  }
}

/** null si el archivo no existe. Cualquier otro error no dice nada sobre lo que contiene. */
export function readTextSync(file: string): string | null {
  try { return retrySync(() => readFileSync(file, 'utf8')) } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw e
  }
}

/** Escribe todo o nada: un corte de luz deja la versión anterior. */
export function writeAtomicSync(file: string, data: string): void {
  const tmp = tmpName(file)
  try {
    writeFileSync(tmp, data, { flush: true })
    retrySync(() => renameSync(tmp, file))
  } catch (e) { rmSync(tmp, { force: true }); throw e }
}

export async function writeAtomic(file: string, data: Uint8Array): Promise<void> {
  const tmp = tmpName(file)
  try {
    await writeFile(tmp, data, { flush: true })
    for (let i = 0; ; i++) {
      try { await rename(tmp, file); return } catch (e) {
        if (i >= 8 || !busy(e)) throw e
        await sleep(25 * (i + 1))
      }
    }
  } catch (e) { await rm(tmp, { force: true }); throw e }
}

/** Crea la carpeta si falta. Windows no deja "crear" la raíz de una unidad, aunque exista. */
export async function ensureDir(dir: string): Promise<void> {
  try { await mkdir(dir, { recursive: true }) } catch (e) {
    if (!(await stat(dir).catch(() => null))?.isDirectory()) throw e
  }
}

/** Conserva una copia del archivo ilegible junto al original. */
export const keepBackup = (file: string): void => copyFileSync(file, `${file}.bak`)
