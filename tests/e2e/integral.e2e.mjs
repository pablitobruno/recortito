// Recorridos que cruzan toda la app y se comprueban en el disco: archivos, historial, permisos y reinicios.
// Uso: node tests/e2e/integral.e2e.mjs <carpeta out> <carpeta temporal> [filtro]
import { createServer } from 'node:http'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { launch, sleep, until } from './apoyo/lite.mjs'

const [, , out, tmp, only = ''] = process.argv
let failed = 0
const ok = (name, cond, extra) => { if (!cond) failed++; console.log(`${cond ? 'ok   ' : 'FALLA'} ${name}${extra === undefined || cond ? '' : `  ${JSON.stringify(extra)}`}`) }
const group = async (name, options, fn) => {
  if (!name.includes(only)) return
  console.log(`\n— ${name}`)
  const a = await launch(out, tmp, options)
  let now = a
  /** Cierra y vuelve a abrir con los mismos datos. */
  a.again = async () => { ok('sale limpia', await now.quit() === 0); return now = await launch(out, tmp, { ud: a.ud }) }
  try { await fn(a) } catch (e) { ok(name, false, e.message.slice(0, 600)); await now.pages('overlay')[0]?.screenshot({ path: join(tmp, 'fallo.png'), timeout: 3000 }).catch(() => {}) }
  ok('sin errores', a.errors.length + now.errors.length === 0, [...a.errors, ...now.errors])
  ok('cierra bien', await now.quit() === 0)
}
/** De píxeles físicos a los de la página, al centro del píxel. */
const css = v => (v + .5) / 1.25
const drag = async (p, x0, y0, x1, y1) => { await p.mouse.move(css(x0), css(y0)); await p.mouse.down(); await p.mouse.move(css((x0 + x1) >> 1), css((y0 + y1) >> 1)); await p.mouse.move(css(x1), css(y1)); await p.mouse.up() }
const btn = (p, name) => p.getByRole('button', { name, exact: true })
const files = dir => existsSync(dir) ? readdirSync(dir).map(f => join(dir, f)) : []
const walk = dir => files(dir).flatMap(f => statSync(f).isDirectory() ? walk(f) : [f])
const list = a => a.main(() => globalThis.__app.captures.list({ limit: 100 }))
const direct = (a, mode) => a.main((_, mode) => globalThis.__app.session.start({ intent: 'direct', mode }), mode)
const sheet = { x: 300, y: 200, w: 800, h: 400 }
/** Pone en la pantalla sintética una hoja con letra de verdad: la tipografía de 5 x 7 no se reconoce bien. */
const writeSheet = async (a, lines) => {
  const data = await a.pages('overlay')[0].evaluate(([w, h, lines]) => {
    const c = new OffscreenCanvas(w, h), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.fillStyle = '#111'; x.font = '40px Segoe UI'
    lines.forEach((l, i) => x.fillText(l, 40, 80 + i * 100))
    let s = ''; for (const v of x.getImageData(0, 0, w, h).data) s += String.fromCharCode(v)
    return btoa(s)
  }, [sheet.w, sheet.h, lines])
  await a.main((_, [data, r]) => {
    const { platform } = globalThis.__app, grab = platform.grabDisplay.bind(platform), px = Buffer.from(data, 'base64')
    platform.grabDisplay = async d => { const s = await grab(d); for (let y = 0; y < r.h; y++) s.data.set(px.subarray(y * r.w * 4, (y + 1) * r.w * 4), ((r.y + y) * s.width + r.x) * 4); return s }
  }, [data, sheet])
}

/** Compara un archivo con esa zona de la pantalla congelada, decodificado por Chromium. */
const compare = async (a, file, r) => {
  const page = a.pages('overlay')[0], data = readFileSync(file).toString('base64')
  const got = await page.evaluate(async b64 => {
    const bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0)), img = await createImageBitmap(new Blob([bin]))
    const c = new OffscreenCanvas(img.width, img.height), x = c.getContext('2d'); x.drawImage(img, 0, 0)
    const d = x.getImageData(0, 0, img.width, img.height).data, step = 97, some = []
    for (let i = 0; i < d.length; i += 4 * step) some.push(d[i], d[i + 1], d[i + 2])
    return { w: img.width, h: img.height, some }
  }, data)
  const want = await a.main(async (_, r) => {
    const { platform } = globalThis.__app, px = await platform.grabDisplay(platform.displays()[0]), some = []
    for (let i = 0; i < r.w * r.h; i += 97) { const at = ((r.y + Math.floor(i / r.w)) * px.width + r.x + i % r.w) * 4; some.push(px.data[at], px.data[at + 1], px.data[at + 2]) }
    return some
  }, r)
  const far = got.some.map((v, i) => Math.abs(v - want[i]))
  return { size: got.w === r.w && got.h === r.h, max: Math.max(...far), mean: far.reduce((n, v) => n + v, 0) / far.length }
}

