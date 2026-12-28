import { net } from 'electron'

export interface Request { url: string; method: 'GET' | 'POST' | 'PUT'; headers: Record<string, string>; body: Buffer | null }
export interface Response { status: number; headers: Record<string, string>; body: string; /** Destino absoluto de una redirección. */ location: string | null }
/** Un solo salto: nunca sigue redirecciones por su cuenta. */
export type Send = (req: Request, opts: { signal: AbortSignal; maxBytes: number }) => Promise<Response>

const plain = (h: Record<string, string | string[]>): Record<string, string> =>
  Object.fromEntries(Object.entries(h).map(([k, v]) => [k.toLowerCase(), Array.isArray(v) ? v.join(', ') : v]))

/** Red de Chromium: respeta el proxy y los certificados del sistema. Sin cookies, credenciales ni caché. */
export const sendWithElectron: Send = (req, { signal, maxBytes }) => new Promise((resolve, reject) => {
  const r = net.request({ url: req.url, method: req.method, redirect: 'manual', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' })
  let settled = false
  const abort = (): void => fail(signal.reason instanceof Error ? signal.reason : new Error('Cancelado'))
  const finish = (fn: () => void): void => {
    if (settled) return
    settled = true
    signal.removeEventListener('abort', abort)
    fn()
  }
  const fail = (e: Error): void => finish(() => { reject(e); r.abort() })
  if (signal.aborted) { abort(); return }
  signal.addEventListener('abort', abort)

  for (const [k, v] of Object.entries(req.headers)) r.setHeader(k, v)
  r.on('redirect', (status, _method, location, headers) =>
    finish(() => { resolve({ status, headers: plain(headers), body: '', location }); r.abort() }))
  r.on('error', fail)
  r.on('response', res => {
    const parts: Buffer[] = []
    let size = 0
    res.on('data', d => {
      size += d.length
      if (size > maxBytes) fail(new Error('La respuesta es demasiado grande'))
      else parts.push(d)
    })
    res.on('error', (e: Error) => fail(e))
    res.on('aborted', () => fail(new Error('Se cortó la conexión')))
    res.on('end', () => finish(() => resolve({ status: res.statusCode, headers: plain(res.headers), body: Buffer.concat(parts).toString('utf8'), location: null })))
  })
  if (req.body) r.write(req.body)
  r.end()
})
