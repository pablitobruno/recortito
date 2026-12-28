import type { Look } from '../../shared/types'
import { standIns } from '../../shared/windows-keys'

type Platform = Look['platform']
export interface KeyLike { key: string; code: string; keyCode: number; ctrlKey: boolean; altKey: boolean; shiftKey: boolean; metaKey: boolean }
export type Modifier = 'Control' | 'Alt' | 'Shift' | 'Super' | 'Command'

const byCode: Record<string, string> = {
  PrintScreen: 'PrintScreen', Space: 'Space', Tab: 'Tab', Enter: 'Return', NumpadEnter: 'Return', Backspace: 'Backspace', Delete: 'Delete', Insert: 'Insert',
  ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown',
  NumpadAdd: 'numadd', NumpadSubtract: 'numsub', NumpadMultiply: 'nummult', NumpadDivide: 'numdiv', NumpadDecimal: 'numdec'
}
// Electron nombra la puntuación según el teclado de Estados Unidos. Solo estas tres son la misma tecla en todos.
const byKeyCode: Record<number, string> = { 188: ',', 189: '-', 190: '.' }

/** Se pueden usar solas o con Mayús: no escriben texto. */
const standalone = /^(F\d{1,2}|PrintScreen|Insert|Home|End|PageUp|PageDown)$/
const modifierKeys = new Set(['Control', 'Alt', 'AltGraph', 'Shift', 'Meta', 'OS'])

export const isModifierKey = (e: KeyLike): boolean => modifierKeys.has(e.key)

/** Modificadores apretados, en el orden que usa defaultHotkeys. */
export function modifiersOf(e: KeyLike, platform: Platform): Modifier[] {
  const out: Modifier[] = []
  if (e.metaKey) out.push(platform === 'darwin' ? 'Command' : 'Super')
  if (e.ctrlKey) out.push('Control')
  if (e.altKey) out.push('Alt')
  if (e.shiftKey) out.push('Shift')
  return out
}

/** Nombre de Electron para la tecla, o null si no se puede usar en un atajo. */
export function keyOf(e: KeyLike): string | null {
  // Las teclas que aprieta un programa, como la sustituta de key-hook.ts, llegan sin code
  const f = e.code || e.key
  if (/^F([1-9]|1\d|2[0-4])$/.test(f)) return f
  if (byCode[e.code]) return byCode[e.code]!
  // La letra sale de la distribución activa (en AZERTY, KeyQ es la A); con AltGr key trae otro símbolo.
  if (/^[a-z]$/i.test(e.key)) return e.key.toUpperCase()
  if (/^Key[A-Z]$/.test(e.code) && e.keyCode >= 65 && e.keyCode <= 90) return String.fromCharCode(e.keyCode)
  if (/^Digit\d$/.test(e.code)) return e.code.slice(5)
  if (/^Numpad\d$/.test(e.code)) return `num${e.code.slice(6)}`
  return byKeyCode[e.keyCode] ?? null
}

/** La tecla que apretó la persona cuando la app reemplaza los atajos de Windows y a la página le llega la sustituta. S y T solo se reemplazan con Win+Mayús. */
export function originalKey(key: string | null, mods: readonly Modifier[]): string | null {
  const from = Object.entries(standIns).find(([, to]) => to === key)?.[0]
  const swapped = from === 'PrintScreen' || (mods.length === 2 && mods.includes('Super') && mods.includes('Shift'))
  return from && swapped ? from : key
}

// Un atajo global le quita la combinación a todos los programas: estas son de uso diario.
const reserved: Record<Platform, Set<string>> = {
  win32: new Set(['Control+C', 'Control+X', 'Control+V', 'Control+Z', 'Control+Y', 'Control+A', 'Control+S', 'Control+P', 'Control+F', 'Control+W', 'Control+T', 'Control+N', 'Alt+F4', 'Alt+Tab', 'Super+L', 'Super+D', 'Super+E', 'Super+R', 'Super+Tab', 'Control+Alt+Delete']),
  darwin: new Set(['Command+C', 'Command+X', 'Command+V', 'Command+Z', 'Command+A', 'Command+S', 'Command+P', 'Command+F', 'Command+W', 'Command+T', 'Command+N', 'Command+Q', 'Command+H', 'Command+M', 'Command+Tab', 'Command+Space'])
}

export type Recorded = { ok: true; accelerator: string } | { ok: false; reason: string }

export function buildAccelerator(mods: readonly Modifier[], key: string | null, platform: Platform): Recorded {
  if (!key) return { ok: false, reason: 'Esa tecla no se puede usar en un atajo. Probá con una letra, un número o una tecla de función.' }
  const strong = mods.some(m => m !== 'Shift')
  if (!strong && !standalone.test(key)) {
    return { ok: false, reason: platform === 'darwin'
      ? 'Sumá ⌘, ⌃ u ⌥ a esa tecla, o usá una de función como F6.'
      : 'Sumá Ctrl, Alt o Win a esa tecla, o usá una de función como F6.' }
  }
  const accelerator = [...mods, key].join('+')
  if (reserved[platform].has(accelerator)) {
    return { ok: false, reason: 'Esa combinación la usan casi todos los programas. Elegí otra para no perderla.' }
  }
  return { ok: true, accelerator }
}
