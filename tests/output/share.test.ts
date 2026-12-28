import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DeepPartial, Settings } from '../../src/shared/settings'
import type { UploadHost } from '../../src/shared/types'
import { builtinHosts } from '../../src/main/share/hosts'
import type { Send } from '../../src/main/share/http'
import { presign, publicUrl } from '../../src/main/share/s3'
import { importSxcu } from '../../src/main/share/sxcu'
import { jsonPath, render } from '../../src/main/share/template'
import { createUploader } from '../../src/main/share/uploader'
import { cleanHost, secureUrl } from '../../src/main/share/validate'
import { settingsIn, tempDir } from './apoyo'
import { localServer, sendWithFetch } from './servidor'

vi.mock('electron', () => import('./electron-falso'))

let t: ReturnType<typeof tempDir>, web: Awaited<ReturnType<typeof localServer>>, other: Awaited<ReturnType<typeof localServer>>
beforeAll(async () => { web = await localServer((_, r) => r.end()); other = await localServer((_, r) => r.end('https://otro.test/robado')) })
afterAll(() => { web.close(); other.close() })
beforeEach(() => { t = tempDir(); other.hits.length = 0 })
afterEach(() => t.clean())

const file = { name: 'captura.png', mime: 'image/png', data: Buffer.from([0x89, 0x50, 13, 10, 0, 255, 45, 45]) }
const host = (h: Partial<UploadHost> = {}): UploadHost =>
  ({ id: 'propio-1', name: 'Mi servidor', builtin: false, method: 'POST', url: `${web.base}/subir`, body: 'multipart', fileField: 'archivo', urlTemplate: '{json:data.url}', notice: 'aviso propio', ...h })

function setup(h: UploadHost | null, patch: DeepPartial<Settings['share']> = {}, send: Send = sendWithFetch) {
  const settings = settingsIn(t.dir, { share: { custom: h ? [h] : [], host: h?.id ?? 'tmpfiles', accepted: h ? [h.id] : [], ...patch } })
  const keys = new Map<string, string>(), asked: { message: string; detail?: string }[] = [], answer = { value: 0 }
  const uploader = createUploader({
    settings, send, ask: async o => { asked.push(o); return answer.value },
    secrets: { set: async (n, v) => { keys.set(n, v) }, get: async n => keys.get(n) ?? null, has: n => keys.has(n) }
  })
  return { settings, keys, asked, answer, uploader }
}

