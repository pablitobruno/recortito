import { randomBytes } from 'node:crypto'
import type { Secrets, SettingsStore, Shell, Uploader, UploadResult } from '../contracts'
import type { UploadHost } from '../../shared/types'
import { createConsent, type Destination } from './consent'
import { builtinHosts, s3Host, S3_ID, shorteners } from './hosts'
import { sendWithElectron, type Request, type Response, type Send } from './http'
import { presign, publicUrl } from './s3'
import { importSxcu, type Imported } from './sxcu'
import { render, type TemplateContext } from './template'
import { isLocal, secureUrl } from './validate'

export interface UploaderOptions {
  settings: SettingsStore
  secrets: Secrets
  ask: Shell['ask']
  send?: Send
}

const MAX_RESPONSE = 1_000_000
const MAX_HOPS = 4
/** 30 s de margen más lo que tarde una conexión lenta (unos 50 KB/s). */
const timeoutFor = (bytes: number): number => Math.min(600_000, 30_000 + Math.ceil(bytes / 50))

/** Dirección que se va a copiar y abrir: solo http o https, sin usuario ni contraseña. */
function linkFrom(text: string): string | null {
  const raw = text.trim()
  if (!raw || raw.length > 4000 || /\s/.test(raw) || !URL.canParse(raw)) return null
  const u = new URL(raw)
  return (u.protocol === 'https:' || u.protocol === 'http:') && !u.username && !u.password ? u.href : null
}

