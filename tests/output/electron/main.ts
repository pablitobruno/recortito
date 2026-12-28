// Lo que Node no puede probar: hilo real, JPG de Chromium, cifrado del sistema, red de Chromium, portapapeles y actualizador.
// Lo compila y ejecuta correr.mjs. No abre ventanas ni sale de 127.0.0.1.
import { createHash } from 'node:crypto'
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app, clipboard, nativeImage } from 'electron'
import type { AppUpdater } from 'electron-updater'
import { createUpdater } from '../../../src/main/app-update/updater'
import { createExporter } from '../../../src/main/output/exporter'
import { images } from '../../../src/main/output/images'
import { sendWithElectron } from '../../../src/main/share/http'
import { createUploader } from '../../../src/main/share/uploader'
import { createCaptures } from '../../../src/main/store/captures'
import { createSecrets } from '../../../src/main/store/secrets'
import type { Format } from '../../../src/shared/types'
import { draft, meta, picture, settingsIn, withObjects, redact } from '../apoyo'
import { localServer } from '../servidor'

const dir = process.env.PRUEBA_DIR!
app.setPath('userData', join(dir, 'ud'))

let failed = 0
const check = (name: string, ok: boolean, extra: unknown = ''): void => { if (!ok) failed++; console.log(`${ok ? 'BIEN' : 'MAL '} ${name}`, extra) }

/** Tiempo total y la pausa más larga del hilo principal. */
async function measure<T>(fn: () => Promise<T>): Promise<{ out: T; ms: number; block: number }> {
  let last = performance.now(), block = 0
  const tick = (): void => { const n = performance.now(); block = Math.max(block, n - last); last = n }
  const timer = setInterval(tick, 1), t0 = performance.now(), out = await fn(), ms = performance.now() - t0
  await new Promise(r => setTimeout(r, 5))
  tick()
  clearInterval(timer)
  return { out, ms: Math.round(ms), block: Math.round(block) }
}

async function main(): Promise<void> {
  console.log(`Electron ${process.versions.electron}, Node ${process.versions.node}, desde ${import.meta.dirname.includes('.asar') ? 'asar' : 'carpeta'}`)
  const settings = settingsIn(dir, { output: { template: 'prueba' } }), problems: string[] = []
  const store = createCaptures({ dir: join(dir, 'historial'), settings, onProblem: m => problems.push(m) }), exporter = createExporter({ store, settings })
  const px = picture(3840, 2160, 3)

  const added = await measure(() => store.add(draft(px, { meta: meta({ title: 'Configuración', scaleFactor: 1.5 }) })))
  check('alta de una captura 4K', added.block < 60, { ms: added.ms, pausa: added.block })
  const flushed = await measure(() => store.flush())
  check('escritura en segundo plano', flushed.block < 60, { ms: flushed.ms, pausa: flushed.block })
  check('miniatura JPG', nativeImage.createFromDataURL(store.thumb(added.out.id)!).getSize().width === 480)
  const order: string[] = []
  await Promise.all([
    images.disk({ t: 'encode', px, format: 'png', dpi: 96, level: 3 }).then(() => order.push('historial')),
    images.quick({ t: 'encode', px: picture(200, 100), format: 'png', dpi: 96, level: 1 }).then(() => order.push('copiar'))
  ])
  check('copiar no espera al historial', order.join() === 'copiar,historial', order)
  store.setText(added.out.id, 'contraseña', added.out.rev)
  check('búsqueda sin acentos', store.list({ text: 'CONTRASENA config' }).length === 1)

  const { id } = await store.add(draft(picture(200, 100), { doc: withObjects(picture(200, 100), redact), flat: picture(200, 100, 8) }))
  await store.flush()
  check('con algo oculto solo hay imagen aplanada', readdirSync(join(dir, 'historial', 'img')).filter(f => f.startsWith(id)).join() === `${id}.final.png`)

  mkdirSync(join(dir, 'salida'))
  for (const format of ['png', 'jpg', 'bmp', 'gif', 'tiff', 'pdf'] satisfies Format[]) {
    const r = await measure(() => exporter.encode(px, format, { quality: 92, dpi: 144 }))
    writeFileSync(join(dir, 'salida', `4k.${format}`), r.out)
    check(`4K a ${format}`, r.block < 60, { ms: r.ms, pausa: r.block, KB: Math.round(r.out.length / 1024) })
  }
  check('guardar', nativeImage.createFromPath(await exporter.save(added.out.id)).getSize().width === 3840)

  const secrets = createSecrets({ file: join(dir, 'claves.json') })
  await secrets.set('imgbb', 'mi-clave-ñ')
  check('cifrado del sistema', await createSecrets({ file: join(dir, 'claves.json') }).get('imgbb') === 'mi-clave-ñ' && !readFileSync(join(dir, 'claves.json'), 'latin1').includes('mi-clave'))

  const web = await localServer((_, r) => r.end('https://img.test/a.png')), other = await localServer((_, r) => r.end('https://otro.test/'))
  settings.set({ share: { custom: [{ id: 'local', name: 'Local', builtin: false, method: 'POST', url: `${web.base}/subir`, body: 'multipart', fileField: 'f', headers: { Authorization: 'Bearer x' }, urlTemplate: '{response}', notice: '' }], accepted: ['local'] } })
  const uploader = createUploader({ settings, secrets, ask: async () => 0 }), data = Buffer.from(await exporter.encode(px, 'jpg', { quality: 92, dpi: 96 })), file = { name: 'captura.jpg', mime: 'image/jpeg', data }
  const up = await uploader.upload('local', file), hit = web.hits[0]!
  check('subida por la red de Chromium', up.url === 'https://img.test/a.png' && hit.body.includes(data) && hit.headers['content-length'] === String(hit.body.length) && hit.headers.cookie === undefined, { bytes: hit.body.length, agente: hit.headers['user-agent'] })
  web.on((h, r) => { if (h.url === '/subir') { r.statusCode = 302; r.setHeader('location', '/fin') } r.end('https://img.test/b.png') })
  check('redirección a GET sin credenciales', (await uploader.upload('local', file)).url === 'https://img.test/b.png' && web.hits[1]!.method === 'GET' && web.hits[1]!.headers.authorization === undefined && web.hits[1]!.body.length === 0)
  web.on((_, r) => { r.statusCode = 307; r.setHeader('location', `${other.base}/x`); r.end() })
  const steal = await uploader.upload('local', file).catch((e: Error) => e.message)
  check('no reenvía a otro servidor', String(steal).includes('otro servidor') && other.hits.length === 0, steal)
  web.on((_, r) => r.end('x'.repeat(3e6)))
  check('corta respuestas enormes', String(await uploader.upload('local', file).catch((e: Error) => e.message)).includes('No se pudo conectar'))
  web.on(() => undefined)
  const t0 = performance.now(), slow = await sendWithElectron({ url: web.base, method: 'GET', headers: {}, body: null }, { signal: AbortSignal.timeout(300), maxBytes: 100 }).catch((e: Error) => e.name)
  check('respeta el tiempo máximo', slow === 'TimeoutError' && performance.now() - t0 < 1500, slow)
  web.close(); other.close()

  if (process.env.PRUEBA_PORTAPAPELES) {
    const types = (await clipboard.read()).flatMap(i => i.types)
    if (types.some(x => x !== 'text/plain')) console.log('SALTEADO portapapeles: tiene algo que no se puede restaurar')
    else {
      const before = await clipboard.readText()
      try {
        const small = picture(300, 200, 2, true), c = await measure(() => exporter.copyImage(px, 1.5))
        check('copiar 4K', c.block < 110, { ms: c.ms, pausa: c.block })
        await exporter.copyImage(small, 1)
        const back = nativeImage.createFromBuffer(Buffer.from(await (await (await clipboard.read())[0]!.getType('image/png')).arrayBuffer()))
        check('se relee del portapapeles', back.getSize().width === 300 && back.toBitmap()[3 * 4 + 3] === 255)
      } finally { await clipboard.writeText(before) }
      check('portapapeles restaurado', await clipboard.readText() === before)
    }
  }

  await updates()
  check('sin problemas en segundo plano', problems.length === 0, problems)
  await store.flush(); store.close()
  await images.stop()
}

