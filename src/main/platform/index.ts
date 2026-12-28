import type { CapturePlatform, OwnWindows } from '../contracts'

/** `fake` es el valor de RECORTITO_FAKE_SCREEN; solo llega con la app sin empaquetar. */
export async function createPlatform(opts: { fake: string | null; own: OwnWindows; log: (e: unknown) => void }): Promise<CapturePlatform> {
  // Importación diferida: cada archivo toca cosas que solo existen en su sistema
  if (opts.fake) return (await import('./fake')).createFake(opts.fake)
  if (process.platform === 'win32') return (await import('./win32')).createWin32(opts.log, opts.own)
  if (process.platform === 'darwin') return (await import('./darwin')).createDarwin(opts.log, opts.own)
  throw new Error('Recortito funciona en Windows y macOS.')
}
