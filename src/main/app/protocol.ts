import { readFile } from 'node:fs/promises'
import { extname, join, normalize, sep } from 'node:path'
import { app, protocol, session } from 'electron'

/** Origen propio en lugar de file://, que da a las páginas más permisos de los que necesitan. */
export const ORIGIN = 'app://recortito'

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.json': 'application/json', '.woff2': 'font/woff2', '.wasm': 'application/wasm'
}

// Los estilos en línea hacen falta: Svelte escribe atributos style. Los scripts solo salen de los archivos de la app.
const CSP = [
  "default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:", "font-src 'self' data:",
  "connect-src 'self' blob: data:", "worker-src 'self' blob:", "media-src 'none'", "object-src 'none'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'"
]
const DEV_CSP = CSP.map(r => r.startsWith('script-src') ? "script-src 'self' 'unsafe-inline'" : r.startsWith('connect-src') ? `${r} ws: http://localhost:*` : r)

export function registerScheme(): void {
  protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, codeCache: true } }])
}

/** Ruta dentro de `root`, o null si la dirección intenta salir de esa carpeta. */
export function safePath(root: string, pathname: string): string | null {
  let decoded: string
  try { decoded = decodeURIComponent(pathname) } catch { return null }
  if (/[\0\\:]/.test(decoded)) return null
  const file = normalize(join(root, decoded))
  return file.startsWith(normalize(root) + sep) ? file : null
}

/** `pages` son páginas mínimas armadas en main (la cuenta regresiva). */
export function serveApp(root: string, pages: Record<string, () => string>, devUrl: string | null): void {
  const headers = { 'Content-Security-Policy': CSP.join('; '), 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-cache' }
  protocol.handle('app', async req => {
    const url = new URL(req.url)
    if (url.host !== 'recortito' || req.method !== 'GET') return new Response(null, { status: 404 })
    const page = pages[url.pathname.slice(1)]
    if (page) return new Response(page(), { headers: { ...headers, 'Content-Type': TYPES['.html']! } })
    const file = safePath(root, url.pathname), type = TYPES[extname(url.pathname).toLowerCase()]
    if (!file || !type) return new Response(null, { status: 404 })
    try { return new Response(new Uint8Array(await readFile(file)), { headers: { ...headers, 'Content-Type': type } }) } catch (e) {
      const code = (e as NodeJS.ErrnoException).code
      return new Response(null, { status: code === 'ENOENT' || code === 'EISDIR' ? 404 : 500 })
    }
  })
  const s = session.defaultSession
  // Las páginas no necesitan ningún permiso del navegador: todo pasa por el puente
  s.setPermissionRequestHandler((_, __, answer) => answer(false))
  s.setPermissionCheckHandler(() => false)
  if (devUrl && !app.isPackaged) {
    s.webRequest.onHeadersReceived({ urls: [`${devUrl}/*`] }, (d, answer) =>
      answer({ responseHeaders: { ...d.responseHeaders, 'Content-Security-Policy': [DEV_CSP.join('; ')] } }))
  }
}
