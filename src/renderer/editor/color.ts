type Rgb = { r: number; g: number; b: number }

/** Acepta #rgb, #rrggbb y #rrggbbaa, que es lo que guarda el documento. */
export const rgb = (color: string): Rgb => {
  let h = color.replace('#', '')
  if (h.length === 3 || h.length === 4) h = [...h].map(c => c + c).join('')
  const n = Number.parseInt(h.slice(0, 6), 16)
  return Number.isNaN(n) || h.length < 6 ? { r: 0, g: 0, b: 0 } : { r: n >> 16, g: (n >> 8) & 255, b: n & 255 }
}

/** Luminancia relativa de WCAG, de 0 a 1. */
export const luminance = (r: number, g: number, b: number): number => {
  const f = (v: number): number => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}

export const DARK = '#1b1b1b'
export const LIGHT = '#ffffff'

/** Blanco o casi negro, el que mejor se lee sobre ese color. */
export const contrast = (color: string): string => {
  const { r, g, b } = rgb(color)
  // El umbral favorece un poco al blanco: sobre rojos y azules plenos se lee mejor que el negro.
  return luminance(r, g, b) > 0.36 ? DARK : LIGHT
}

const hex2 = (n: number): string => Math.round(n).toString(16).padStart(2, '0')
export const opaque = (color: string): string => {
  const { r, g, b } = rgb(color)
  return `#${hex2(r)}${hex2(g)}${hex2(b)}`
}
export const withAlpha = (color: string, alpha: number): string => opaque(color) + hex2(alpha * 255)
export const scaled = (color: string, k: number): string => {
  const { r, g, b } = rgb(color)
  return `#${hex2(r * k)}${hex2(g * k)}${hex2(b * k)}`
}