await group('formatos', { settings: { history: { enabled: false } } }, async a => {
  const kind = { png: '89504e47', jpg: 'ffd8ff', bmp: '424d', gif: '474946383961', tiff: '49492a00', pdf: '255044462d' }
  for (const format of Object.keys(kind)) {
    await a.main((_, format) => { globalThis.__app.settings.set({ output: { format } }) }, format)
    const before = files(a.files).length
    await direct(a, 'fullscreen')
    const file = await until(() => files(a.files).length > before && files(a.files).find(f => f.endsWith(`.${format}`)), 20000)
    ok(`${format}: queda un archivo de ese tipo`, file && readFileSync(file).subarray(0, 8).toString('hex').startsWith(kind[format]), files(a.files))
    if (!file) continue
    const raw = readFileSync(file)
    if (format === 'tiff') {
      const at = raw.readUInt32LE(4), tag = id => { for (let i = 0; i < raw.readUInt16LE(at); i++) { const e = at + 2 + i * 12; if (raw.readUInt16LE(e) === id) return raw.readUInt16LE(e + 2) === 3 ? raw.readUInt16LE(e + 8) : raw.readUInt32LE(e + 8) } }
      ok('tiff: tamaño exacto', tag(256) === 1920 && tag(257) === 1200, [tag(256), tag(257)])
    } else if (format === 'pdf') {
      const t = raw.toString('latin1'); ok('pdf: tamaño exacto', /\/Width 1920\b/.test(t) && /\/Height 1200\b/.test(t) && t.trimEnd().endsWith('%%EOF'))
    } else {
      const d = await compare(a, file, { x: 0, y: 0, w: 1920, h: 1200 })
      ok(`${format}: tamaño y contenido`, d.size && (format === 'png' || format === 'bmp' ? d.max === 0 : d.mean < 4), d)
    }
  }
  ok('sin historial no queda ninguna copia', (await list(a)).length === 0 && walk(a.ud).every(f => !/[\\/]img[\\/]/.test(f)))
})

await group('región guardada', {}, async a => {
  const p = await a.page('overlay')
  await a.start(); await drag(p, 200, 200, 499, 399); await p.keyboard.press('Control+s')
  // El archivo aparece vacío y se llena enseguida: se espera el final del PNG
  const [file] = await until(() => files(a.files).length && readFileSync(files(a.files)[0]).subarray(-8, -4).toString('latin1') === 'IEND' && files(a.files))
  const d = await compare(a, file, { x: 200, y: 200, w: 300, h: 200 })
  ok('el archivo es idéntico a la zona elegida', d.size && d.max === 0, d)
  await sleep(200); await a.start(); await drag(p, 200, 200, 499, 399); await p.keyboard.press('Control+c')
  ok('copiar no deja archivos nuevos', await until(async () => (await a.last()).image?.width === 300) && files(a.files).length === 1, files(a.files))
  const count = (await list(a)).length
  await sleep(200); await a.start(); await drag(p, 200, 200, 499, 399); await p.keyboard.press('Escape'); await p.keyboard.press('Escape')
  ok('cancelar no guarda ni copia', await until(async () => !(await a.active())) && (await list(a)).length === count && files(a.files).length === 1)
})

