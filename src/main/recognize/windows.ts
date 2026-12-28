// Lectura con el motor de Windows: archivo temporal, tiras y segunda pasada para texto chico.
import { mkdtempSync, readdirSync, realpathSync, rmSync } from 'node:fs'
import { rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Pixels } from '../../shared/types'
import type { OcrHelper } from './helper'
import { encodePng } from './image'
import { lineHeight, type RawLine } from './layout'
import { mergeStrips, strips } from './strips'

/** Límite del motor por lado (OcrEngine.MaxImageDimension). */
const MAX = 10_000
const OVERLAP = 300
const PREFIX = 'recortito-ocr-'

/**
 * Ampliaciones a probar. Medido con texto de interfaz en español, errores por carácter sin ampliar y al doble:
 * 11 px, 19,5 % y 6,6 %; 12 px, 7,8 % y 3,4 %; desde 20 px no cambia. Al triple solo mejora lo de 11 px o menos y
 * empeora los números sueltos de las tablas. Además el motor no lee nada si un lado mide menos de 40 px.
 */
export function scales(width: number, height: number): { first: number; second: number; small: number } {
  const top = Math.min(6, MAX / Math.max(width, height))
  const byArea = Math.sqrt(10e6 / (width * height))
  const wanted = Math.max(Math.min(2, byArea), 44 / Math.min(width, height))
  const first = wanted < 1.25 ? 1 : Math.max(1, Math.min(top, wanted))
  const doubled = first >= 1.8
  return { first, second: Math.max(first, Math.min(top, doubled ? 3 : 2)), small: doubled ? 11 : 13 }
}

const alive = (pid: number): boolean => {
  try { process.kill(pid, 0); return true } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM' }
}

export interface TempFolder { file(data: Uint8Array): Promise<string>; remove(path: string): Promise<void>; clear(): void }

/** Carpeta propia dentro de la temporal del usuario. Al crearla se borra lo que haya dejado una app que se cortó. */
export function tempFolder(root = tmpdir()): TempFolder {
  let dir: string | null = null
  let n = 0
  const create = (): string => {
    // WinRT no acepta barras "/" y es mejor evitarle nombres cortos 8.3.
    const base = realpathSync.native(root)
    for (const name of readdirSync(base)) {
      const pid = name.startsWith(PREFIX) ? Number(name.slice(PREFIX.length).split('-')[0]) : 0
      if (pid && pid !== process.pid && !alive(pid)) rmSync(join(base, name), { recursive: true, force: true })
    }
    return mkdtempSync(join(base, `${PREFIX}${process.pid}-`))
  }
  return {
    async file(data) {
      dir ??= create()
      const path = join(dir, `${++n}.png`)
      try { await writeFile(path, data, { mode: 0o600, flag: 'wx' }) } catch (e) {
        // Un limpiador de temporales pudo borrar la carpeta: se vuelve a crear en el próximo pedido.
        dir = null
        throw e
      }
      return path
    },
    // El lector puede tardar un instante en soltar el archivo.
    remove: path => rm(path, { force: true, maxRetries: 10, retryDelay: 50 }),
    clear() {
      if (dir) rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 })
      dir = null
    }
  }
}

export async function readWithWindows(helper: OcrHelper, temp: TempFolder, px: Pixels, language: string): Promise<RawLine[]> {
  const parts = []
  for (const strip of strips(px.width, px.height, MAX, OVERLAP)) {
    const { first, second, small } = scales(strip.w, strip.h)
    const path = await temp.file(await encodePng(px, strip))
    const read = (scale: number): Promise<RawLine[]> => helper.read(path, language, scale, strip.w * strip.h * scale * scale / 1e6)
    try {
      let lines = await read(first)
      if (second > first && (!lines.length || lineHeight(lines) <= small)) {
        const again = await read(second)
        if (again.length) lines = again
      }
      parts.push({ strip, lines: lines.map(l => l.map(w => ({ text: w.text, box: { ...w.box, x: w.box.x + strip.x, y: w.box.y + strip.y } }))) })
    } finally { await temp.remove(path) }
  }
  return mergeStrips(parts, px.width, px.height)
}
