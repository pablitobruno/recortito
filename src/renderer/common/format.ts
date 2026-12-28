import type { Look } from '../../shared/types'

type Platform = Look['platform']
const locale = 'es-AR'
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR

const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 })
const time = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const weekday = new Intl.DateTimeFormat(locale, { weekday: 'long' })
const full = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

const midnight = (t: number): number => new Date(t).setHours(0, 0, 0, 0)
/** Días de calendario entre dos momentos; redondear absorbe los cambios de hora. */
const daysBetween = (from: number, to: number): number => Math.round((midnight(to) - midnight(from)) / DAY)

/** «recién», «hace 5 min», «hoy, 09:30», «ayer, 14:30», «lunes, 14:30», «12 mar», «12 mar 2025» */
export function relativeDate(at: number, now: number = Date.now()): string {
  const ago = now - at
  if (ago < MIN && ago > -MIN) return 'recién'
  if (ago > 0 && ago < HOUR) return `hace ${Math.floor(ago / MIN)} min`
  const days = daysBetween(at, now)
  if (days === 0) return ago > 0 && ago < 6 * HOUR ? `hace ${Math.floor(ago / HOUR)} h` : `hoy, ${time.format(at)}`
  if (days === 1) return `ayer, ${time.format(at)}`
  if (days > 1 && days < 7) return `${weekday.format(at)}, ${time.format(at)}`
  const d = new Date(at)
  const short = `${d.getDate()} ${months[d.getMonth()]}`
  return d.getFullYear() === new Date(now).getFullYear() ? short : `${short} ${d.getFullYear()}`
}

/** Encabezado para agrupar por día: «Hoy», «Ayer», «Lunes», «12 mar» */
export function dayLabel(at: number, now: number = Date.now()): string {
  const days = daysBetween(at, now)
  const text = days === 0 ? 'hoy' : days === 1 ? 'ayer' : days > 1 && days < 7 ? weekday.format(at) : relativeDate(at, now)
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export const fullDate = (at: number): string => full.format(at)

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`

/** Vencimiento de un enlace: «vence en 3 días», «vence en 2 horas», «vencido» */
export function expiry(at: number, now: number = Date.now()): string {
  const left = at - now
  if (left <= 0) return 'vencido'
  if (left < HOUR) return `vence en ${plural(Math.max(1, Math.round(left / MIN)), 'minuto', 'minutos')}`
  if (left < 2 * DAY) return `vence en ${plural(Math.round(left / HOUR), 'hora', 'horas')}`
  return `vence en ${plural(Math.round(left / DAY), 'día', 'días')}`
}

export function fileSize(bytes: number): string {
  if (bytes < 1024) return plural(bytes, 'byte', 'bytes')
  const units = ['KB', 'MB', 'GB', 'TB']
  let n = bytes / 1024, i = 0
  while (n >= 1023.95 && i < units.length - 1) { n /= 1024; i++ }
  return `${number.format(n)} ${units[i]}`
}

export const dimensions = (width: number, height: number): string => `${width} × ${height}`

// ── Atajos ──────────────────────────────────────────────────────────────

const aliases: Record<string, string> = {
  ctrl: 'control', cmd: 'command', option: 'alt', altgr: 'alt', meta: 'super', win: 'super', esc: 'escape', enter: 'return'
}
const winNames: Record<string, string> = {
  control: 'Ctrl', alt: 'Alt', shift: 'Mayús', super: 'Win', command: 'Win',
  printscreen: 'Impr Pant', escape: 'Esc', return: 'Enter', space: 'Espacio', tab: 'Tab', backspace: 'Retroceso', delete: 'Supr', insert: 'Insert',
  up: 'Flecha arriba', down: 'Flecha abajo', left: 'Flecha izquierda', right: 'Flecha derecha',
  home: 'Inicio', end: 'Fin', pageup: 'Re Pág', pagedown: 'Av Pág', plus: '+',
  numadd: 'Num +', numsub: 'Num -', nummult: 'Num *', numdiv: 'Num /', numdec: 'Num .'
}
const macNames: Record<string, string> = {
  ...winNames, control: '⌃', alt: '⌥', shift: '⇧', super: '⌘', command: '⌘',
  escape: '⎋', return: '↩', tab: '⇥', backspace: '⌫', delete: '⌦', up: '↑', down: '↓', left: '←', right: '→', home: '↖', end: '↘', pageup: '⇞', pagedown: '⇟'
}
/** Orden en que cada sistema escribe los modificadores. */
const order: Record<Platform, string[]> = { win32: ['super', 'control', 'alt', 'shift'], darwin: ['control', 'alt', 'shift', 'command'] }

const normal = (part: string, platform: Platform): string => {
  const k = part.trim().toLowerCase()
  if (k === 'commandorcontrol' || k === 'cmdorctrl') return platform === 'darwin' ? 'command' : 'control'
  const known = aliases[k] ?? k
  return platform === 'darwin' && known === 'super' ? 'command' : platform === 'win32' && known === 'command' ? 'super' : known
}

/** Teclas de un atajo de Electron con el nombre que ve el usuario, en el orden de su sistema. */
export function acceleratorKeys(accelerator: string, platform: Platform): string[] {
  const parts = accelerator.split('+').filter(Boolean).map(p => normal(p, platform))
  const mods = order[platform].filter(m => parts.includes(m))
  const names = platform === 'darwin' ? macNames : winNames
  return [...mods, ...parts.filter(p => !order[platform].includes(p))]
    .map(p => names[p] ?? (/^num\d$/.test(p) ? `Num ${p.slice(3)}` : p.toUpperCase()))
}

/** «Ctrl + Mayús + 1» en Windows, «⇧⌘1» en macOS */
export const acceleratorText = (accelerator: string, platform: Platform): string =>
  acceleratorKeys(accelerator, platform).join(platform === 'darwin' ? '' : ' + ')

/** Valor para aria-keyshortcuts. */
export function ariaShortcut(accelerator: string, platform: Platform): string {
  const names: Record<string, string> = { control: 'Control', alt: 'Alt', shift: 'Shift', super: 'Meta', command: 'Meta', return: 'Enter', up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', space: 'Space', escape: 'Escape', delete: 'Delete', plus: '+' }
  return accelerator.split('+').filter(Boolean).map(p => { const k = normal(p, platform); return names[k] ?? p.trim() }).join('+')
}
