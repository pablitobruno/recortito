import type { ColorFormat } from '../../shared/settings'

export interface Rgb { r: number; g: number; b: number }
export const colorFormats = [
  { value: 'hex', label: 'HEX' }, { value: 'rgb', label: 'RGB' }, { value: 'hsl', label: 'HSL' }, { value: 'cmyk', label: 'CMYK' }
] as const satisfies { value: ColorFormat; label: string }[]

const hex = ({ r, g, b }: Rgb): string => `#${[r, g, b].map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase()}`

function hsl({ r, g, b }: Rgb): string {
  const max = Math.max(r, g, b) / 255, min = Math.min(r, g, b) / 255, d = max - min, l = (max + min) / 2
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1))
  let h = 0
  if (d) h = max * 255 === r ? ((g - b) / 255 / d + 6) % 6 : max * 255 === g ? (b - r) / 255 / d + 2 : (r - g) / 255 / d + 4
  return `hsl(${Math.round(h * 60) % 360}, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%)`
}

/** Conversión directa, sin perfil de impresión: es una referencia, no una prueba de color. */
function cmyk({ r, g, b }: Rgb): string {
  const k = 1 - Math.max(r, g, b) / 255
  const ink = (v: number): number => k === 1 ? 0 : Math.round((1 - v / 255 - k) / (1 - k) * 100)
  return `cmyk(${ink(r)}%, ${ink(g)}%, ${ink(b)}%, ${Math.round(k * 100)}%)`
}

export const formatColor = (c: Rgb, f: ColorFormat): string =>
  f === 'hex' ? hex(c) : f === 'rgb' ? `rgb(${c.r}, ${c.g}, ${c.b})` : f === 'hsl' ? hsl(c) : cmyk(c)