function multipart(fields: Record<string, string>, file: { field: string; name: string; mime: string; data: Buffer }): { type: string; body: Buffer } {
  const boundary = `----Limite${randomBytes(16).toString('hex')}`
  const quote = (s: string): string => s.replace(/"/g, '%22').replace(/\r/g, '%0D').replace(/\n/g, '%0A')
  const parts = Object.entries(fields).map(([k, v]) => Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${quote(k)}"\r\n\r\n${v}\r\n`))
  return {
    type: `multipart/form-data; boundary=${boundary}`,
    body: Buffer.concat([...parts,
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${quote(file.field)}"; filename="${quote(file.name)}"\r\nContent-Type: ${file.mime}\r\n\r\n`),
      file.data, Buffer.from(`\r\n--${boundary}--\r\n`)])
  }
}

export function createUploader({ settings, secrets, ask, send = sendWithElectron }: UploaderOptions): Uploader {
  const consent = createConsent({ settings, ask })
  /** El último .sxcu elegido, con su clave, hasta que el usuario confirma el destino. */
  let imported: Imported | null = null

  const NONE = 'Todavía no elegiste a qué servicio subir. Elegilo en Compartir.'
  const GONE = 'El servicio elegido ya no existe. Elegí otro en Compartir.'
  const hosts = (): UploadHost[] => {
    const { custom, s3 } = settings.get().share
    return [...structuredClone(builtinHosts), s3Host(s3), ...custom]
  }
  const find = (id: string): UploadHost => {
    const h = hosts().find(x => x.id === id)
    if (!h) throw new Error(id ? GONE : NONE)
    return h
  }

  /** Los permisos de S3 valen para un servidor y un espacio, no para "S3" en general. */
  function destination(h: UploadHost): Destination {
    const server = URL.canParse(h.url) ? new URL(h.url).host : h.url
    const id = h.id === S3_ID ? `${S3_ID}:${server}/${settings.get().share.s3.bucket}` : h.id
    return { id, name: h.name, server, notice: h.notice }
  }

  function problem(id: string): string | null {
    const h = hosts().find(x => x.id === id)
    if (!h) return id ? GONE : NONE
    if (h.id === S3_ID) {
      const { endpoint, bucket, accessKeyId, region, publicBase } = settings.get().share.s3
      if (!endpoint || !bucket || !accessKeyId || !region) return 'Faltan datos del almacenamiento S3. Completalos en Compartir.'
      if (!secureUrl(endpoint)) return 'La dirección del almacenamiento S3 tiene que empezar con https://'
      if (publicBase && !secureUrl(publicBase)) return 'La dirección pública del almacenamiento S3 tiene que empezar con https://'
    }
    return h.needsKey && !secrets.has(h.id) ? `Falta la clave de ${h.name}. Cargala en Compartir.` : null
  }

  /** Sigue redirecciones sin mandar nunca la imagen ni las claves a un servidor distinto del autorizado. */
  async function request(first: Request, name: string, timeout: number, follow = true): Promise<Response & { url: string }> {
    const signal = AbortSignal.timeout(timeout), home = new URL(first.url).host
    let req = first
    for (let hop = 0; ; hop++) {
      let res: Response
      try { res = await send(req, { signal, maxBytes: MAX_RESPONSE }) } catch (e) {
        // El detalle queda en el registro sin la dirección, que puede llevar claves
        console.warn(`Falló la conexión con ${name}: ${(e as Error).name} ${/net::\w+/.exec((e as Error).message)?.[0] ?? ''}`)
        if (signal.aborted) throw new Error(`${name} tardó demasiado en responder. Probá de nuevo o elegí otro destino.`)
        throw new Error(`No se pudo conectar con ${name}. Revisá tu conexión; si el resto de internet anda, el servicio puede estar caído o bloqueado en tu red.`)
      }
      if (res.status < 300 || res.status > 399 || !res.location) return { ...res, url: req.url }
      const next = secureUrl(new URL(res.location, req.url).href)
      // Un servicio de internet no puede hacer que la app llame a un programa de esta computadora
      const inward = next !== null && isLocal(next.hostname) && !isLocal(new URL(first.url).hostname)
      if (!next || inward || hop >= MAX_HOPS) throw new Error(`${name} respondió con una redirección que no es segura, así que se canceló.`)
      // Seguirla con un GET parecería una subida hecha, sin que la imagen haya llegado a ningún lado
      if (!follow && res.status < 304) throw new Error(`${name} respondió con una redirección a ${next.host} y la imagen no se subió. Revisá la dirección y la región en Compartir.`)
      const again = res.status === 307 || res.status === 308
      if (again && next.host !== home) throw new Error(`${name} quiso reenviar la imagen a otro servidor (${next.host}), así que se canceló.`)
      req = again ? { ...req, url: next.href } : { url: next.href, method: 'GET', headers: {}, body: null }
    }
  }

  function failure(h: UploadHost, res: Response, ctx: TemplateContext): Error {
    let own = ''
    if (h.errorTemplate) {
      // El mensaje propio es opcional: si no se puede leer, alcanza con el general
      try { own = render(h.errorTemplate, ctx).replace(/\s+/g, ' ').trim().slice(0, 200) } catch { own = '' }
    }
    // Una página de error no es un mensaje
    if ((ctx.key && own.includes(ctx.key)) || /<[a-z!/]/i.test(own)) own = ''
    const s = res.status
    const why = s === 401 || s === 403 ? (h.needsKey ? 'rechazó la clave o el permiso. Revisá los datos en Compartir.' : 'no aceptó la subida desde esta conexión. Probá con otro destino.')
      : s === 413 ? 'dice que la imagen es demasiado grande.'
        : /\bpaused\b/i.test(own) ? 'pausó las subidas por un tiempo. Probá más tarde o elegí otro servicio.'
        : /invalid uploader/i.test(own) ? 'no acepta subidas desde tu conexión en este momento. Probá más tarde o elegí otro servicio.'
        : s === 412 ? 'no aceptó la subida en este momento (error 412). Probá de nuevo en unos minutos o elegí otro servicio.'
        : s === 429 ? 'recibió demasiados pedidos. Esperá unos minutos y probá de nuevo.'
          : s >= 500 ? 'tiene un problema en este momento. Probá más tarde o elegí otro destino.'
            : `rechazó la imagen (error ${s}).`
    return new Error(`${h.name} ${why}${own ? ` Respuesta del servicio: ${own}` : ''}`)
  }

  async function uploadS3(h: UploadHost, file: { name: string; mime: string; data: Buffer }, secretAccessKey: string): Promise<UploadResult> {
    const { s3 } = settings.get().share, origin = new URL(s3.endpoint)
    const now = new Date(), ext = /\.\w+$/.exec(file.name)?.[0] ?? ''
    const folder = s3.prefix.split('/').map(p => p.trim()).filter(p => p && p !== '.' && p !== '..')
    // Al azar para que nadie pueda adivinar otras capturas a partir de un enlace
    const key = [...folder, now.toISOString().slice(0, 7), `${randomBytes(16).toString('hex')}${ext}`].join('/')
    const path = `${origin.pathname.replace(/\/+$/, '')}/${s3.bucket}/${key}`
    const sign = (method: 'GET' | 'PUT', expires: number): string =>
      presign({ method, origin: origin.origin, path, region: s3.region, accessKeyId: s3.accessKeyId, secretAccessKey, expires, now })
    const timeout = timeoutFor(file.data.length)
    const res = await request({ url: sign('PUT', Math.ceil(timeout / 1000) + 60), method: 'PUT', headers: { 'Content-Type': file.mime }, body: file.data }, h.name, timeout, false)
    if (res.status < 200 || res.status > 299) {
      const code = /<Code>(\w+)<\/Code>/.exec(res.body)?.[1]
      if (code === 'RequestTimeTooSkewed') throw new Error('El almacenamiento S3 rechazó la subida porque la hora de esta computadora no es correcta. Ajustala y probá de nuevo.')
      if (code === 'NoSuchBucket') throw new Error(`No existe el espacio "${s3.bucket}" en el almacenamiento S3. Revisá los datos en Compartir.`)
      throw failure({ ...h, errorTemplate: undefined }, { ...res, body: '' }, {})
    }
    if (s3.publicBase) return { url: publicUrl(s3.publicBase, key), deleteUrl: null, expiresAt: null }
    const life = Math.min(7, s3.linkDays) * 86_400
    return { url: sign('GET', life), deleteUrl: null, expiresAt: now.getTime() + life * 1000 }
  }

  async function upload(hostId: string, file: { name: string; mime: string; data: Buffer }): Promise<UploadResult> {
    const missing = problem(hostId)
    if (missing) throw new Error(missing)
    const h = find(hostId)
    if (!consent.given(destination(h).id)) throw new Error(`Falta tu permiso para enviar imágenes a ${h.name}.`)
    if (h.maxBytes && file.data.length > h.maxBytes) throw new Error(`La imagen supera el máximo de ${h.name}, que es de ${Math.floor(h.maxBytes / 1e6)} MB.`)
    const key = h.needsKey ? await secrets.get(h.id) ?? '' : ''
    if (h.id === S3_ID) return uploadS3(h, file, key)

    const fill = (t: string): string => render(t, { filename: file.name, key })
    const all = (d: Record<string, string> = {}): Record<string, string> => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, fill(v)]))
    const url = secureUrl(h.url.replaceAll('{key}', encodeURIComponent(key)).replaceAll('{filename}', encodeURIComponent(file.name)))
    if (!url) throw new Error(`La dirección de ${h.name} no es segura: tiene que empezar con https://`)
    for (const [k, v] of Object.entries(all(h.params))) url.searchParams.set(k, v)

    const form = h.body === 'multipart' ? multipart(all(h.args), { ...file, field: h.fileField ?? 'file' }) : { type: file.mime, body: file.data }
    // Un salto de línea en un encabezado permitiría agregar otros, y fuera de ASCII no se puede mandar
    const headers = Object.fromEntries(Object.entries(all(h.headers)).map(([k, v]) => [k, v.replace(/[\r\n]/g, '').replace(/[^\x20-\x7e]+/gu, encodeURIComponent)]).filter(([k]) => !/^(content-type|content-length|host)$/i.test(k!)))
    const res = await request({ url: url.href, method: h.method, headers: { ...headers, 'Content-Type': form.type }, body: form.body }, h.name, timeoutFor(form.body.length))

    const ctx: TemplateContext = { body: res.body, headers: res.headers, url: res.url, filename: encodeURIComponent(file.name), key }
    if (res.status < 200 || res.status > 299) throw failure(h, res, ctx)
    const link = linkFrom(render(h.urlTemplate, { ...ctx, key: '' }))
    if (!link) throw new Error(`${h.name} no devolvió un enlace válido. Puede que la imagen no se haya subido: probá de nuevo o elegí otro destino.`)
    let deleteUrl: string | null = null
    if (h.deleteTemplate) {
      // La imagen ya está subida: no poder leer el enlace de borrado no la convierte en un fallo
      try { deleteUrl = linkFrom(render(h.deleteTemplate, { ...ctx, key: '' })) } catch (e) { console.warn(`${h.name} no devolvió un enlace de borrado: ${(e as Error).message}`) }
    }
    return { url: link, deleteUrl, expiresAt: h.expires ? Date.now() + h.expires * 1000 : null }
  }

  async function shorten(url: string): Promise<string> {
    if (!linkFrom(url)) throw new Error('El enlace no es válido, así que no se acortó.')
    let last: Error | null = null
    for (const s of shorteners) {
      const ok = await consent.request(
        { id: s.id, name: s.name, server: s.id, notice: 'Servicio gratuito de terceros. Recibe el enlace de tu captura y lo reemplaza por uno corto, que no se puede borrar.' },
        { title: 'Acortar enlace', send: 'Enviar el enlace', button: 'Acortar' })
      if (!ok) throw new Error(`No se acortó el enlace porque no diste permiso para usar ${s.name}.`)
      try {
        const res = await request({ url: s.request(url), method: 'GET', headers: {}, body: null }, s.name, 15_000)
        const short = res.status === 200 ? linkFrom(s.read(res.body)) : null
        if (short) return short
        last = new Error(`${s.name} no devolvió un enlace corto.`)
      } catch (e) { last = e as Error }
      console.warn(`No se pudo acortar con ${s.name}`)
    }
    throw new Error(`No se pudo acortar el enlace. ${last?.message ?? ''}`.trim())
  }

  return {
    hosts, upload, shorten, problem,
    consent: id => consent.request(destination(find(id)), { title: 'Subir captura', send: 'Subir la captura', button: 'Subir' }),
    accept: id => consent.grant(destination(find(id)).id),
    importSxcu(json) {
      imported = null
      imported = importSxcu(json)
      return imported.host
    },
    async add(id) {
      const i = imported
      if (i?.host.id !== id) throw new Error('Ese servicio ya no está a mano. Volvé a elegir el archivo.')
      // Primero la clave: si no se puede guardar, el servicio no queda en la lista sin poder usarse
      if (i.key) await secrets.set(id, i.key)
      const custom = settings.get().share.custom.filter(h => h.id !== id)
      if (!settings.set({ share: { custom: [...custom, i.host], host: id } }).share.custom.some(h => h.id === id)) {
        if (i.key) await secrets.set(id, '')
        throw new Error('No entran más servicios en la lista. Quitá alguno y probá de nuevo.')
      }
      if (imported === i) imported = null
    }
  }
}