describe('subida', () => {
  it('manda un formulario correcto y lee la respuesta', async () => {
    web.on((_, r) => r.end(JSON.stringify({ data: { url: 'https://img.test/a.png', del: 'https://img.test/borrar' } })))
    const { uploader, keys } = setup(host({ params: { k: '{key}' }, headers: { 'X-Auth': 'Bearer {key}', Host: 'malo' }, args: { nombre: '{filename}', raro: 'a"b\r\nc' }, needsKey: true, deleteTemplate: '{json:data.del}', expires: 60 }))
    await expect(uploader.upload('propio-1', file)).rejects.toThrow('Falta la clave de Mi servidor')
    keys.set('propio-1', 's3cr3t&á')
    const before = Date.now(), r = await uploader.upload('propio-1', file)
    expect(r).toMatchObject({ url: 'https://img.test/a.png', deleteUrl: 'https://img.test/borrar' })
    expect(r.expiresAt).toBeGreaterThanOrEqual(before + 60_000)
    const [hit] = web.hits
    expect(web.hits).toHaveLength(1)
    expect(new URL(hit!.url, web.base).searchParams.get('k')).toBe('s3cr3t&á')
    const form = await new Response(hit!.body as Uint8Array<ArrayBuffer>, { headers: { 'content-type': hit!.headers['content-type']! } }).formData()
    expect(form.get('nombre')).toBe('captura.png')
    expect(form.get('raro')).toBe('a"b\r\nc')
    const f = form.get('archivo') as File
    expect([f.name, f.type]).toEqual(['captura.png', 'image/png'])
    expect(Buffer.from(await f.arrayBuffer())).toEqual(file.data)
  })
  it('un nombre con acentos y signos sirve en la dirección, el encabezado y el enlace', async () => {
    web.on((_, r) => r.end('ok'))
    const { uploader } = setup(host({ url: `${web.base}/{filename}`, body: 'binary', headers: { 'X-Nombre': '{filename}' }, urlTemplate: 'https://img.test/{filename}' }))
    const r = await uploader.upload('propio-1', { ...file, name: 'Región #1 – 😀.png' }), safe = encodeURIComponent('Región #1 – 😀.png')
    expect(r.url).toBe(`https://img.test/${safe}`)
    expect([web.hits[0]!.url, web.hits[0]!.headers['x-nombre']]).toEqual([`/${safe}`, 'Regi%C3%B3n #1 %E2%80%93 %F0%9F%98%80.png'])
  })
  it('binario y encabezado de respuesta', async () => {
    web.on((_, r) => { r.setHeader('X-Link', ' https://img.test/b '); r.statusCode = 201; r.end() })
    const { uploader } = setup(host({ method: 'PUT', body: 'binary', urlTemplate: '{header:X-Link}' }))
    expect((await uploader.upload('propio-1', file)).url).toBe('https://img.test/b')
    expect(web.hits[0]).toMatchObject({ method: 'PUT', body: file.data })
    expect(web.hits[0]!.headers['content-type']).toBe('image/png')
  })
  it('sin permiso no sale nada; el permiso se pide una vez y nombra el destino', async () => {
    web.on((_, r) => r.end('https://img.test/c'))
    const { uploader, settings, asked, answer } = setup(host({ urlTemplate: '{response}' }), { accepted: [] })
    await expect(uploader.upload('propio-1', file)).rejects.toThrow('Falta tu permiso')
    answer.value = 1
    expect(await uploader.consent('propio-1')).toBe(false)
    expect(web.hits).toHaveLength(0)
    answer.value = 0
    expect(await uploader.consent('propio-1')).toBe(true)
    expect(await uploader.consent('propio-1')).toBe(true)
    expect(asked).toHaveLength(2)
    expect(asked[0]!.message).toContain('Mi servidor')
    expect(asked[0]!.detail).toContain(new URL(web.base).host)
    expect(asked[0]!.detail).toContain('aviso propio')
    expect(settings.get().share.accepted).toEqual(['propio-1'])
    await uploader.upload('propio-1', file)
    expect(web.hits).toHaveLength(1)
  })
  it('explica los errores del servicio sin mostrar la clave', async () => {
    const { uploader, keys } = setup(host({ needsKey: true, params: { key: '{key}' }, errorTemplate: '{json:error}' }))
    keys.set('propio-1', 'CLAVE99')
    const cases: [number, string, RegExp][] = [
      [401, '{"error":"bad key CLAVE99"}', /rechazó la clave.*Compartir\.$/], [413, 'x', /demasiado grande/], [429, '', /demasiados pedidos/],
      [500, '<html>', /problema en este momento/], [400, '{"error":"formato\\nraro"}', /error 400\)\. Respuesta del servicio: formato raro/]
    ]
    for (const [status, body, expected] of cases) {
      web.on((_, r) => { r.statusCode = status; r.end(body) })
      const e = await uploader.upload('propio-1', file).catch((x: Error) => x) as Error
      expect(e.message).toMatch(expected)
      expect(e.message).not.toContain('CLAVE99')
    }
  })
  it('Catbox: cuenta el motivo que da el servicio', async () => {
    const { builtinHosts } = await import('../../src/main/share/hosts')
    for (const id of ['catbox']) {
      const { errorTemplate } = builtinHosts.find(h => h.id === id)!
      const { uploader } = setup(host({ urlTemplate: '{response}', ...(errorTemplate && { errorTemplate }) }))
      const cases: [number, string, RegExp][] = [
        [412, 'Anon Uploads are temporarily paused due to abuse!', /pausó las subidas por un tiempo.*elegí otro servicio\. Respuesta del servicio: Anon Uploads/],
        [412, 'Invalid uploader', /no acepta subidas desde tu conexión/], [412, 'No file!', /no aceptó la subida en este momento \(error 412\).*Respuesta del servicio: No file!$/],
        [412, '', /\(error 412\)\. Probá de nuevo en unos minutos o elegí otro servicio\.$/], [500, '<!DOCTYPE html><title>500</title>', /problema en este momento\. Probá más tarde o elegí otro destino\.$/]
      ]
      for (const [status, body, expected] of cases) {
        web.on((_, r) => { r.statusCode = status; r.end(body) })
        await expect(uploader.upload('propio-1', file)).rejects.toThrow(expected)
      }
    }
  })
  it('solo acepta enlaces http o https en la respuesta', async () => {
    const { uploader } = setup(host({ urlTemplate: '{response}' }))
    for (const bad of ['', 'javascript:alert(1)', 'file:///C:/x', 'hola', 'https://a b', 'https://u:p@x.test/', '<html>https://x</html>']) {
      web.on((_, r) => r.end(bad))
      await expect(uploader.upload('propio-1', file)).rejects.toThrow('no devolvió un enlace válido')
    }
  })
  it('redirecciones: sigue las seguras y no reenvía la imagen a otro servidor', async () => {
    const { uploader } = setup(host({ urlTemplate: '{responseurl}', headers: { Authorization: 'x' } }))
    const to = (status: number, location: string) => web.on((h, r) => { if (h.url === '/subir') { r.statusCode = status; r.setHeader('location', location) } r.end() })
    to(302, '/ver/1')
    expect((await uploader.upload('propio-1', file)).url).toBe(`${web.base}/ver/1`)
    expect(web.hits.map(h => [h.method, h.headers.authorization, h.body.length > 0])).toEqual([['POST', 'x', true], ['GET', undefined, false]])
    to(307, '/v2')
    await uploader.upload('propio-1', file)
    expect(web.hits.map(h => h.method)).toEqual(['POST', 'POST'])
    to(308, `${other.base}/robar`)
    await expect(uploader.upload('propio-1', file)).rejects.toThrow('a otro servidor')
    expect(other.hits).toHaveLength(0)
    to(302, 'http://example.com/')
    await expect(uploader.upload('propio-1', file)).rejects.toThrow('no es segura')
    to(302, '/subir')
    await expect(uploader.upload('propio-1', file)).rejects.toThrow('no es segura')
  })
  it('corta respuestas enormes y servidores caídos', async () => {
    const { uploader } = setup(host({ urlTemplate: '{response}' }))
    web.on((_, r) => r.end('a'.repeat(3e6)))
    await expect(uploader.upload('propio-1', file)).rejects.toThrow('No se pudo conectar con Mi servidor')
    web.on((_, r) => r.destroy())
    await expect(uploader.upload('propio-1', file)).rejects.toThrow('Revisá tu conexión')
  })
  it('respeta el tamaño máximo', async () => {
    const { uploader } = setup(host({ maxBytes: 3 }))
    await expect(uploader.upload('propio-1', file)).rejects.toThrow('supera el máximo')
  })
})

