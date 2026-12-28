import { createHash, createHmac } from 'node:crypto'

const enc = (s: string): string => encodeURIComponent(s).replace(/[!'()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
const hmac = (key: string | Buffer, data: string): Buffer => createHmac('sha256', key).update(data).digest()

export interface PresignOptions {
  method: 'GET' | 'PUT'
  /** https://servidor[:puerto], sin ruta. */
  origin: string
  /** Empieza con "/" y va sin codificar. */
  path: string
  region: string
  accessKeyId: string
  secretAccessKey: string
  /** Segundos; S3 admite hasta 7 días. */
  expires: number
  now?: Date
}

/** Firma V4 en la dirección: sirve para AWS, R2, B2 y cualquier servicio compatible. */
export function presign(o: PresignOptions): string {
  const url = new URL(o.origin), t = (o.now ?? new Date()).toISOString().replace(/[:-]|\.\d{3}/g, ''), day = t.slice(0, 8)
  const scope = `${day}/${o.region}/s3/aws4_request`
  const query = Object.entries({
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256', 'X-Amz-Credential': `${o.accessKeyId}/${scope}`, 'X-Amz-Date': t,
    'X-Amz-Expires': String(Math.min(604_800, Math.max(1, Math.floor(o.expires)))), 'X-Amz-SignedHeaders': 'host'
  }).map(([k, v]) => `${enc(k)}=${enc(v)}`).sort().join('&')
  const uri = o.path.split('/').map(enc).join('/')
  const canonical = [o.method, uri, query, `host:${url.host}\n`, 'host', 'UNSIGNED-PAYLOAD'].join('\n')
  const toSign = ['AWS4-HMAC-SHA256', t, scope, createHash('sha256').update(canonical).digest('hex')].join('\n')
  const key = ['s3', 'aws4_request'].reduce<Buffer>(hmac, hmac(hmac(`AWS4${o.secretAccessKey}`, day), o.region))
  return `${url.origin}${uri}?${query}&X-Amz-Signature=${createHmac('sha256', key).update(toSign).digest('hex')}`
}

/** Dirección pública de un objeto bajo la base que indicó el usuario. */
export const publicUrl = (base: string, key: string): string =>
  `${base.replace(/\/+$/, '')}/${key.split('/').map(enc).join('/')}`
