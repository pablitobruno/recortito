// Reemplazo mínimo de Electron para probar en Node. Lo que depende del sistema se prueba en tests/output/electron.
import { vi } from 'vitest'

export const copied: { items: { types: Record<string, unknown> }[]; text: string } = { items: [], text: '' }
export class ClipboardItem { constructor(public types: Record<string, unknown>) {} }
export const clipboard = {
  write: vi.fn(async (items: ClipboardItem[]) => { copied.items = items }),
  writeText: vi.fn(async (t: string) => { copied.text = t })
}
/** El "JPG" falso empieza con una cabecera JFIF y guarda las medidas. */
export const nativeImage = {
  createFromBitmap: (data: Buffer, size: { width: number; height: number }) => ({
    toJPEG(quality: number) {
      if (data.length !== size.width * size.height * 4) throw new Error('medidas')
      const head = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0])
      return Buffer.concat([head, Buffer.from(`${size.width}x${size.height}q${quality}`), Buffer.from(data.subarray(0, 4))])
    }
  })
}
export const dialog = { showSaveDialog: vi.fn() }
export const BrowserWindow = { getFocusedWindow: () => null }
export const shell = { openExternal: vi.fn(async () => undefined) }
export const app = { isPackaged: false }
export const net = { request: () => { throw new Error('sin red en las pruebas') } }

const flip = (b: Buffer): Buffer => Buffer.from(b.map(x => x ^ 0x5a))
export const safeStorage = {
  available: true, rotated: false, encrypted: 0,
  async isAsyncEncryptionAvailable() { return this.available },
  async encryptStringAsync(s: string) { this.encrypted++; return Buffer.concat([Buffer.from('v1:'), flip(Buffer.from(s))]) },
  async decryptStringAsync(b: Buffer) {
    if (b.toString('latin1', 0, 3) !== 'v1:') throw new Error('no se puede descifrar')
    const shouldReEncrypt = this.rotated
    this.rotated = false
    return { result: flip(b.subarray(3)).toString(), shouldReEncrypt }
  }
}
