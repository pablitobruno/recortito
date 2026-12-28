// Plantillas de nombre de archivo. Puro: lo usan el guardado y la vista previa de Ajustes.
import type { CaptureMode } from './types'

export interface NameContext {
  date: Date
  title: string
  app: string
  counter: number
  width: number
  height: number
  mode: CaptureMode
}

export interface NameVariable { name: string; description: string; example: string }

const MODES: Record<CaptureMode, string> = {
  region: 'región', freehand: 'forma libre', window: 'ventana', monitor: 'monitor', fullscreen: 'pantalla completa', 'last-region': 'última región'
}

export const nameVariables: readonly NameVariable[] = [
  { name: '{fecha}', description: 'Fecha de la captura. Acepta formato, como {fecha:dd-MM-yy} o {fecha:MMMM}', example: '2026-12-27' },
  { name: '{hora}', description: 'Hora de la captura. Acepta formato, como {hora:HH.mm}', example: '18.05.09' },
  { name: '{ventana}', description: 'Título de la ventana capturada', example: 'Informe anual' },
  { name: '{app}', description: 'Programa capturado', example: 'Navegador' },
  { name: '{contador}', description: 'Número que aumenta con cada archivo. {contador:4} completa con ceros', example: '1' },
  { name: '{ancho}', description: 'Ancho de la imagen en píxeles', example: '1280' },
  { name: '{alto}', description: 'Alto de la imagen en píxeles', example: '720' },
  { name: '{modo}', description: 'Tipo de captura', example: 'región' }
]

export const sampleContext = (counter = 1): NameContext =>
  ({ date: new Date(2026, 11, 27, 18, 5, 9), title: 'Informe anual', app: 'Navegador', counter, width: 1280, height: 720, mode: 'region' })

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const DAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
const two = (n: number): string => String(n).padStart(2, '0')

export const formatDate = (d: Date, format: string): string =>
  format.replace(/yyyy|yy|MMMM|MM|dddd|dd|HH|mm|ss|SSS/g, t => {
    switch (t) {
      case 'yyyy': return String(d.getFullYear())
      case 'yy': return two(d.getFullYear() % 100)
      case 'MMMM': return MONTHS[d.getMonth()]!
      case 'MM': return two(d.getMonth() + 1)
      case 'dddd': return DAYS[d.getDay()]!
      case 'dd': return two(d.getDate())
      case 'HH': return two(d.getHours())
      case 'mm': return two(d.getMinutes())
      case 'ss': return two(d.getSeconds())
      default: return String(d.getMilliseconds()).padStart(3, '0')
    }
  })

const VARIABLE = /\{(\w+)(?::([^{}]*))?\}/g

function valueOf(name: string, arg: string | undefined, c: NameContext): string | null {
  switch (name) {
    case 'fecha': return formatDate(c.date, arg || 'yyyy-MM-dd')
    case 'hora': return formatDate(c.date, arg || 'HH.mm.ss')
    case 'ventana': return shorten(clean(c.title), 80, 160)
    case 'app': return shorten(clean(c.app), 60, 120)
    case 'contador': return String(c.counter).padStart(Math.min(10, Number(arg) || 1), '0')
    case 'ancho': return String(c.width)
    case 'alto': return String(c.height)
    case 'modo': return MODES[c.mode]
    default: return null
  }
}

/** Nombres que Windows reserva aunque lleven extensión. */
const RESERVED = /^(con|prn|aux|nul|conin\$|conout\$|com[0-9¹²³]|lpt[0-9¹²³])\s*(\.|$)/i
// Controles, invisibles y marcas de dirección, que permiten disfrazar una extensión
const INVISIBLE = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g
const utf8 = new TextEncoder()

const clean = (s: string): string => s.toWellFormed().replace(INVISIBLE, '').replace(/[<>:"/\\|?*]/g, '-')

/** Recorta sin partir un carácter compuesto. macOS limita por bytes; Windows, por unidades UTF-16. */
export function shorten(s: string, units: number, bytes: number): string {
  if (s.length <= units && utf8.encode(s).length <= bytes) return s
  let out = '', size = 0
  for (const ch of s) {
    size += utf8.encode(ch).length
    if (out.length + ch.length > units || size > bytes) break
    out += ch
  }
  return out
}

/** Un tramo de ruta válido en Windows y macOS, o cadena vacía si no queda nada útil. */
export function safeSegment(s: string, units = 120): string {
  const trim = (t: string): string => t.replace(/^[\s.]+|[\s.]+$/g, '')
  const t = trim(shorten(trim(clean(s).replace(/\s+/g, ' ')), units, units * 2))
  return RESERVED.test(t) ? `_${t}` : t
}

/**
 * Ruta relativa sin extensión, con "/" entre carpetas. Las barras de la plantilla crean subcarpetas;
 * las que vengan en un título o en un formato de fecha, no. Nunca sale de la carpeta elegida.
 */
export function expandName(template: string, c: NameContext): string {
  const parts = template.split(/[\\/](?![^{}]*\})/).map(part =>
    safeSegment(part.replace(VARIABLE, (all, name: string, arg?: string) => valueOf(name, arg, c) ?? all)))
  const name = parts.pop() || 'Captura'
  return [...parts.filter(Boolean).slice(0, 8), name].join('/')
}

/**
 * Nombre sin extensión para subir. Lo ve cualquiera que tenga el enlace: deja afuera la ventana y el programa,
 * que pueden contar más de lo que se quiso compartir. Sin espacios, que varios servicios borran pegando las palabras.
 */
export function uploadName(template: string, c: NameContext): string {
  let name = expandName(template, { ...c, title: '', app: '' }).split('/').at(-1)!
  // Los signos que rodeaban lo que se quitó
  if (/\{(?:ventana|app)(?::[^{}]*)?\}/.test(template))
    name = name.replace(/\(\s*\)|\[\s*\]/g, '').replace(/([-_–—·|,])(?:\s*[-_–—·|,])+/g, '$1').replace(/^[\s\-_–—·|,.]+|[\s\-_–—·|,.]+$/g, '')
  return shorten(name || 'Captura', 100, 200).trim().replace(/\s+/g, '_')
}

export const usesCounter = (template: string): boolean => /\{contador(?::[^{}]*)?\}/.test(template)

/** Aviso para Ajustes, o null si la plantilla está bien. */
export function templateProblem(template: string): string | null {
  if (!template.trim()) return 'El nombre está vacío: se va a usar "Captura".'
  for (const m of template.matchAll(VARIABLE)) {
    if (valueOf(m[1]!, m[2], sampleContext()) === null) return `La variable ${m[0]} no existe. Elegí una de la lista.`
  }
  return null
}

/** Vista previa con datos de ejemplo, con la extensión incluida. */
export const previewName = (template: string, extension: string, context: NameContext = sampleContext()): string =>
  `${expandName(template, context)}.${extension}`