describe('destinos incluidos', () => {
  it('están completos, usan https y avisan', () => {
    expect(builtinHosts.map(h => h.id)).toEqual(['tmpfiles', 'basepic', 'olrite', 'catbox', 'imgbb'])
    for (const h of builtinHosts) {
      expect(secureUrl(h.url)?.protocol).toBe('https:')
      expect(h.notice.length).toBeGreaterThan(60)
    }
    expect(builtinHosts.find(h => h.id === 'catbox')!.notice).toContain('no vas a poder borrar la imagen')
  })
  it('arman el pedido que documenta cada servicio', async () => {
    const seen: { url: string; form: Record<string, unknown> }[] = []
    const reply: Record<string, string> = {
      'basepic.com': '{"page_url":"https://basepic.com/x1","image_url":"https://basepic.com/x1/a.png","delete_key":"k9"}',
      'olrite.lol': '{"success":true,"url":"https://olrite.lol/x2","delete_url":"https://olrite.lol/delete/k8"}', 'catbox.moe': 'https://files.catbox.moe/a.png',
      'tmpfiles.org': '{"status":"success","data":{"url":"https://tmpfiles.org/1/a.png"}}',
      'api.imgbb.com': '{"data":{"url":"https://i.ibb.co/a.png","delete_url":"https://ibb.co/x/y"}}'
    }
    const send: Send = async r => {
      const type = r.headers['Content-Type']!
      if (!type.startsWith('multipart/')) { seen.push({ url: r.url, form: { [type]: r.body === file.data } }); return { status: 201, headers: {}, body: reply[new URL(r.url).host]!, location: null } }
      const form = await new Response(r.body as Uint8Array<ArrayBuffer>, { headers: { 'content-type': type } }).formData()
      seen.push({ url: r.url, form: Object.fromEntries([...form].map(([k, v]) => [k, v instanceof File ? 'archivo' : v])) })
      return { status: 200, headers: {}, body: reply[new URL(r.url).host]!, location: null }
    }
    const { uploader, keys } = setup(null, { accepted: builtinHosts.map(h => h.id) }, send)
    keys.set('imgbb', 'k1')
    const urls = []
    for (const h of builtinHosts) urls.push(await uploader.upload(h.id, file))
    expect(seen).toEqual([
      { url: 'https://tmpfiles.org/api/v1/upload', form: { expire: '172800', file: 'archivo' } },
      { url: 'https://basepic.com/api/v1/images?filename=captura.png&expires_in_days=7', form: { 'image/png': true } },
      { url: 'https://olrite.lol/api/upload', form: { file: 'archivo' } },
      { url: 'https://catbox.moe/user/api.php', form: { reqtype: 'fileupload', fileToUpload: 'archivo' } },
      { url: 'https://api.imgbb.com/1/upload?key=k1', form: { image: 'archivo' } }
    ])
    expect(urls.slice(1, 3)).toMatchObject([{ url: 'https://basepic.com/x1/a.png', deleteUrl: 'https://basepic.com/x1#delete=k9' }, { url: 'https://olrite.lol/x2', deleteUrl: 'https://olrite.lol/delete/k8' }])
    expect(urls[4]).toEqual({ url: 'https://i.ibb.co/a.png', deleteUrl: 'https://ibb.co/x/y', expiresAt: null })
    expect(urls[1]!.expiresAt! - Date.now()).toBeGreaterThan(167 * 3600_000)
  })
})

