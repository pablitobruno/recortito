import { execFile } from 'node:child_process'
import { release } from 'node:os'
import { nativeTheme, systemPreferences } from 'electron'
import type { Settings } from '../../shared/settings'
import type { Look } from '../../shared/types'
import type { WindowKit } from './windows'

const SHADES = ['light3', 'light2', 'light1', 'base', 'dark1', 'dark2', 'dark3'] as const
type Palette = Record<typeof SHADES[number], string>
type Rgb = [number, number, number]

/** Mica y acrílico por ventana existen desde Windows 11 22H2. */
export const supportsMaterials = (platform: string, osRelease: string): boolean =>
  platform === 'win32' && Number(osRelease.split('.')[2]) >= 22621

const parse = (hex: string): Rgb => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)) as Rgb
const format = (c: Rgb): string => `#${c.map(v => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`
export const mix = (hex: string, to: string, t: number): string => {
  const a = parse(hex), b = parse(to)
  return format([0, 1, 2].map(i => a[i]! + (b[i]! - a[i]!) * t) as Rgb)
}

const luminance = (hex: string): number => {
  const [r, g, b] = parse(hex).map(v => { const s = v / 255; return s <= .04045 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4 }) as Rgb
  return .2126 * r + .7152 * g + .0722 * b
}
export const contrast = (a: string, b: string): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + .05) / (lo + .05)
}

/** Paleta que Windows guarda en el registro: siete tonos de cuatro bytes, del más claro al más oscuro. */
export function parsePalette(regOutput: string): Palette | null {
  const hex = /REG_BINARY\s+([0-9A-F]{56,})/i.exec(regOutput)?.[1]
  return hex ? Object.fromEntries(SHADES.map((n, i) => [n, `#${hex.slice(i * 8, i * 8 + 6).toLowerCase()}`])) as Palette : null
}

export const derivePalette = (base: string): Palette => ({
  light3: mix(base, '#ffffff', .6), light2: mix(base, '#ffffff', .4), light1: mix(base, '#ffffff', .2), base,
  dark1: mix(base, '#000000', .15), dark2: mix(base, '#000000', .45), dark3: mix(base, '#000000', .7)
})

/** Botones y textos con el acento, siempre legibles aunque el usuario haya elegido un color extremo. */
export function accentFor(p: Palette, dark: boolean, mac = false): Look['accent'] {
  // En Windows el tema oscuro aclara los botones; en macOS llevan el mismo color en los dos temas
  const fill = dark && !mac ? p.light2 : p.dark1
  let text = mac ? (dark ? p.light2 : p.dark1) : dark ? p.light3 : p.dark2
  const back = dark ? '#202020' : '#f3f3f3', toward = dark ? '#ffffff' : '#000000'
  for (let i = 0; i < 10 && contrast(text, back) < 4.5; i++) text = mix(text, toward, .2)
  return { fill, text, on: contrast(fill, '#000000') >= contrast(fill, '#ffffff') ? '#000000' : '#ffffff' }
}

const readPalette = (): Promise<Palette> => new Promise(done => {
  const base = `#${systemPreferences.getAccentColor().slice(0, 6).toLowerCase()}`
  const derived = derivePalette(/^#[0-9a-f]{6}$/.test(base) ? base : '#0078d4')
  if (process.platform !== 'win32') { done(derived); return }
  // Sin la paleta de Windows (o con ella vieja) los tonos derivados del color base alcanzan
  execFile('reg.exe', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Accent', '/v', 'AccentPalette'], { windowsHide: true, timeout: 3000 },
    (err, out) => done((!err && parsePalette(out)) || derived))
})

export interface LookService {
  get(): Look
  setTheme(theme: Settings['ui']['theme']): void
  /** Material para setBackgroundMaterial en Windows. */
  material(kind: 'mica' | 'acrylic'): 'mica' | 'acrylic' | 'none'
  titleBar(): { color: string; symbolColor: string; height: number }
  onChange(fn: (look: Look) => void): void
}

export async function createLook({ theme, kit }: { theme: Settings['ui']['theme']; kit: WindowKit }): Promise<LookService> {
  nativeTheme.themeSource = theme
  const listeners: ((look: Look) => void)[] = []
  const materials = supportsMaterials(process.platform, release())
  const solid = (): boolean => nativeTheme.prefersReducedTransparency || nativeTheme.inForcedColorsMode || nativeTheme.shouldUseHighContrastColors
  let palette = await readPalette()

  const build = (): Look => {
    const dark = nativeTheme.shouldUseDarkColors, mac = process.platform === 'darwin'
    return {
      platform: mac ? 'darwin' : 'win32',
      theme: dark ? 'dark' : 'light',
      // En macOS es la transparencia clásica (NSVisualEffectView): Liquid Glass necesita un componente nativo que todavía no se conectó
      material: solid() ? 'solid' : mac ? 'vibrancy' : materials ? 'system' : 'solid',
      accent: accentFor(palette, dark, mac),
      reduceTransparency: solid()
    }
  }
  let look = build()

  async function refresh(): Promise<void> {
    palette = await readPalette()
    const next = build()
    if (JSON.stringify(next) === JSON.stringify(look)) return
    look = next
    for (const fn of listeners) fn(look)
    kit.broadcast('look', look)
  }
  nativeTheme.on('updated', () => void refresh())
  if (process.platform === 'win32') systemPreferences.on('accent-color-changed', () => void refresh())

  return {
    get: () => look,
    setTheme(t) { if (nativeTheme.themeSource !== t) nativeTheme.themeSource = t },
    material: kind => materials && !solid() ? kind : 'none',
    titleBar: () => ({ color: '#00000000', symbolColor: nativeTheme.shouldUseDarkColors ? '#ffffff' : '#000000', height: 48 }),
    onChange(fn) { listeners.push(fn) }
  }
}
