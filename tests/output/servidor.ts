import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { Send } from '../../src/main/share/http'

export interface Hit { method: string; url: string; headers: IncomingMessage['headers']; body: Buffer }
type Handler = (hit: Hit, res: ServerResponse) => void

/** Servidor local que registra lo que recibe. */
export async function localServer(handler: Handler) {
  const hits: Hit[] = [], state = { handler }
  const server = createServer((req, res) => {
    const parts: Buffer[] = []
    req.on('data', (d: Buffer) => parts.push(d)).on('end', () => {
      const hit = { method: req.method!, url: req.url!, headers: req.headers, body: Buffer.concat(parts) }
      hits.push(hit)
      state.handler(hit, res)
    })
  })
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r))
  const { port } = server.address() as AddressInfo
  return { hits, base: `http://127.0.0.1:${port}`, on: (h: Handler) => { state.handler = h; hits.length = 0 }, close: () => { server.closeAllConnections(); server.close() } }
}

/** El mismo contrato que sendWithElectron, sobre fetch de Node. */
export const sendWithFetch: Send = async (req, { signal, maxBytes }) => {
  const r = await fetch(req.url, { method: req.method, headers: req.headers, body: req.body as Uint8Array<ArrayBuffer> | null, redirect: 'manual', signal })
  const parts: Uint8Array[] = []
  let size = 0
  if (r.body) for await (const d of r.body) { size += d.length; if (size > maxBytes) throw new Error('grande'); parts.push(d) }
  const l = r.headers.get('location')
  return { status: r.status, headers: Object.fromEntries(r.headers), body: Buffer.concat(parts).toString('utf8'), location: l && r.status >= 300 && r.status < 400 ? new URL(l, req.url).href : null }
}