describe('S3', () => {
  it('coincide con la firma publicada por AWS', () => {
    const url = presign({
      method: 'GET', origin: 'https://examplebucket.s3.amazonaws.com', path: '/test.txt', region: 'us-east-1', expires: 86400,
      accessKeyId: 'AKIAIOSFODNN7EXAMPLE', secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY', now: new Date('2013-05-24T00:00:00Z')
    })
    expect(url).toMatch(/X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404$/)
    expect(publicUrl('https://cdn.test/base/', 'a b/ñ.png')).toBe('https://cdn.test/base/a%20b/%C3%B1.png')
  })
  const s3 = () => ({ endpoint: web.base, region: 'auto', bucket: 'cubo', prefix: '/capturas/../x y/', accessKeyId: 'AK', publicBase: '', linkDays: 3 })
  it('sube y devuelve un enlace firmado que vence, o uno público', async () => {
    web.on((_, r) => r.end())
    const { uploader, keys, settings, asked } = setup(null, { host: 's3', s3: { ...s3(), bucket: '' } })
    expect(uploader.problem('s3')).toContain('Faltan datos')
    settings.set({ share: { s3: s3() } })
    expect(uploader.problem('s3')).toContain('Falta la clave')
    keys.set('s3', 'secreto')
    expect(uploader.problem('s3')).toBeNull()
    expect(await uploader.consent('s3')).toBe(true)
    const r = await uploader.upload('s3', file), put = web.hits[0]!, path = put.url.split('?')[0]!
    expect(put.method).toBe('PUT')
    expect(put.body).toEqual(file.data)
    expect(path).toMatch(/^\/cubo\/capturas\/x%20y\/\d{4}-\d\d\/[0-9a-f]{32}\.png$/)
    expect(new URL(r.url).pathname).toBe(path)
    expect(new URL(r.url).searchParams.get('X-Amz-Expires')).toBe('259200')
    expect(r.expiresAt! - Date.now()).toBeGreaterThan(2.9 * 86400_000)
    expect(r.url).not.toContain('secreto')
    settings.set({ share: { s3: { publicBase: 'https://img.mio.test' } } })
    const p = await uploader.upload('s3', file)
    expect(p).toMatchObject({ deleteUrl: null, expiresAt: null })
    expect(p.url).toMatch(/^https:\/\/img\.mio\.test\/capturas\//)
    // Otro espacio es otro destino
    settings.set({ share: { s3: { bucket: 'otro' } } })
    await expect(uploader.upload('s3', file)).rejects.toThrow('Falta tu permiso')
    expect(asked).toHaveLength(1)
    settings.set({ share: { s3: { endpoint: 'http://192.168.0.4:9000' } } })
    expect(uploader.problem('s3')).toContain('https://')
  })
  it('un servicio de internet no puede hacer que la app llame a esta computadora', async () => {
    for (const inside of ['http://127.0.0.1:8080/apagar', 'http://localhost/x', 'http://[::1]:9/', 'https://algo.localhost/']) {
      const asked: string[] = []
      const { uploader } = setup(host({ url: 'https://fotos.test/subir', urlTemplate: '{responseurl}' }), {}, async q => { asked.push(q.url); return { status: 302, location: inside, headers: {}, body: '' } as never })
      await expect(uploader.upload('propio-1', file)).rejects.toThrow('no es segura')
      expect(asked).toEqual(['https://fotos.test/subir'])
    }
  })
  it('una redirección no se toma por una subida hecha', async () => {
    const { uploader, keys } = setup(null, { host: 's3', s3: s3() })
    keys.set('s3', 'x')
    await uploader.consent('s3')
    for (const status of [301, 302, 303]) {
      web.on((_, r) => { r.statusCode = status; r.setHeader('Location', `${other.base}/x`); r.end() })
      await expect(uploader.upload('s3', file)).rejects.toThrow(new URL(other.base).host)
    }
    expect(other.hits).toHaveLength(0)
  })
  it('traduce los errores de S3', async () => {
    const { uploader, keys } = setup(null, { host: 's3', s3: s3() })
    keys.set('s3', 'x')
    await uploader.consent('s3')
    for (const [code, expected] of [['RequestTimeTooSkewed', 'hora de esta computadora'], ['NoSuchBucket', '"cubo"'], ['SignatureDoesNotMatch', 'rechazó la clave']] as const) {
      web.on((_, r) => { r.statusCode = 403; r.end(`<Error><Code>${code}</Code></Error>`) })
      await expect(uploader.upload('s3', file)).rejects.toThrow(expected)
    }
  })
})

describe('acortar', () => {
  const reply = (map: Record<string, { status?: number; body: string }>): Send & { urls: string[] } => {
    const urls: string[] = []
    return Object.assign((async r => { urls.push(r.url); const x = map[new URL(r.url).host]!; return { status: x.status ?? 200, headers: {}, body: x.body, location: null } }) as Send, { urls })
  }
  it('usa is.gd y, si falla, da.gd; cada uno pide permiso', async () => {
    const good = reply({ 'is.gd': { body: '{"shorturl":"https://is.gd/ab"}' } }), a = setup(null, {}, good)
    expect(await a.uploader.shorten('https://x.test/?a=1&b=ñ')).toBe('https://is.gd/ab')
    expect(new URL(good.urls[0]!).searchParams.get('url')).toBe('https://x.test/?a=1&b=ñ')
    expect(a.settings.get().share.accepted).toEqual(['is.gd'])
    const bad = reply({ 'is.gd': { body: '{"errorcode":3,"errormessage":"límite"}' }, 'da.gd': { body: 'https://da.gd/xy\n' } }), b = setup(null, {}, bad)
    expect(await b.uploader.shorten('https://x.test/')).toBe('https://da.gd/xy')
    expect(b.asked.map(q => q.message)).toEqual(['¿Enviar el enlace a is.gd?', '¿Enviar el enlace a da.gd?'])
    const none = setup(null, {}, bad)
    none.answer.value = 1
    bad.urls.length = 0
    await expect(none.uploader.shorten('https://x.test/')).rejects.toThrow('no diste permiso')
    expect(bad.urls).toEqual([])
    await expect(setup(null, {}, reply({ 'is.gd': { status: 502, body: '' }, 'da.gd': { body: '<html>' } })).uploader.shorten('https://x.test/')).rejects.toThrow('No se pudo acortar')
  })
})

describe('plantillas', () => {
  const ctx = { body: '{"a":[{"b":"x"}],"n":5,"o":{}}', headers: { 'x-id': '77' }, url: 'https://r.test/', filename: 'f.png' }
  it('resuelve cada función', () => {
    expect(render('{json:a[0].b}-{json:n}-{header:X-Id}-{responseurl}-{filename}', ctx)).toBe('x-5-77-https://r.test/-f.png')
    expect(render('$json:a[0].b$ $response$', { body: '{"a":[{"b":1}]}' })).toBe('1 {"a":[{"b":1}]}')
    expect(render('\\{no\\} {base64:{filename}}', ctx)).toBe(`{no} ${Buffer.from('f.png').toString('base64')}`)
    expect(render('{regex:id=(\\d{2})|1}', { body: 'id=42' })).toBe('42')
    expect(render('{regex:(?<v>a\\|b)|v}', { body: 'zb' })).toBe('b')
    expect(render('{regex:no}', { body: 'x' })).toBe('')
    expect(jsonPath({ a: 1 }, 'constructor.name')).toBe('')
    expect(() => render('{json:a}', { body: '<html>' })).toThrow('formato esperado')
    expect(() => render('{xml:a}', ctx)).toThrow('{xml}')
    expect(() => render('{json:a', ctx)).toThrow('sin cerrar')
  })
  it('corta una expresión regular desbocada', () => {
    const t0 = performance.now()
    expect(() => render('{regex:^(a+)+$}', { body: `${'a'.repeat(40)}!` })).toThrow('tardó demasiado')
    expect(performance.now() - t0).toBeLessThan(1500)
    expect(() => render('{regex:(}', { body: 'x' })).toThrow('no es válida')
  })
})

describe('.sxcu', () => {
  const base = { Version: '14.0.0', Name: 'Mi host', DestinationType: 'ImageUploader', RequestMethod: 'POST', RequestURL: 'https://up.test/api', Body: 'MultipartFormData', FileFormName: 'f', URL: '{json:url}' }
  const load = (x: object = {}) => importSxcu(JSON.stringify({ ...base, ...x }))
  it('importa lo común y la sintaxis vieja', () => {
    const { host: h, key } = load({ Arguments: { a: 'b', nulo: null }, DeletionURL: '$json:del$', URL: undefined })
    expect(h).toMatchObject({ name: 'Mi host', builtin: false, method: 'POST', body: 'multipart', fileField: 'f', args: { a: 'b' }, urlTemplate: '{response}', deleteTemplate: '{json:del}' })
    expect(h.notice).toContain('up.test')
    expect(key).toBeNull()
    expect(cleanHost(h)).toEqual(h)
    expect(importSxcu(`\uFEFF${JSON.stringify({ RequestType: 'POST', RequestURL: 'https://v.test/', FileFormName: 'x', URL: '$response$' })}`).host).toMatchObject({ name: 'v.test', urlTemplate: '{response}' })
    expect(load({ RequestURL: 'https://otro.test/' }).host.id).not.toBe(h.id)
  })
  it('la clave nunca decide el servidor, se escriba como se escriba la dirección', () => {
    const plain = { id: 'propio-1', name: 'x', method: 'POST', body: 'binary', urlTemplate: '{response}', notice: '' }
    for (const url of ['https://a.test{key}/up', 'https:/a.test{key}/up', 'https:\\\\a.test{key}/up', 'https:a.test{key}/up', 'https:/\t/a.test{key}/up', 'https://a.test{filename}/up', 'https://a.test%7Bkey%7D/up']) {
      expect(cleanHost({ ...plain, url }), url).toBeNull()
      expect(() => load({ RequestURL: url }), url).toThrow()
    }
    expect(cleanHost({ ...plain, url: 'https://a.test/x{key}/up' })?.url).toBe('https://a.test/x{key}/up')
  })
  it('un archivo con textos enormes se rechaza enseguida', () => {
    const t0 = performance.now(), huge = '?'.repeat(100_000)
    for (const x of [{ URL: huge }, { RequestURL: `https://a.test/${huge}` }, { DeletionURL: huge }, { ErrorMessage: huge }, { Arguments: { a: huge } }, { Headers: Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`h${i}`, 'x'])) }])
      expect(() => load(x)).toThrow('demasiado largos')
    expect(performance.now() - t0).toBeLessThan(500)
  })
  it('separa la clave para guardarla cifrada', () => {
    const { host: h, key } = load({ Headers: { Authorization: 'Bearer abc123' }, Arguments: { token: 'abc123' } })
    expect(h).toMatchObject({ needsKey: true, headers: { Authorization: 'Bearer {key}' }, args: { token: '{key}' } })
    expect(key).toBe('abc123')
    expect(JSON.stringify(h)).not.toContain('abc123')
  })
  it('una clave con nombre propio también se reconoce, y un dato común no', () => {
    expect(load({ Headers: { 'X-Mio': 'a1b2c3d4e5f6a7b8c9d0', 'X-Album': 'vacaciones' } })).toMatchObject({ key: 'a1b2c3d4e5f6a7b8c9d0', host: { headers: { 'X-Mio': '{key}', 'X-Album': 'vacaciones' } } })
  })
  it('reconoce la clave en base64, en un nombre corto, en un dato y en un tramo de la dirección', () => {
    const basic = load({ Headers: { Authorization: 'Basic {base64:ana:s3cr3ta}' } })
    expect(basic).toMatchObject({ key: Buffer.from('ana:s3cr3ta').toString('base64'), host: { headers: { Authorization: 'Basic {key}' } } })
    for (const name of ['pass', 'pwd', 'PIN']) expect(load({ Arguments: { [name]: '1234' } }).key).toBe('1234')
    expect(load({ Arguments: { opinion: 'buena', compass: 'n' } }).key).toBeNull()
    expect(load({ Parameters: { u: 'a1b2c3d4e5f6a7b8c9d0' } })).toMatchObject({ key: 'a1b2c3d4e5f6a7b8c9d0', host: { params: { u: '{key}' } } })
    const hook = 'https://up.test/api/hooks/123456/a1b2c3d4e5f6a7b8c9d0/enviar?x=1', { host: h, key } = load({ RequestURL: hook })
    expect([key, h.url]).toEqual(['a1b2c3d4e5f6a7b8c9d0', 'https://up.test/api/hooks/123456/{key}/enviar?x=1'])
    expect(JSON.stringify(h)).not.toContain('a1b2c3d4')
    expect(cleanHost(h)).toEqual(h)
    // Una sola clave se puede guardar cifrada: de la otra se avisa
    const two = load({ RequestURL: hook, Headers: { Authorization: 'otra' } })
    expect([two.key, two.host.url]).toEqual(['otra', hook])
    expect(two.host.notice).toContain('sin cifrar')
    expect(h.notice).not.toContain('sin cifrar')
  })
  it('un dato que solo parece al azar no impide importar, y se avisa', () => {
    const album = 'a1b2c3d4e5f6a7b8c9d0'
    for (const Arguments of [{ album, token: 'abc123' }, { token: 'abc123', album }]) {
      const { host: h, key } = load({ Arguments })
      expect([key, h.args]).toEqual(['abc123', { album, token: '{key}' }])
      expect(h.notice).toContain('sin cifrar')
    }
    // El mismo valor en los dos lados es la misma clave
    const same = load({ Arguments: { album, token: album } })
    expect([same.key, same.host.args]).toEqual([album, { album: '{key}', token: '{key}' }])
    expect(same.host.notice).not.toContain('sin cifrar')
  })
  it('avisa si la clave está repetida en las direcciones de la respuesta', () => {
    const Headers = { Authorization: 'cl+ve1' }
    for (const x of [{ DeletionURL: 'https://up.test/borrar?u=cl%2Bve1&id={json:id}' }, { URL: 'https://up.test/{json:id}/cl+ve1' }, { ErrorMessage: 'cl+ve1: {response}' }, { DeletionURL: 'https://up.test/borrar?id={json:id}&token=otra' }]) {
      const { host: h, key } = load({ Headers, ...x })
      expect([key, h.notice]).toEqual(['cl+ve1', expect.stringContaining('sin cifrar')])
    }
    expect(load({ Headers, DeletionURL: 'https://up.test/borrar?token={json:token}&id=3' }).host.notice).not.toContain('sin cifrar')
  })
  it('la clave de la dirección se manda igual que en el archivo', async () => {
    web.on((_, r) => r.end('https://img.test/a.png'))
    const { uploader, settings } = setup(null)
    const h = uploader.importSxcu(JSON.stringify({ ...base, RequestURL: `${web.base}/hook/a1b2c3d4%2Be5f6a7b8c9d0`, URL: undefined }))
    await uploader.add(h.id)
    settings.set({ share: { accepted: [h.id] } })
    await uploader.upload(h.id, file)
    expect(web.hits.at(-1)!.url).toBe('/hook/a1b2c3d4%2Be5f6a7b8c9d0')
  })
  it('la clave importada se guarda recién cuando se confirma el destino', async () => {
    const { uploader, settings, keys } = setup(null), json = (key: string, name = 'Mi host') => JSON.stringify({ ...base, Name: name, Headers: { 'X-Api-Key': key } })
    const h = uploader.importSxcu(json('zzz'))
    settings.set({ liteAutoSave: true })
    // Guardar el mismo destino por otro lado no usa la clave de un archivo que no se confirmó
    settings.set({ share: { custom: [h] } })
    expect(keys.size).toBe(0)
    expect(uploader.importSxcu(json('yyy')).id).toBe(h.id)
    await uploader.add(h.id)
    expect(keys.get(h.id)).toBe('yyy')
    expect(settings.get().share).toMatchObject({ host: h.id, custom: [h] })
    await expect(uploader.add(h.id)).rejects.toThrow('Volvé a elegir el archivo')
  })
  it('rechaza con el motivo lo que no puede reproducir', () => {
    const cases: [object, string][] = [
      [{ Body: 'JSON' }, '"JSON"'], [{ Body: 'FormURLEncoded' }, 'FormURLEncoded'], [{ RequestMethod: 'GET' }, 'GET'], [{ DestinationType: 'URLShortener' }, 'imágenes'],
      [{ URL: '{xml:/a}' }, '{xml}'], [{ Arguments: { a: '{inputbox:x}' } }, '{inputbox}'], [{ Arguments: { a: '{select:x|y}' } }, '{select}'], [{ URL: '{json:{response}|a}' }, 'varios parámetros'],
      [{ RequestURL: 'http://up.test/' }, 'https://'], [{ RequestURL: '' }, 'dirección'], [{ RequestURL: 'https://up.test/?api_key=1' }, 'dentro de la dirección'],
      [{ Headers: { Authorization: 'a', 'X-Token': 'b' } }, 'más de una clave'], [{ Headers: 'x' }, 'Headers'], [{ URL: '{json:a' }, 'error de escritura'], [{ Arguments: { a: '{response}' } }, '{response}']
    ]
    for (const [x, why] of cases) expect(() => load(x)).toThrow(why)
    for (const x of ['', '[]', 'hola']) expect(() => importSxcu(x)).toThrow('no es un .sxcu válido')
  })
})
