import type { HotkeyId } from './types'

/**
 * Tecla que ocupa el lugar de una que Windows no entrega. Casi ningún teclado las tiene.
 * F20 a F24 no: varias marcas las usan para el micrófono, el panel táctil o Copilot.
 */
export const standIns = { PrintScreen: 'F19', S: 'F18', T: 'F17' } as const

/** Combinaciones propias de Windows y a qué acción pasan cuando la app las reemplaza. Si la persona asignó una a otra acción, vale la suya. */
export const windowsKeys: readonly { accelerator: string; id: HotkeyId }[] = [
  { accelerator: 'PrintScreen', id: 'lite' },
  { accelerator: 'Super+Shift+S', id: 'lite' },
  { accelerator: 'Alt+PrintScreen', id: 'directWindow' },
  { accelerator: 'Super+PrintScreen', id: 'directFullscreen' },
  { accelerator: 'Super+Shift+T', id: 'text' }
]

/** Windows no deja registrarlas. Impr Pant sí, aunque después no la entregue: si figura ocupada, la tiene otro programa. */
export const ownedByWindows = (accelerator: string | null | undefined): boolean =>
  windowsKeys.some(k => k.accelerator === accelerator && !k.accelerator.endsWith('PrintScreen'))