await group('ocultar', {}, async a => {
  const p = await a.page('overlay'), secret = 'ABC-4821'
  const pick = async () => { await sleep(200); await a.start(); await drag(p, sheet.x, sheet.y, sheet.x + sheet.w - 1, sheet.y + sheet.h - 1) }
  const copy = async () => { await p.keyboard.press('Control+c'); await until(async () => !(await a.active())) }
  await writeSheet(a, ['Reunion del martes', `La clave es ${secret}`, 'Pedido entregado'])
  // Primero, que la clave se lee si no se tapa
  await pick(); await copy()
  const [plain] = await list(a)
  await until(async () => (await list(a))[0].hasText, 60000)
  const read = await a.main((_, id) => globalThis.__app.captures.text(id), plain.id)
  ok('sin tapar, el historial se busca por lo que dice', read.includes('4821') && (await a.main(() => globalThis.__app.captures.list({ limit: 9, text: '4821' }))).length === 1, read)
  await a.main((_, id) => globalThis.__app.captures.remove([id]), plain.id)

  await pick(); await p.keyboard.press('o'); await drag(p, sheet.x + 20, sheet.y + 130, sheet.x + 780, sheet.y + 210); await copy()
  const [item] = await list(a)
  await until(async () => (await list(a))[0].hasText, 60000)
  const seen = await a.main((_, id) => globalThis.__app.captures.text(id), item.id)
  ok('tapada, se lee el resto pero no la clave', /REUNION/i.test(seen) && !seen.includes('4821'), seen)
  await a.main(() => globalThis.__app.captures.flush())
  const kept = walk(a.ud).filter(f => f.endsWith('.png'))
  ok('en el disco solo queda la imagen ya tapada', kept.length === 1 && kept[0].endsWith(`${item.id}.final.png`), kept)
  const box = await a.pages('overlay')[0].evaluate(async b64 => {
    const img = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))])), c = new OffscreenCanvas(img.width, img.height), x = c.getContext('2d'); x.drawImage(img, 0, 0)
    return new Set(new Uint32Array(x.getImageData(24, 134, 750, 70).data.buffer)).size
  }, readFileSync(kept[0]).toString('base64'))
  ok('y el tapado es de un solo color', box === 1, box)
  ok('ni en memoria se puede destapar', await until(() => a.main(async (_, id) => { const c = await globalThis.__app.captures.get(id); return c.doc.objs.length === 0 }, item.id)))
  const b = await a.again()
  const loose = walk(a.ud).filter(f => { try { const d = readFileSync(f); return d.includes(secret) || d.includes(Buffer.from(secret, 'utf16le')) } catch { return false } })
  ok('ningún archivo de la app menciona la clave', loose.length === 0, loose)
  ok('después de reiniciar tampoco hay original', await b.main(async (_, id) => { const c = await globalThis.__app.captures.get(id); return c.doc.objs.length === 0 && c.width === 800 }, item.id))
})

await group('historial y ajustes tras reiniciar', { theme: 'light' }, async a => {
  await direct(a, 'window'); await direct(a, 'fullscreen')
  await until(async () => (await list(a)).length === 2)
  await a.main(() => {
    const { captures, settings, hotkeys } = globalThis.__app
    captures.tag(captures.list({ limit: 1 })[0].id, ['trabajo', 'enero'])
    settings.set({ output: { format: 'jpg', jpgQuality: 71 }, capture: { delay: 3, colorFormat: 'cmyk' }, ui: { theme: 'dark' } })
    hotkeys.set('text', 'Control+Alt+T')
  })
  const before = await list(a), b = await a.again()
  const s = await b.main(() => globalThis.__app.settings.get())
  ok('los ajustes siguen', s.output.format === 'jpg' && s.output.jpgQuality === 71 && s.capture.delay === 3 && s.capture.colorFormat === 'cmyk' && s.ui.theme === 'dark', s)
  ok('el atajo sigue y funciona', s.hotkeys.text === 'Control+Alt+T' && await b.main(() => globalThis.__app.hotkeys.status().find(h => h.id === 'text').state === 'ok'), await b.main(() => globalThis.__app.hotkeys.status()))
  const after = await list(b)
  ok('el historial sigue, con sus etiquetas', after.length === 2 && after.map(i => i.id).join() === before.map(i => i.id).join() && after[0].tags.slice().sort().join() === 'enero,trabajo', after.map(i => i.tags))
  ok('las imágenes también', await b.main(async (_, id) => { const c = await globalThis.__app.captures.flat(id); return c.width === 1920 && c.height === 1200 }, after[0].id))
  await b.main((_, id) => globalThis.__app.captures.remove([id]), after[0].id); await b.main(() => globalThis.__app.captures.flush())
  ok('borrar quita la fila y los archivos', (await list(b)).length === 1 && !walk(a.ud).some(f => f.includes(after[0].id)))
})

