// Importa la definición de un destino en formato .sxcu. Lo que no se puede reproducir igual se rechaza con el motivo.
import { createHash } from 'node:crypto'
import type { UploadHost } from '../../shared/types'
import { functionsIn, modernize, parse, render, SUPPORTED } from './template'
import { cleanHost, secureUrl } from './validate'

export interface Imported { host: UploadHost; /** Clave que traía el archivo; hay que guardarla cifrada. */ key: string | null }

type Raw = Record<string, unknown>
const SECRET_NAME = /auth|token|secret|passw|api[-_]?key|^key$|userhash|^(pass|pwd|pin)$|clave|contrase|credential|session|cookie|signature/i
/** Un nombre propio no dice que guarda una clave, pero una tira larga de letras y números sin sentido sí. */
const looksRandom = (v: string): boolean => /^[\w+/=.~-]{16,}$/.test(v) && /\d/.test(v) && /[a-z]/i.test(v)
/** El valor escrito, si no depende de nada: {base64:usuario:clave} esconde tan poco como la clave suelta. */
const constant = (v: string): string | null =>
  parse(v).every(p => typeof p === 'string' || (p.fn === 'base64' && !p.raw.includes('{'))) ? render(v, {}) : null
const RESPONSE_ONLY = ['response', 'responseurl', 'json', 'regex', 'header']

function strings(v: unknown, what: string): Record<string, string> {
  if (v === undefined || v === null) return {}
  if (typeof v !== 'object' || Array.isArray(v)) throw new Error(`El archivo tiene un campo "${what}" que no se entiende.`)
  // Los valores nulos equivalen a no mandar el campo
  return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null && x !== undefined).map(([k, x]) => [k, String(x)]))
}

function checkTemplate(t: string, what: string, response: boolean): void {
  let used: string[]
  try { used = functionsIn(t) } catch { throw new Error(`El campo "${what}" del archivo tiene un error de escritura.`) }
  const bad = used.find(f => !(SUPPORTED as readonly string[]).includes(f) || (!response && RESPONSE_ONLY.includes(f)))
  if (bad) throw new Error(`Este destino usa {${bad}} en "${what}", que todavía no se admite.`)
  for (const p of parse(modernize(t))) {
    if (typeof p === 'string') continue
    const args = p.raw.replace(/\\./g, '').split('|').length
    if ((p.fn === 'json' && args > 1) || (p.fn === 'regex' && args > 2)) throw new Error(`Este destino usa {${p.fn}} con varios parámetros en "${what}", que todavía no se admite.`)
  }
}

