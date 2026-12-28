import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { newDoc, type Doc, type Obj } from '../../src/shared/doc'
import { defaultSettings, type DeepPartial, type Settings } from '../../src/shared/settings'
import type { CaptureDraft, CaptureMeta, Pixels } from '../../src/shared/types'
import { createSettings } from '../../src/main/store/settings'

export function tempDir() {
  const dir = mkdtempSync(join(tmpdir(), 'recortito-prueba-'))
  return { dir, clean: () => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }) }
}

export function settingsIn(dir: string, patch: DeepPartial<Settings> = {}) {
  const s = createSettings({ file: join(dir, 'ajustes.json'), defaults: defaultSettings('win32', join(dir, 'Capturas')) })
  s.set(patch)
  return s
}

/** Degradado con ruido determinista: ningún canal ni fila se repite por casualidad. */
export function picture(width: number, height: number, seed = 1, alpha = false): Pixels {
  const data = new Uint8Array(width * height * 4)
  for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++, i += 4) {
    data[i] = x * 7 + seed * 13; data[i + 1] = y * 5 + seed; data[i + 2] = (x ^ y) * 3; data[i + 3] = alpha && (x + y) % 5 === 0 ? x * 3 : 255
  }
  return { width, height, data }
}
export const plain = (width: number, height: number, r: number, g: number, b: number): Pixels => {
  const data = new Uint8Array(width * height * 4)
  for (let i = 0; i < data.length; i += 4) data.set([r, g, b, 255], i)
  return { width, height, data }
}

export const meta = (m: Partial<CaptureMeta> = {}): CaptureMeta => ({ mode: 'region', app: 'Navegador', title: 'Informe anual', scaleFactor: 1, region: null, ...m })
export const draft = (px: Pixels, d: Partial<CaptureDraft> = {}): CaptureDraft => ({ base: px, doc: newDoc(px.width, px.height), flat: null, meta: meta(), ...d })
export const withObjects = (px: Pixels, ...objs: Obj[]): Doc => ({ ...newDoc(px.width, px.height), objs })
export const redact: Obj = { t: 'redact', id: 'r', color: '#000000', width: 1, mode: 'solid', x: 1, y: 1, w: 4, h: 4, strength: 8 }
export const arrow: Obj = { t: 'arrow', id: 'a', color: '#e81123', width: 2, a: { x: 1, y: 1 }, b: { x: 9, y: 9 } }
