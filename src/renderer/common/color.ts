export interface Rgb { r: number; g: number; b: number }
export interface Hsv { h: number; s: number; v: number }

/** Acepta #rgb y #rrggbb, con o sin numeral. Devuelve #rrggbb en minúsculas o null. */
export function parseHex(text: string): string | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text.trim())
  if (!m) return null
  const h = m[1]!.toLowerCase()
  return '#' + (h.length === 3 ? [...h].map(c => c + c).join('') : h)
}

export const hexToRgb = (hex: string): Rgb => {
  const n = parseInt((parseHex(hex) ?? '#000000').slice(1), 16)
  return { r: n >> 16, g: (n >> 8) & 255, b: n & 255 }
}
export const rgbToHex = ({ r, g, b }: Rgb): string => '#' + [r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('')

export function rgbToHsv({ r, g, b }: Rgb): Hsv {
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b)
  let h = 0
  if (d) h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return { h: h * 60, s: max ? d / max : 0, v: max / 255 }
}

export function hsvToRgb({ h, s, v }: Hsv): Rgb {
  const f = (n: number): number => { const k = (n + h / 60) % 6; return 255 * v * (1 - s * Math.max(0, Math.min(k, 4 - k, 1))) }
  return { r: f(5), g: f(3), b: f(1) }
}

export function luminance({ r, g, b }: Rgb): number {
  const c = (v: number): number => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4 }
  return 0.2126 * c(r) + 0.7152 * c(g) + 0.0722 * c(b)
}
/** Relación de contraste de WCAG, de 1 a 21. */
export function contrast(a: Rgb, b: Rgb): number {
  const x = luminance(a), y = luminance(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}
/** Negro o blanco, el que mejor se lee encima. */
export const readableOn = (hex: string): '#000000' | '#ffffff' => luminance(hexToRgb(hex)) > 0.179 ? '#000000' : '#ffffff'

export const palette: readonly { value: string; name: string }[] = [
  { value: '#e81123', name: 'Rojo' }, { value: '#ff8c00', name: 'Naranja' }, { value: '#fce100', name: 'Amarillo' }, { value: '#16a34a', name: 'Verde' },
  { value: '#00b7c3', name: 'Turquesa' }, { value: '#0078d4', name: 'Azul' }, { value: '#8764b8', name: 'Violeta' }, { value: '#e3008c', name: 'Rosa' },
  { value: '#000000', name: 'Negro' }, { value: '#7a7574', name: 'Gris' }, { value: '#ffffff', name: 'Blanco' }
]