export function importSxcu(json: string): Imported {
  let j: Raw
  try {
    const v: unknown = JSON.parse(json.replace(/^\uFEFF/, ''))
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new Error()
    j = v as Raw
  } catch { throw new Error('El archivo no es un .sxcu válido.') }

  const text = (k: string): string => typeof j[k] === 'string' ? (j[k] as string).trim() : ''
  // Antes de analizarlos: un texto enorme dejaría la app sin responder
  const long = ['RequestURL', 'URL', 'DeletionURL', 'ErrorMessage'].some(k => text(k).length > 2000)
    || [j.Parameters, j.Headers, j.Arguments].some(g => typeof g === 'object' && g !== null && (Object.keys(g).length > 40 || Object.values(g).some(v => String(v).length > 4000)))
  if (long) throw new Error('El archivo tiene datos demasiado largos para un destino.')
  const types = text('DestinationType')
  if (types && !/ImageUploader|FileUploader/i.test(types)) throw new Error('Este archivo no describe un destino para imágenes.')
  if (!text('RequestURL')) throw new Error('El archivo no dice a qué dirección subir.')

  const method = (text('RequestMethod') || text('RequestType') || 'POST').toUpperCase()
  if (method !== 'POST' && method !== 'PUT') throw new Error(`Este destino usa el método ${method.slice(0, 20)}, que no sirve para subir imágenes.`)
  const kind = text('Body') || (text('FileFormName') ? 'MultipartFormData' : 'None')
  const body = kind === 'MultipartFormData' ? 'multipart' : kind === 'Binary' ? 'binary' : null
  if (!body) throw new Error(`Este destino envía los datos como "${kind.slice(0, 40)}", que todavía no se admite. Se admiten formulario y archivo binario.`)

  const params = strings(j.Parameters, 'Parameters'), headers = strings(j.Headers, 'Headers'), args = strings(j.Arguments, 'Arguments')
  const url = modernize(text('RequestURL')), urlTemplate = modernize(text('URL')) || '{response}'
  checkTemplate(url, 'RequestURL', false)
  for (const [what, group] of [['Parameters', params], ['Headers', headers], ['Arguments', args]] as const)
    for (const [k, v] of Object.entries(group)) { group[k] = modernize(v); checkTemplate(v, what, false) }
  checkTemplate(urlTemplate, 'URL', true)
  checkTemplate(text('DeletionURL'), 'DeletionURL', true)
  checkTemplate(text('ErrorMessage'), 'ErrorMessage', true)

  const target = secureUrl(url)
  if (!target) throw new Error('La dirección del destino tiene que empezar con https://')

  // Las claves que vienen escritas en el archivo no deben quedar en la configuración en texto plano
  const keys = new Set<string>()
  const hide = (v: string): string => {
    const plain = constant(v)
    if (!plain?.trim()) return v
    const m = /^((?:Bearer|Basic|Token|Client-ID)\s+)?([\s\S]+)$/i.exec(plain)!
    keys.add(m[2]!)
    return `${m[1] ?? ''}{key}`
  }
  const groups = [params, headers, args]
  for (const group of groups) for (const [k, v] of Object.entries(group)) if (SECRET_NAME.test(k)) group[k] = hide(v)
  if (keys.size > 1) throw new Error('Este destino usa más de una clave, que todavía no se admite.')
  // Un valor que solo parece al azar puede ser el código de un álbum: si ya hay una clave se deja escrito y se avisa
  let exposed = false
  for (const group of groups)
    for (const [k, v] of Object.entries(group)) {
      const plain = constant(v) ?? ''
      if (SECRET_NAME.test(k) || !looksRandom(plain)) continue
      if (keys.size === 0 || keys.has(plain)) group[k] = hide(v); else exposed = true
    }
  for (const [k, v] of target.searchParams) if (SECRET_NAME.test(k) && v) throw new Error('Este destino lleva una clave dentro de la dirección, y ahí no se puede proteger. Pasala a "Parameters" en el archivo.')
  // Los webhooks llevan la clave como un tramo de la dirección. Hay lugar para una sola: si sobra otra, se avisa
  const inPath = target.pathname.split('/').map(p => { try { return decodeURIComponent(p) } catch { return p } }).filter(looksRandom)
  const secret = inPath.length === 1 && [...keys].every(k => k === inPath[0]) ? inPath[0]! : null
  if (secret) keys.add(secret)
  if ((inPath.length > 0 && !secret) || [...target.searchParams.values()].some(looksRandom)) exposed = true
  // Estos textos se guardan como vienen: la clave puede estar repetida adentro
  const deleteTemplate = modernize(text('DeletionURL')), errorTemplate = modernize(text('ErrorMessage'))
  for (const t of [urlTemplate, deleteTemplate, errorTemplate]) {
    if ([...keys].some(k => t.includes(k) || t.includes(encodeURIComponent(k)))) exposed = true
    for (const [, k, v] of t.matchAll(/[?&]([^=&#{}\s]+)=([^&#{}\s]+)/g)) if (SECRET_NAME.test(k!) && v) exposed = true
  }
  const hidden = secret === null ? url : url.replace(/^([a-z]+:\/\/[^/?#]+)([^?#]*)/i, (_, server: string, path: string) =>
    server + path.split('/').map(p => { try { return decodeURIComponent(p) === secret ? '{key}' : p } catch { return p } }).join('/'))

  const name = (text('Name') || target.host).slice(0, 80)
  const host = cleanHost({
    // El id depende de la dirección: otra dirección es otro destino y vuelve a pedir permiso
    id: `propio-${createHash('sha256').update(`${method} ${url}`).digest('hex').slice(0, 16)}`,
    name, method, url: hidden, body, urlTemplate, params, headers, args,
    fileField: body === 'multipart' ? text('FileFormName') || 'file' : undefined,
    deleteTemplate, errorTemplate,
    needsKey: keys.size > 0,
    notice: `Destino importado de un archivo. Las imágenes se envían a ${target.host}. Usalo solo si confiás en quien lo administra.${exposed ? ' El archivo trae un dato que parece una clave y queda en la configuración sin cifrar.' : ''}`
  })
  if (!host) throw new Error('El archivo tiene datos que no se pueden usar como destino.')
  return { host, key: [...keys][0] ?? null }
}