async function updates(): Promise<void> {
  const settings = settingsIn(dir), exe = Buffer.from('no es un programa'), sha512 = createHash('sha512').update(exe).digest('base64')
  const plain = createUpdater({ settings, busy: () => false, repo: 'nadie/nada', mode: 'auto' })
  // Sin empaquetar, electron-updater no usa la red: prueba que el módulo real carga y acepta la configuración
  check('electron-updater real carga', (await plain.check(true)).s === 'none')

  const web = await localServer((h, r) => {
    if (h.url.startsWith('/latest')) r.end(`version: 9.9.9\nfiles:\n  - url: instalador.exe\n    sha512: ${sha512}\n    size: ${exe.length}\npath: instalador.exe\nsha512: ${sha512}\nreleaseDate: '2026-12-27T00:00:00.000Z'\n`)
    else if (h.url.startsWith('/instalador.exe') && !h.url.includes('blockmap')) r.end(exe)
    else { r.statusCode = 404; r.end() }
  })
  const states: string[] = []
  const real = (await import('electron-updater')).default.autoUpdater
  const load = async (): Promise<AppUpdater> => {
    real.forceDevUpdateConfig = true
    real.setFeedURL = () => undefined
    Object.getPrototypeOf(Object.getPrototypeOf(Object.getPrototypeOf(real))).setFeedURL.call(real, { provider: 'generic', url: web.base })
    return real
  }
  const u = createUpdater({ settings, busy: () => true, repo: 'nadie/nada', mode: 'auto', load, onState: s => states.push(s.s) })
  await u.check(true)
  for (let i = 0; i < 100 && u.state().s === 'downloading'; i++) await new Promise(r => setTimeout(r, 100))
  // El archivo de prueba no debe ejecutarse al salir
  real.autoInstallOnAppQuit = false
  check('descarga una actualización de un servidor local', u.state().s === 'ready', states)
  check('no manda identificador de instalación', web.hits.every(h => !h.headers['x-user-staging-id']), web.hits.map(h => `${h.url.split('?')[0]} ${JSON.stringify(h.headers['x-user-staging-id'])}`))
  web.close()
}

void app.whenReady().then(main).catch(e => { failed++; console.log('MAL  excepción', e) }).finally(() => {
  console.log(failed ? `${failed} fallos` : 'todo bien')
  app.exit(failed ? 1 : 0)
})