mkdirSync(tmp, { recursive: true })
const locked = mkdtempSync(join(tmp, 'ud-')), config = join(locked, 'settings.json')
mkdirSync(config) // Una carpeta con ese nombre no se puede leer como archivo
await group('la configuración no se puede leer y después aparece dañada', { ud: locked }, async a => {
  const says = text => until(() => a.main((_, text) => globalThis.__app.toast.current()?.detail?.includes(text) ?? false, text))
  ok('avisa al abrir', await says('No se pudo leer la configuración'))
  rmSync(config, { recursive: true }); writeFileSync(config, '{"v":1,')
  ok('avisa también si se da cuenta después', await says('La configuración estaba dañada'), await a.main(() => globalThis.__app.toast.current()))
})

await group('subir', {}, async a => {
  const got = []
  const server = createServer((req, res) => { const parts = []; req.on('data', d => parts.push(d)).on('end', () => { got.push(Buffer.concat(parts)); res.end(JSON.stringify({ link: `http://127.0.0.1:${server.address().port}/v/1` })) }) })
  await new Promise(r => server.listen(0, '127.0.0.1', r))
  try {
    await a.main(async ({ dialog }, url) => {
      globalThis.test.asked = []; globalThis.test.answer = 1
      dialog.showMessageBox = async (...x) => { globalThis.test.asked.push(x.at(-1)); return { response: globalThis.test.answer, checkboxChecked: false } }
      const { uploader, settings } = globalThis.__app
      const h = uploader.importSxcu(JSON.stringify({ Version: '15.0.0', Name: 'Local', DestinationType: 'ImageUploader', RequestMethod: 'POST', RequestURL: url, Body: 'MultipartFormData', FileFormName: 'f', URL: '{json:link}' }))
      settings.set({ share: { host: h.id, custom: [h] } })
    }, `http://127.0.0.1:${server.address().port}/subir`)
    const p = await a.page('overlay')
    await a.start(); await drag(p, 200, 200, 499, 399); await p.keyboard.press('Control+u')
    ok('pregunta antes de enviar', await until(async () => (await a.last()).asked.length === 1), (await a.last()).asked)
    await sleep(400); ok('si se dice que no, no sale nada', got.length === 0 && (await a.last()).text === null)
    if (await a.active()) await a.cancel()
    await a.main(() => { globalThis.test.answer = 0 }); await sleep(200)
    await a.start(); await drag(p, 200, 200, 499, 399); await p.keyboard.press('Control+u')
    ok('con permiso sube y copia el enlace', await until(async () => /\/v\/1$/.test((await a.last()).text ?? '')) && got.length === 1 && got[0].includes(Buffer.from('89504e470d0a1a0a', 'hex')), [(await a.last()).text, got.length])
    ok('el enlace queda en el historial', await until(async () => (await list(a))[0].url?.endsWith('/v/1')))
    await sleep(200); await a.start(); await drag(p, 200, 200, 499, 399); await p.keyboard.press('Control+u')
    ok('la segunda vez no pregunta', await until(() => got.length === 2) && (await a.last()).asked.length === 2, (await a.last()).asked.length)
  } finally { server.closeAllConnections(); server.close() }
})

await group('la capa se cae mientras se dibuja', {}, async a => {
  const p = await a.page('overlay')
  await a.start(); await drag(p, 200, 200, 499, 399); await btn(p, 'Rectángulo').click().catch(() => {})
  await a.main(() => globalThis.__app.kit.all('overlay')[0].webContents.forcefullyCrashRenderer())
  ok('se destapa la pantalla', await until(() => a.main(() => !globalThis.__app.session.active() && globalThis.__app.kit.all('overlay').every(w => !w.isVisible() || w.getOpacity() === 0))))
  ok('y avisa', await until(() => a.main(() => globalThis.__app.toast.current()?.kind === 'error')))
  await until(() => a.errors.length > 0); await sleep(300)
  ok('el error que se registra es el de la caída', a.errors.length > 0 && a.errors.every(e => /caída|se cerró por un error/.test(e)), a.errors); a.errors.length = 0
  const next = await until(() => a.pages('overlay').find(w => w !== p && !w.isClosed())); await next.waitForFunction(() => document.documentElement.dataset.theme); await sleep(300)
  await a.start(); await drag(next, 200, 200, 499, 399); await next.keyboard.press('Control+c')
  ok('la captura siguiente sale bien', await until(async () => (await a.last()).image?.width === 300))
})

console.log(failed ? `\n${failed} fallas` : '\nTodo bien')
process.exit(failed ? 1 : 0)
