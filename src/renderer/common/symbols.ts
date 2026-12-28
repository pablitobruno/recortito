import type { Symbols } from '../../shared/types'
import type { IconRole } from './icons'

let known: Symbols = {}
/** El sistema tiene un símbolo para esta función. Si no, se usa el dibujo propio. */
export const hasSymbol = (role: IconRole): boolean => role in known

/** Una regla por símbolo, para no repetir la imagen en cada ícono. Las medidas son respecto de --box, el lado del ícono. */
export function useSymbols(symbols: Symbols): void {
  known = symbols
  const rules = Object.entries(symbols).map(([role, s]) => `.sf-${role}{--w:${s.w.toFixed(3)};--h:${s.h.toFixed(3)};mask-image:url(${s.url})}`)
  if (!rules.length) return
  const sheet = new CSSStyleSheet()
  sheet.replaceSync(rules.join('\n'))
  document.adoptedStyleSheets.push(sheet)
}
