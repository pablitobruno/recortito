import type { UploadHost } from '../../shared/types'

type Raw = Record<string, unknown>
const isObj = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v)
const str = (v: unknown, max: number): string | null => typeof v === 'string' && v.length <= max ? v : null

export const isLocal = (host: string): boolean =>
  /^(localhost|127(\.\d{1,3}){3}|\[::1\])$/.test(host) || host.endsWith('.localhost')

/** https siempre; http solo hacia esta misma computadora. */
export function secureUrl(raw: string): URL | null {
  if (!URL.canParse(raw)) return null
  const u = new URL(raw)
  if (u.username || u.password) return null
  return u.protocol === 'https:' || (u.protocol === 'http:' && isLocal(u.hostname)) ? u : null
}

function dict(v: unknown): Record<string, string> | undefined | null {
  if (v === undefined || v === null) return undefined
  if (!isObj(v)) return null
  const all = Object.entries(v)
  if (all.length > 40 || all.some(([k, x]) => !k || k.length > 200 || typeof x !== 'string' || x.length > 4000)) return null
  return Object.fromEntries(all) as Record<string, string>
}

/** Valida un destino propio que viene de la configuración o de un renderer. null = descartar. */
export function cleanHost(v: unknown): UploadHost | null {
  if (!isObj(v)) return null
  const id = str(v.id, 80), name = str(v.name, 80), url = str(v.url, 2000), urlTemplate = str(v.urlTemplate, 2000), notice = str(v.notice, 1000)
  const params = dict(v.params), headers = dict(v.headers), args = dict(v.args)
  if (!id || !/^[\w.-]+$/.test(id) || !name || !url || !urlTemplate || notice === null) return null
  // La clave puede ir dentro de la URL, pero nunca decidir el servidor. Se mira ya interpretada: https:/a{key} también vale como dirección
  if (!secureUrl(url.replaceAll('{key}', 'k')) || !URL.canParse(url) || /[{}]|%7[bd]/i.test(new URL(url).host)) return null
  if (params === null || headers === null || args === null) return null
  if ((v.method !== 'POST' && v.method !== 'PUT') || (v.body !== 'multipart' && v.body !== 'binary')) return null
  const out: UploadHost = { id, name, builtin: false, method: v.method, url, body: v.body, urlTemplate, notice }
  if (params) out.params = params
  if (headers) out.headers = headers
  if (args) out.args = args
  const fileField = str(v.fileField, 200), del = str(v.deleteTemplate, 2000), err = str(v.errorTemplate, 2000)
  if (fileField) out.fileField = fileField
  if (del) out.deleteTemplate = del
  if (err) out.errorTemplate = err
  if (typeof v.maxBytes === 'number' && v.maxBytes > 0) out.maxBytes = v.maxBytes
  if (typeof v.expires === 'number' && v.expires > 0) out.expires = v.expires
  if (v.needsKey === true) out.needsKey = true
  return out
}
