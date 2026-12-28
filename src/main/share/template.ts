// Plantillas de respuesta de los destinos: {response}, {json:ruta}, {regex:patrón|grupo}, {header:nombre} y afines.
import vm from 'node:vm'

export interface TemplateContext {
  body?: string
  headers?: Record<string, string>
  url?: string
  filename?: string
  key?: string
}

export const SUPPORTED = ['response', 'responseurl', 'json', 'regex', 'header', 'filename', 'base64', 'random', 'key'] as const
const REGEX_MS = 200

/** La sintaxis vieja de .sxcu usaba $json:ruta$ en lugar de {json:ruta}. */
export const modernize = (s: string): string =>
  s.replace(/\$(json|xml|regex|header|base64|random|select|response|responseurl|input|filename)(:[^$]*)?\$/gi, (_, f: string, a?: string) => `{${f}${a ?? ''}}`)

/** Solo se escapan los caracteres propios de la plantilla: \d de una expresión regular queda como está. */
const ESCAPABLE = '\\{}|'

type Part = string | { fn: string; raw: string }
export function parse(template: string): Part[] {
  const t = template, out: Part[] = []
  let text = '', i = 0
  while (i < t.length) {
    const c = t[i]!
    if (c === '\\' && ESCAPABLE.includes(t[i + 1] ?? ' ')) { text += t[i + 1]; i += 2; continue }
    if (c !== '{') { text += c; i++; continue }
    let j = i + 1, depth = 1
    for (; j < t.length && depth; j++) {
      if (t[j] === '\\') j++
      else if (t[j] === '{') depth++
      else if (t[j] === '}') depth--
    }
    if (depth) throw new Error('La plantilla tiene una llave sin cerrar.')
    const body = t.slice(i + 1, j - 1), k = body.indexOf(':')
    if (text) { out.push(text); text = '' }
    out.push({ fn: (k < 0 ? body : body.slice(0, k)).trim().toLowerCase(), raw: k < 0 ? '' : body.slice(k + 1) })
    i = j
  }
  if (text) out.push(text)
  return out
}

function split(s: string): string[] {
  const out = ['']
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\' && ESCAPABLE.includes(s[i + 1] ?? ' ')) out[out.length - 1] += s[++i]!
    else if (s[i] === '|') out.push('')
    else out[out.length - 1] += s[i]!
  }
  return out
}

/** Funciones que usa una plantilla, también las anidadas. */
export function functionsIn(template: string): string[] {
  return parse(modernize(template)).flatMap(p => typeof p === 'string' ? [] : [p.fn, ...(p.fn !== 'regex' && p.raw.includes('{') ? functionsIn(p.raw) : [])])
}

export function jsonPath(value: unknown, path: string): string {
  const found = path.replace(/^\$\.?/, '').split(/[.[\]]/).filter(Boolean).map(k => k.replace(/^['"]|['"]$/g, ''))
    .reduce<unknown>((v, k) => typeof v === 'object' && v !== null && Object.hasOwn(v, k) ? (v as Record<string, unknown>)[k] : undefined, value)
  return found === undefined || found === null || typeof found === 'object' ? '' : String(found)
}

/** El patrón viene de un archivo ajeno: se corta si tarda, para que no congele la app. */
function runRegex(input: string, pattern: string, group: string | undefined): string {
  if (pattern.length > 1000) throw new Error('La expresión regular del destino es demasiado larga.')
  try {
    return String(vm.runInNewContext(
      '(() => { const m = new RegExp(p).exec(s); return m ? String((g === null ? m[0] : m.groups?.[g] ?? m[g]) ?? "") : "" })()',
      { p: pattern, s: input, g: group ?? null }, { timeout: REGEX_MS }))
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ERR_SCRIPT_EXECUTION_TIMEOUT') throw new Error('La expresión regular del destino tardó demasiado y se canceló.')
    throw new Error('La expresión regular del destino no es válida.')
  }
}

export function render(template: string, ctx: TemplateContext): string {
  return parse(modernize(template)).map(part => {
    if (typeof part === 'string') return part
    const { fn, raw } = part
    const args = (): string[] => fn !== 'regex' && raw.includes('{') ? [render(raw, ctx)] : split(raw)
    switch (fn) {
      case 'response': return ctx.body ?? ''
      case 'responseurl': return ctx.url ?? ''
      case 'filename': return ctx.filename ?? ''
      case 'key': return ctx.key ?? ''
      case 'header': return ctx.headers?.[args()[0]!.toLowerCase()] ?? ''
      case 'base64': return Buffer.from(args()[0]!).toString('base64')
      case 'random': { const a = args(); return a[Math.floor(Math.random() * a.length)]! }
      case 'json': {
        let value: unknown
        try { value = JSON.parse(ctx.body ?? '') } catch { throw new Error('El destino no respondió con el formato esperado.') }
        return jsonPath(value, args()[0]!)
      }
      case 'regex': { const [pattern, group] = args(); return runRegex(ctx.body ?? '', pattern!, group) }
      default: throw new Error(`La plantilla usa {${fn}}, que esta app no admite.`)
    }
  }).join('')
}
