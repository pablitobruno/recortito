// Lite de punta a punta con el proceso principal real, pantalla sintética y ventanas fuera de la pantalla.
// Uso: node tests/e2e/lite.e2e.mjs <carpeta out> <carpeta temporal> [filtro]
import { createServer } from 'node:http'
import { existsSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { launch, sleep, until } from './apoyo/lite.mjs'

const [, , out, tmp, only = ''] = process.argv
let failed = 0
const ok = (name, cond, extra) => { if (!cond) failed++; console.log(`${cond ? 'ok   ' : 'FALLA'} ${name}${extra === undefined ? '' : `  ${JSON.stringify(extra)}`}`) }
const group = async (name, options, fn) => {
  if (!name.includes(only)) return
  console.log(`\n— ${name}`)
  const a = await launch(out, tmp, options)
  try { await fn(a) } catch (e) { ok(name, false, e.message.slice(0, 600)); await a.pages('overlay')[0]?.screenshot({ path: `${tmp}/fallo.png`, timeout: 3000 }).catch(() => {}) }
  ok('sin errores en las páginas ni en main', a.errors.length === 0, a.errors.length ? a.errors : undefined)
  await a.app.close()
}
const K = 1.25
/** En píxeles físicos, apuntando al centro del píxel. */
const css = v => (v + .5) / K
const drag = async (p, x0, y0, x1, y1) => {
  await p.mouse.move(css(x0), css(y0)); await p.mouse.down()
  await p.mouse.move(css((x0 + x1) >> 1), css((y0 + y1) >> 1), { steps: 2 }); await p.mouse.move(css(x1), css(y1), { steps: 2 }); await p.mouse.up()
}
const btn = (p, name) => p.getByRole('button', { name, exact: true })
const label = p => p.locator('.size').textContent()
/** Compara la última imagen copiada con una zona de la pantalla congelada, en main. */
const same = (a, rect, cursor = false) => a.main(async (_, [r, c]) => {
  const { platform } = globalThis.__app, px = await platform.grabDisplay(platform.displays()[0]), got = globalThis.test.image
  if (c) { const k = await platform.grabCursor(); for (let y = 0; y < k.height; y++) px.data.set(k.data.subarray(y * k.width * 4, (y + 1) * k.width * 4), ((k.y + y) * px.width + k.x) * 4) }
  if (!got || got.width !== r.w || got.height !== r.h) return { size: got && [got.width, got.height], want: [r.w, r.h] }
  let bad = 0
  for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) { const i = (y * r.w + x) * 4, j = ((r.y + y) * px.width + r.x + x) * 4; if (got.data[i] !== px.data[j] || got.data[i + 1] !== px.data[j + 1] || got.data[i + 2] !== px.data[j + 2] || got.data[i + 3] !== 255) bad++ }
  return bad
}, [rect, cursor])
const copied = async a => { ok('la sesión terminó', await until(async () => !(await a.active()))); await until(async () => (await a.last()).image) }
const reset = a => a.main(() => { globalThis.test.image = null; globalThis.test.text = null })

await group('región', {}, async a => {
  const p = await a.page('overlay'), times = []
  for (let i = 0; i < 9; i++) { const t = await a.main(async () => { const t = performance.now(); await globalThis.__app.session.start({ intent: 'lite', mode: 'region' }); return performance.now() - t }); times.push(Math.round(t)); await a.cancel() }
  times.sort((x, y) => x - y)
  ok('del atajo a la pantalla visible', times[4] < 150, { mediana: times[4], max: times[8] })
  ok('al terminar no queda imagen ni interfaz', await p.evaluate(() => [...document.querySelectorAll('canvas')].every(c => c.width === 1) && document.querySelector('#app').children.length === 0))

  await a.start()
  ok('la barra aparece arriba y al centro', await p.getByRole('toolbar', { name: 'Captura' }).evaluate(e => { const r = e.getBoundingClientRect(); return r.top === 12 && Math.abs(r.left + r.width / 2 - innerWidth / 2) < 1 }))
  await p.mouse.move(css(300), css(300)); await p.mouse.down(); await p.mouse.move(css(700), css(600), { steps: 3 })
  ok('la barra se esconde al arrastrar', await p.getByRole('toolbar', { name: 'Captura' }).count() === 0)
  ok('la etiqueta mide en píxeles', await label(p) === '401 × 301', await label(p))
  ok('la lupa da coordenadas y color', /#[0-9A-F]{6}[\s\S]*700, 600/.test(await p.locator('.loupe').innerText()))
  await p.keyboard.down(' '); await p.mouse.move(css(750), css(620), { steps: 2 }); await p.keyboard.up(' ')
  ok('Espacio mueve sin cambiar el tamaño', await label(p) === '401 × 301')
  await p.keyboard.press('ArrowRight'); await p.keyboard.press('Shift+ArrowDown')
  ok('las flechas ajustan 1 y 10 px', await label(p) === '402 × 311', await label(p))
  await p.mouse.up()
  await btn(p, 'Copiar').waitFor()
  await p.keyboard.press('ArrowLeft'); await p.keyboard.press('Control+ArrowRight')
  ok('después mueven y estiran la selección', await label(p) === '403 × 311')
  await p.keyboard.press('Enter'); await copied(a)
  ok('lo copiado es idéntico a la pantalla', await same(a, { x: 349, y: 320, w: 403, h: 311 }) === 0, await same(a, { x: 349, y: 320, w: 403, h: 311 }))
  ok('queda como última región', await a.main(() => JSON.stringify(globalThis.__app.state.get().lastRegion)) === '{"x":349,"y":320,"w":403,"h":311}')

  await reset(a); await a.start()
  await p.keyboard.press('u'); await btn(p, 'Copiar').waitFor()
  ok('U repite la última región', await label(p) === '403 × 311')
  const se = p.locator('.handle[title*="abajo a la derecha"]'), b = await se.boundingBox()
  await p.mouse.move(b.x + 12, b.y + 12); await p.mouse.down(); await p.mouse.move(b.x + 12 + 80, b.y + 12 - 40, { steps: 3 })
  ok('la barra se aparta al ajustar', await p.locator('.wrap').evaluate(e => getComputedStyle(e).visibility) === 'hidden')
  await p.mouse.up()
  ok('el control de la esquina ajusta', await label(p) === '503 × 261', await label(p))
  await drag(p, 500, 400, 520, 430)
  await p.keyboard.press('Control+c'); await copied(a)
  ok('arrastrar adentro la mueve; Ctrl+C copia', await same(a, { x: 369, y: 350, w: 503, h: 261 }) === 0, await same(a, { x: 369, y: 350, w: 503, h: 261 }))

  await reset(a); await a.start(); await drag(p, 0, 0, 1919, 1199); await btn(p, 'Copiar').waitFor()
  ok('un arrastre llega de punta a punta', await label(p) === '1920 × 1200')
  const bar = await p.locator('.wrap').boundingBox()
  ok('sin lugar afuera, la barra va adentro y abajo', bar.y + bar.height <= 960 - 8 && bar.y > 850, bar)
  await drag(p, 300, 300, 301, 301)
  await p.keyboard.press('Escape'); ok('Esc vuelve a elegir', await p.getByRole('toolbar', { name: 'Captura' }).isVisible())
  await p.keyboard.press('Escape'); ok('Esc otra vez cierra', await until(async () => !(await a.active())))
  await sleep(150); await a.start(); await drag(p, 200, 200, 500, 400); await btn(p, 'Copiar').waitFor()
  await drag(p, 900, 700, 1200, 900)
  ok('arrastrar afuera empieza otra', await label(p) === '301 × 201')
  await p.mouse.click(css(100), css(1150)); ok('un clic afuera no la pierde', await label(p) === '301 × 201')
  await p.mouse.click(css(100), css(1150), { button: 'right' }); ok('clic derecho vuelve', await p.getByRole('toolbar', { name: 'Captura' }).isVisible())
  await p.mouse.click(css(100), css(1150), { button: 'right' }); ok('clic derecho otra vez cierra', await until(async () => !(await a.active())))
  await sleep(150); await a.start()
  await p.keyboard.press('Shift+ArrowRight'); await p.keyboard.press('Enter'); for (let i = 0; i < 3; i++) await p.keyboard.press('Shift+ArrowDown'); await p.keyboard.press('Shift+ArrowRight'); await p.keyboard.press('Enter')
  await btn(p, 'Copiar').waitFor(); ok('se puede elegir solo con el teclado', await label(p) === '11 × 31', await label(p))
  await a.cancel()
})

await group('ventanas y formas', {}, async a => {
  const p = await a.page('overlay')
  await a.start(); await p.mouse.click(css(400), css(400)); await btn(p, 'Copiar').waitFor()
  await p.keyboard.press('Enter'); await copied(a)
  ok('un clic en modo rectángulo captura la ventana', await same(a, { x: 115, y: 120, w: 768, h: 552 }) === 0, await same(a, { x: 115, y: 120, w: 768, h: 552 }))
  ok('con su título en el historial', await a.main(() => { const [i] = globalThis.__app.captures.list({ limit: 1 }); return `${i.app} ${i.title} ${i.mode}` }) === 'Notas Notas window')
  await reset(a); await a.start(); await p.keyboard.press('v'); await p.mouse.move(css(1000), css(900))
  ok('modo ventana muestra el título', /Planilla/.test(await p.locator('.name').innerText()))
  await p.mouse.click(css(1000), css(900)); await btn(p, 'Copiar').waitFor()
  await p.screenshot({ path: `${tmp}/tapada.png` }); await btn(p, 'Copiar').click(); await copied(a)
  const same103 = () => a.main(async () => { const w = await globalThis.__app.platform.grabWindow('103'), g = globalThis.test.image; return g.width === w.width && g.height === w.height && Buffer.compare(Buffer.from(g.data), Buffer.from(w.data)) === 0 })
  ok('una ventana tapada en parte sale entera', await same103())
  await reset(a); await a.start({ mode: 'window' }); await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter'); await btn(p, 'Copiar').waitFor(); await p.keyboard.press('Enter'); await copied(a)
  ok('las flechas recorren también las tapadas', await same103())
  await reset(a); await a.start(); await p.keyboard.press('l')
  await p.mouse.move(css(900), css(300)); await p.mouse.down()
  for (const [x, y] of [[1100, 400], [1000, 600], [800, 600], [700, 400]]) await p.mouse.move(css(x), css(y), { steps: 4 })
  await p.mouse.up(); await btn(p, 'Copiar').waitFor(); await p.screenshot({ path: `${tmp}/libre.png` })
  ok('la forma libre no lleva controles de ajuste', await p.locator('.handle').count() === 0)
  await p.keyboard.press('Enter'); await copied(a)
  ok('afuera de la forma no viaja nada', await a.main(() => { const { width: w, height: h, data } = globalThis.test.image; const at = (x, y) => [...data.subarray((y * w + x) * 4, (y * w + x) * 4 + 4)]; return JSON.stringify([w, h, at(0, 0), at(w - 1, h - 1), at(w >> 1, h >> 1)[3]]) }) === '[401,301,[0,0,0,0],[0,0,0,0],255]')
  await reset(a); await a.start(); await p.keyboard.press('m'); await btn(p, 'Copiar').waitFor()
  ok('Monitor con uno solo toma la pantalla', await label(p) === '1920 × 1200'); await p.keyboard.press('Enter'); await copied(a)
  ok('entera e idéntica', await same(a, { x: 0, y: 0, w: 1920, h: 1200 }) === 0)
  await reset(a); await a.start(); await btn(p, 'Incluir el puntero').click()
  ok('el puntero queda guardado', await until(() => a.main(() => globalThis.__app.settings.get().capture.includeCursor)))
  await drag(p, 900, 560, 1000, 660); await p.keyboard.press('Enter'); await copied(a)
  ok('la captura incluye el puntero', await same(a, { x: 900, y: 560, w: 101, h: 101 }, true) === 0, await same(a, { x: 900, y: 560, w: 101, h: 101 }, true))
  await reset(a); await a.start(); ok('y sigue encendido la próxima vez', await btn(p, 'Incluir el puntero').getAttribute('aria-pressed') === 'true')
  await p.keyboard.press('i'); await drag(p, 900, 560, 1000, 660); await p.keyboard.press('Enter'); await copied(a)
  ok('apagarlo repone lo que había debajo', await same(a, { x: 900, y: 560, w: 101, h: 101 }) === 0)
})

await group('edición y acciones', { settings: { share: { host: 'local', accepted: ['local'], custom: [] } } }, async a => {
  const p = await a.page('overlay')
  const server = createServer((q, r) => { let n = 0; q.on('data', d => { n += d.length }); q.on('end', () => { server.got = n; r.end('http://127.0.0.1/foto.png') }) })
  await new Promise(r => server.listen(0, '127.0.0.1', r))
  await a.main((_, port) => globalThis.__app.settings.set({ share: { custom: [{ id: 'local', name: 'Prueba', builtin: false, method: 'POST', url: `http://127.0.0.1:${port}/`, body: 'multipart', fileField: 'file', urlTemplate: '{response}', notice: '' }] } }), server.address().port)
  const open = async () => { await sleep(150); await reset(a); await a.start(); await drag(p, 1000, 700, 1400, 900); await btn(p, 'Copiar').waitFor(); await until(() => btn(p, 'Flecha').isEnabled()) }
  await open()
  await btn(p, 'Flecha').click(); await drag(p, 1050, 750, 1200, 850)
  ok('al dibujar se van los controles de ajuste', await p.locator('.handle').count() === 0)
  await p.keyboard.press('r'); await drag(p, 1250, 750, 1350, 850)
  await p.keyboard.press('h'); await drag(p, 1050, 880, 1350, 880)
  await p.keyboard.press('o'); await drag(p, 1220, 710, 1390, 740)
  await p.keyboard.press('t'); await p.mouse.click(css(1080), css(860)); await p.keyboard.type('Rico')
  await p.screenshot({ path: `${tmp}/dibujo.png` })
  await p.keyboard.press('Control+e')
  ok('Ctrl+E vale mientras se escribe', await until(async () => !(await a.active())))
  const doc = await until(() => a.main(async () => { const [i] = globalThis.__app.captures.list({ limit: 1 }); const c = i && await globalThis.__app.captures.get(i.id); return c && { t: c.doc.objs.map(o => o.t).join(), a: c.doc.objs[0].a, w: c.width, base: c.base.width } }))
  ok('viaja el documento, corrido a la zona elegida', doc.t === 'arrow,rect,highlight,redact,text' && doc.a.x === 50 && doc.a.y === 50 && doc.w === 401 && doc.base === 401, doc)
  const full = await a.page('full'); ok('Completa se abre en el editor', await until(() => full.getByText('5 objetos', { exact: true }).isVisible()))

  await open(); await btn(p, 'Flecha').click(); await btn(p, 'Leer texto o QR').click(); await p.getByRole('heading', { name: 'Texto de la captura' }).waitFor()
  await drag(p, 1050, 750, 1200, 850); await btn(p, 'Volver').click()
  ok('mientras se lee no se dibuja', await btn(p, 'Deshacer').isDisabled())
  await btn(p, 'Rectángulo').click(); await drag(p, 1050, 750, 1200, 850)
  await btn(p, 'Color y grosor').click(); await p.getByRole('radio', { name: 'Azul' }).click()
  const s = p.getByRole('slider', { name: 'Grosor' }); await s.focus(); await p.keyboard.press('End'); await p.getByRole('radio', { name: 'Lleno', exact: true }).click(); await sleep(150)
  await p.screenshot({ path: `${tmp}/estilo.png` }); await p.keyboard.press('Escape')
  ok('Escape cierra el panel y no la captura', await btn(p, 'Copiar').isVisible() && await p.locator('.handle').count() === 0)
  await sleep(500); ok('el estilo se recuerda', await a.main(() => { const e = globalThis.__app.settings.get().editor; return `${e.color} ${e.width}` }) === '#0078d4 24')
  await p.keyboard.press('Control+c'); await copied(a)
  ok('Ctrl+C copia la imagen aunque el objeto esté elegido', await a.main(() => { const { width, data } = globalThis.test.image; return width === 401 && [...data.subarray((100 * width + 100) * 4, (100 * width + 100) * 4 + 3)].join() }) === '0,120,212')

  await open(); await btn(p, 'Flecha').click(); await drag(p, 1050, 750, 1200, 850); await btn(p, 'Deshacer').click()
  ok('Deshacer lo quita, y con una herramienta elegida no hay controles que tapen', await btn(p, 'Deshacer').isDisabled() && await p.locator('.handle').count() === 0)
  await p.keyboard.press('v'); ok('al soltarla vuelven', await until(async () => await p.locator('.handle').count() === 8))
  await p.keyboard.press('Control+y'); ok('Ctrl+Y rehace', await btn(p, 'Deshacer').isEnabled() && await p.locator('.handle').count() === 0)
  await p.keyboard.press('Escape'); ok('avisa antes de perder lo dibujado', /Se va a perder/.test(await p.locator('.notice').innerText()))
  await p.keyboard.press('Escape'); ok('a la segunda vuelve', await p.getByRole('toolbar', { name: 'Captura' }).isVisible()); await a.cancel()

  await open(); await btn(p, 'Flecha').click(); await p.keyboard.press('Escape')
  ok('con una herramienta elegida y nada dibujado, Esc la suelta sin perder lo marcado', await btn(p, 'Copiar').isVisible() && await until(async () => await p.locator('.handle').count() === 8) && await label(p) === '401 × 201')
  await p.keyboard.press('Escape'); ok('y el siguiente vuelve a elegir', await p.getByRole('toolbar', { name: 'Captura' }).isVisible()); await a.cancel()

  // sendInputEvent recorre el mismo camino que el teclado, pero solo dentro de esta ventana; las teclas de Playwright saltean main
  const esc = () => a.main(() => { const w = globalThis.__app.kit.all('overlay')[0].webContents; for (const type of ['keyDown', 'keyUp']) w.sendInputEvent({ type, keyCode: 'Escape' }) })
  await a.main(() => { const c = globalThis.__app.captures; c.real = c.add; c.add = async (...x) => { await new Promise(r => { globalThis.test.go = r }); return c.real(...x) } })
  await open(); await p.keyboard.press('Enter'); await until(() => a.main(() => Boolean(globalThis.test.go)))
  await esc(); await sleep(60); await esc(); await sleep(60); ok('dos Esc no alcanzan', await a.active()); await esc()
  ok('si la entrega no termina, tres Esc cierran', await until(async () => !(await a.active()), 2000))
  await a.main(() => { const c = globalThis.__app.captures; c.add = c.real; globalThis.test.go() }); await sleep(200)

  await open(); await btn(p, 'Texto').click(); await p.mouse.click(css(1080), css(860)); await p.keyboard.type('A medias'); const field = p.locator('textarea')
  await field.click({ button: 'right' }); await sleep(100); ok('clic derecho mientras se escribe no cancela', await a.active() && await field.inputValue() === 'A medias')
  await p.mouse.click(css(200), css(200), { button: 'right' }); await sleep(100); ok('y afuera del texto avisa antes de perderlo', await a.active() && /Se va a perder/.test(await p.locator('.notice').innerText()))
  await a.cancel()

  // La X con algo dibujado: al historial si está activado; si no, avisa antes de perderlo
  const many = () => a.main(() => globalThis.__app.captures.list({ limit: 50 }).length), had = await many()
  await open(); await btn(p, 'Cerrar').click(); ok('la X sin nada dibujado no guarda', await until(async () => !(await a.active())) && await many() === had)
  await open(); await btn(p, 'Flecha').click(); await drag(p, 1050, 750, 1200, 850); for (let i = 0; i < 3 && !await p.locator('.notice').count(); i++) { await p.keyboard.press('Escape'); await sleep(100) } await p.screenshot({ path: `${tmp}/descartar.png` })
  ok('Esc avisa y cuenta la otra salida', /con la X para dejarlo en el historial/.test(await p.locator('.notice').innerText()))
  await btn(p, 'Cerrar y dejar en el historial').click()
  ok('la X con algo dibujado la deja en el historial', await until(async () => !(await a.active())) && await until(async () => await many() === had + 1) && await a.main(async () => { const [i] = globalThis.__app.captures.list({ limit: 1 }), c = await globalThis.__app.captures.get(i.id); return c.stored && c.doc.objs.map(o => o.t).join() === 'arrow' }))
  ok('y lo dice', await until(() => a.main(() => globalThis.__app.toast.current()?.title === 'Captura guardada en el historial')))
  await open(); await btn(p, 'Texto').click(); await p.mouse.click(css(1080), css(860)); await p.keyboard.type('Sin terminar'); await p.getByRole('button', { name: /^Cerrar/ }).click()
  ok('también con un texto a medio escribir', await until(async () => await many() === had + 2) && !(await a.active()))
  await a.main(() => globalThis.__app.settings.set({ history: { enabled: false } })); await sleep(100)
  await open(); await btn(p, 'Flecha').click(); await drag(p, 1050, 750, 1200, 850); await btn(p, 'Cerrar').click(); await sleep(100)
  ok('sin historial, la X avisa', await a.active() && /Repetí para descartarlo\.$/.test((await p.locator('.notice').innerText()).trim()))
  await btn(p, 'Cerrar').click(); ok('y a la segunda descarta', await until(async () => !(await a.active()))); await a.main(() => globalThis.__app.settings.set({ history: { enabled: true } }))

  await open(); await btn(p, 'Guardar').click(); ok('Guardar deja el archivo', await until(() => existsSync(a.files) && readdirSync(a.files).length === 1))
  const toast = await a.page('toast'); await toast.getByText('Captura guardada').waitFor(); await sleep(300); await toast.screenshot({ path: `${tmp}/aviso-guardada.png` })
  await open(); await p.keyboard.press('Control+p'); const pin = await a.page('pin'); ok('Fijar abre la captura fijada', Boolean(pin))
  await open(); await btn(p, 'Subir y copiar enlace').click(); await until(async () => (await a.last()).text)
  ok('Subir manda la imagen y copia el enlace', server.got > 200 && (await a.last()).text === 'http://127.0.0.1/foto.png')
  await toast.getByRole('button', { name: 'Copiar enlace' }).waitFor()

  await a.main(() => { const c = globalThis.__app.captures; c.real = c.add; c.add = async () => { throw new Error('No hay espacio en el disco. Liberá lugar y probá de nuevo.') } })
  await open(); await p.keyboard.press('Enter'); await p.getByText('No hay espacio en el disco').waitFor()
  await p.screenshot({ path: `${tmp}/error.png` })
  ok('si falla, la captura sigue abierta con el motivo', await a.active() && await btn(p, 'Copiar').isEnabled() && !/remote method/.test(await p.locator('.notice').innerText()))
  await a.main(() => { const c = globalThis.__app.captures; c.add = c.real; globalThis.__app.settings.set({ liteAutoSave: true }) }); await sleep(100)
  await p.keyboard.press('Enter'); ok('y se puede reintentar; copiar también guarda si así se eligió', await until(() => readdirSync(a.files).length === 2))
  // Electron anota por su cuenta cada llamada que falla: esta es la provocada recién
  const i = a.errors.findIndex(e => e.includes('No hay espacio en el disco')); if (i >= 0) a.errors.splice(i, 1)
  server.close()
})

await group('texto, color y directas', {}, async a => {
  const p = await a.page('overlay')
  await a.start({ intent: 'text' }); ok('Texto muestra una guía', await p.getByText('Marcá el texto').isVisible())
  await p.mouse.click(css(1450), css(400)); await btn(p, 'Copiar todo').waitFor({ timeout: 40000 })
  await sleep(200); await p.screenshot({ path: `${tmp}/qr.png` })
  ok('lee el código QR', /https:\/\/recortito\.test\/qr/.test(await p.locator('.code').innerText()))
  await btn(p, 'Abrir recortito.test').click(); await sleep(250); await p.screenshot({ path: `${tmp}/enlace.png` })
  ok('antes de abrir muestra la dirección entera', await p.getByRole('dialog').getByText('https://recortito.test/qr', { exact: true }).isVisible() && (await a.last()).opened.length === 0)
  await btn(p, 'Cancelar').click(); ok('Cancelar no abre nada', (await a.last()).opened.length === 0 && await a.active())
  await btn(p, 'Abrir recortito.test').click(); await btn(p, 'Abrir en el navegador').click()
  ok('abre y cierra la captura', await until(async () => (await a.last()).opened[0] === 'https://recortito.test/qr') && !(await a.active()))
  await sleep(150); await a.start({ intent: 'text' }); await p.mouse.click(css(1450), css(400)); await btn(p, 'Copiar todo').click({ timeout: 40000 })
  ok('Copiar todo copia y termina', await until(async () => !(await a.active())) && /recortito\.test\/qr/.test((await a.last()).text))
  await sleep(150); await a.start({ intent: 'text' }); await drag(p, 1700, 1000, 1800, 1100); await p.getByText('No se encontró texto').waitFor({ timeout: 40000 })
  await p.screenshot({ path: `${tmp}/sin-texto.png` }); await p.keyboard.press('Escape'); ok('Esc deja elegir otra zona', await p.getByText('Marcá el texto').isVisible()); await a.cancel()

  await a.start({ intent: 'color' }); await p.mouse.move(css(200), css(130)); await p.keyboard.press('3'); await sleep(100); await p.screenshot({ path: `${tmp}/color.png` })
  await p.mouse.click(css(200), css(130)); ok('Color copia en el formato elegido', await until(async () => (await a.last()).text === 'hsl(208, 100%, 38%)'), (await a.last()).text)
  ok('y se cierra solo', await until(async () => !(await a.active())))
  await sleep(150); await a.start({ intent: 'color' }); ok('recuerda el formato', await a.main(() => globalThis.__app.settings.get().capture.colorFormat) === 'hsl' && await p.getByRole('radio', { name: 'HSL' }).getAttribute('aria-checked') === 'true'); await a.cancel()

  await a.start({ intent: 'direct' }); ok('directa no muestra barra', await p.getByRole('toolbar').count() === 0)
  await drag(p, 300, 300, 500, 500); ok('termina al soltar y guarda', await until(() => existsSync(a.files) && readdirSync(a.files).length === 1) && !(await a.active()))
  await sleep(200); await a.start(); await btn(p, 'Capturar con espera').click(); await p.getByRole('menuitem', { name: 'En 3 segundos' }).click()
  ok('la espera cierra la capa', await until(() => a.main(() => !globalThis.__app.kit.all('overlay')[0].isVisible())))
  ok('y vuelve sola', await until(() => a.main(() => globalThis.__app.kit.all('overlay')[0].isVisible()), 8000) && await btn(p, 'Rectángulo').isVisible())
  const before = await a.main(() => globalThis.__app.captures.list({ limit: 50 }).length)
  await btn(p, 'Abrir Completa').click(); const full = await a.page('full')
  ok('Abrir Completa cierra la captura sin entregar nada', await until(async () => !(await a.active())) && await until(() => a.main(() => globalThis.__app.full.window()?.isVisible())) && await a.main(() => globalThis.__app.captures.list({ limit: 50 }).length) === before && Boolean(full))
  await sleep(200); await a.start(); await p.keyboard.press('Control+e'); ok('Ctrl+E hace lo mismo antes de elegir', await until(async () => !(await a.active())))
  await a.main(({ shell }) => { shell.openExternal = async () => { throw new Error('No hay un navegador para abrir esa dirección.') } })
  await sleep(200); await a.start({ intent: 'text' }); await p.mouse.click(css(1450), css(400)); await btn(p, 'Abrir recortito.test').click({ timeout: 40000 }); await btn(p, 'Abrir en el navegador').click()
  ok('si el enlace no abre, avisa aunque la capa ya no esté', await until(() => a.main(() => globalThis.__app.toast.current()?.detail?.includes('No hay un navegador'))))
  for (let i; (i = a.errors.findIndex(e => e.includes('No hay un navegador'))) >= 0;) a.errors.splice(i, 1)
})

await group('dos monitores', { screen: '1920x1200@1.25,1600x1000@1.25' }, async a => {
  await a.start(); const all = a.pages('overlay'), sizes = await Promise.all(all.map(p => p.evaluate(() => innerWidth)))
  const one = all[sizes.indexOf(1536)], two = all[sizes.indexOf(1280)], bar = p => p.getByRole('toolbar', { name: 'Captura' }).count()
  ok('una sola barra', await bar(one) === 1 && await bar(two) === 0)
  await one.keyboard.press('v'); await two.mouse.move(css(900), css(500))
  ok('el modo vale en los dos', await until(async () => /Segundo monitor/.test(await two.locator('.name').innerText({ timeout: 1000 }))))
  await one.keyboard.press('r'); await sleep(50); await two.mouse.move(css(100), css(700)); await two.mouse.down(); await two.mouse.move(css(400), css(900), { steps: 3 })
  ok('arrastrar en uno esconde la barra del otro', await until(async () => await bar(one) === 0)); await two.mouse.up()
  await btn(two, 'Copiar').waitFor(); ok('mientras se edita en uno, el otro espera', await bar(one) === 0)
  await two.keyboard.press('f'); await drag(two, 150, 750, 300, 850); await sleep(50); await drag(one, 100, 100, 400, 400)
  ok('con algo dibujado no se empieza en otro', await btn(two, 'Copiar').isVisible() && await btn(one, 'Copiar').count() === 0)
  await one.keyboard.press('Escape'); ok('Esc en el otro no se lleva lo dibujado: avisa donde está', await until(async () => /Se va a perder/.test(await two.locator('.notice').innerText({ timeout: 500 }).catch(() => ''))) && await a.active() && await btn(two, 'Copiar').isVisible())
  await one.keyboard.press('Enter'); await sleep(100); ok('ni Enter empieza otra ahí', await btn(two, 'Copiar').isVisible() && await btn(one, 'Copiar').count() === 0)
  await two.keyboard.press('Control+z'); await sleep(50); await drag(one, 100, 100, 400, 400); await btn(one, 'Copiar').waitFor()
  ok('sin dibujos, sí', await btn(two, 'Copiar').count() === 0)
  await one.keyboard.press('Escape'); await drag(two, 100, 700, 400, 900); await btn(two, 'Copiar').waitFor(); await two.keyboard.press('Enter'); await copied(a)
  ok('la región queda en coordenadas del escritorio', await a.main(() => JSON.stringify(globalThis.__app.state.get().lastRegion)) === '{"x":2020,"y":700,"w":301,"h":201}')
  await reset(a); await sleep(150); await a.start(); await btn(one, 'Rectángulo').click(); await sleep(200); await one.screenshot({ path: `${tmp}/modos-dos.png` })
  await one.getByRole('menuitem', { name: 'Última región' }).click(); await btn(two, 'Copiar').waitFor()
  ok('última región en el otro monitor', await label(two) === '301 × 201'); await two.keyboard.press('Escape')
  await until(async () => await bar(one) === 1); await one.keyboard.press('p'); await btn(one, 'Copiar').waitFor(); await sleep(250); await one.screenshot({ path: `${tmp}/todos.png` })
  ok('pantalla completa junta los dos', await label(one) === '3520 × 1200')
  await until(() => btn(one, 'Flecha').isEnabled()); await one.keyboard.press('c'); await one.keyboard.press('f'); const h = await one.locator('.holder').boundingBox()
  await one.mouse.move(h.x + 100, h.y + 100); await one.mouse.down(); await one.mouse.move(h.x + 300, h.y + 200, { steps: 4 }); await one.mouse.up(); await one.screenshot({ path: `${tmp}/todos-flecha.png` })
  await one.keyboard.press('Enter'); await copied(a); ok('y se copia entera', (await a.last()).image.width === 3520)
  await reset(a); await sleep(150); await a.start({ mode: 'window' }); await one.mouse.move(css(1800), css(200)); await one.mouse.click(css(1800), css(200)); await btn(one, 'Copiar').waitFor(); await sleep(250); await one.screenshot({ path: `${tmp}/cruza.png` })
  await one.keyboard.press('Enter'); await copied(a); ok('una ventana entre dos monitores sale entera', (await a.last()).image.width === 640)
  await reset(a); await sleep(150); await a.start({ mode: 'monitor' }); await two.mouse.move(css(300), css(300)); await sleep(50); await two.mouse.click(css(300), css(300)); await btn(two, 'Copiar').waitFor(); await two.keyboard.press('Enter'); await copied(a)
  ok('Monitor toma el que se señala', (await a.last()).image.width === 1600)
})

await group('opciones de la lupa', { settings: { capture: { crosshair: true, magnifier: false } } }, async a => {
  const p = await a.page('overlay'); await a.start(); await p.mouse.move(css(1200), css(800)); await sleep(100)
  ok('sin lupa si está apagada', await p.locator('.loupe').count() === 0)
  const lit = await p.evaluate(() => { const c = document.querySelector('#shade'), { data } = c.getContext('2d').getImageData(0, 0, c.width, c.height), at = (x, y) => data[(y * c.width + x) * 4 + 3] * 1000 + data[(y * c.width + x) * 4]; return [at(1200, 1100) !== at(1100, 1100), at(300, 800) !== at(300, 700)] })
  ok('con líneas de lado a lado', lit.every(Boolean)); await p.screenshot({ path: `${tmp}/lineas.png` })
  await a.main(() => globalThis.__app.settings.set({ capture: { magnifier: true } })); await until(() => p.locator('.loupe').count())
  ok('prenderla vale al instante', await p.locator('.loupe').count() === 1)
  for (const [x, y] of [[1919, 1199], [0, 1199], [1919, 0], [0, 0]]) { await p.mouse.move(css(x), css(y)); await sleep(60); const b = await p.locator('.loupe').boundingBox(); if (b.x < 0 || b.y < 0 || b.x + b.width > 1536 || b.y + b.height > 960) ok(`lupa adentro en ${x}, ${y}`, false, b) }
  await a.cancel()
})

await group('fijadas', {}, async a => {
  const add = (w, h) => a.main((_, [w, h]) => {
    const data = new Uint8ClampedArray(w * h * 4)
    for (let i = 0, y = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) { const dark = (x + y) % 2; data[i] = dark ? 40 : 235; data[i + 1] = x * 255 / w; data[i + 2] = y * 255 / h; data[i + 3] = 255 }
    globalThis.__app.pins.add({ width: w, height: h, data }, 1.25)
  }, [w, h])
  const win = (fn, arg) => a.main(({ BrowserWindow }, [src, arg]) => new Function('w', 'arg', `return (${src})(w, arg)`)(BrowserWindow.getAllWindows().filter(w => w.webContents.getURL().includes('/pin/')).at(-1), arg), [String(fn), arg])
  await add(603, 401); const p = await a.page('pin'); await p.waitForFunction(() => document.querySelector('canvas')?.width > 1)
  await sleep(300)
  // Por debajo de la sombra de los controles. Contra lo que se ve de verdad, no contra el canvas: un tablero de un píxel delata cualquier estiramiento
  const seen = (await p.screenshot()).toString('base64')
  const exact = await a.main(({ nativeImage }, png) => { const img = nativeImage.createFromBuffer(Buffer.from(png, 'base64')), { width: w } = img.getSize(), d = img.toBitmap(); let bad = 0; for (let y = 72; y < 399; y++) for (let x = 2; x < 601; x++) if (d[(y * w + x) * 4 + 2] !== ((x + y) % 2 ? 40 : 235)) bad++; return [w, bad] }, seen); ok('uno a uno con la pantalla', exact[1] === 0, exact)
  await p.mouse.move(200, 200); await until(() => p.locator('.corner.shown').count()); await sleep(200); await p.screenshot({ path: `${tmp}/fijada.png` })
  ok('los controles aparecen al pasar', await p.locator('.corner.shown').count() === 1)
  await p.mouse.wheel(0, -100); await sleep(200); ok('la rueda acerca', Math.abs((await win(w => w.getBounds())).width - 603 * 1.1 / 1.25) < 8, await win(w => w.getBounds()))
  ok('y dice cuánto', await p.locator('.note').innerText() === '110 %')
  await p.keyboard.down('Control'); await p.mouse.wheel(0, 100); await p.mouse.wheel(0, 100); await p.keyboard.up('Control'); await sleep(200)
  ok('Ctrl y rueda cambia la opacidad', Math.abs(await win(w => w.getOpacity()) - .8) < .01, await win(w => w.getOpacity()))
  await p.keyboard.press('0'); await sleep(200); ok('0 vuelve al tamaño original', Math.abs((await win(w => w.getBounds())).width - 483) < 6)
  await p.keyboard.press('Control+c'); await until(async () => (await a.last()).image); ok('Ctrl+C copia la imagen original', (await a.last()).image.width === 603)
  // El menú es del sistema: se reemplaza lo que lo muestra para que no aparezca en el escritorio real, y se elige desde main
  await a.main(({ Menu }) => { Menu.prototype.popup = function () { globalThis.test.menu = this } })
  const pick = (...path) => a.main((_, path) => { let items = globalThis.test.menu.items, it; for (const l of path) { it = items.find(i => i.label === l); items = it.submenu?.items } it.click() }, path)
  await p.mouse.click(100, 60, { button: 'right' }); await until(() => a.main(() => Boolean(globalThis.test.menu)))
  ok('el menú tiene todo', await a.main(() => globalThis.test.menu.items.map(i => i.label).filter(Boolean).join()) === 'Copiar,Acercar,Alejar,Tamaño original,Opacidad,Cerrar')
  await pick('Opacidad', '40 %'); await sleep(150); ok('el menú cambia la opacidad y la ventana se entera', Math.abs(await win(w => w.getOpacity()) - .4) < .01 && await p.locator('.note').innerText() === 'Opacidad 40 %')
  await pick('Acercar'); await sleep(150); ok('y el zoom', /121 %/.test(await p.locator('.note').innerText())); await p.keyboard.press('0'); await sleep(200)
  // El puntero lo pone la prueba: la ventana sigue a uno inventado, fuera de la pantalla
  const point = (x, y) => a.main(({ screen }, c) => { screen.getCursorScreenPoint = () => c }, { x, y })
  const before = await win(w => w.getBounds())
  await point(before.x + 150, before.y + 150)
  await p.mouse.move(150, 150); await p.mouse.down(); await p.mouse.move(152, 151); await point(before.x + 152, before.y + 151); await sleep(100); const still = await win(w => w.getBounds())
  await p.mouse.move(158, 158); await sleep(60); const wide = new Set()
  for (let i = 1; i <= 40; i++) { await point(before.x + 152 + i * 3, before.y + 151 + i * 2); await sleep(12); const b = await win(w => w.getBounds()); wide.add(`${b.width}x${b.height}`) }
  await p.mouse.up(); await sleep(100); const after = await win(w => w.getBounds()); await point(0, 0); await sleep(60); const free = await win(w => w.getBounds())
  ok('un temblor no la mueve', still.x === before.x && still.y === before.y)
  ok('arrastrar la lleva con el puntero', Math.abs(after.x - before.x - 120) <= 4 && Math.abs(after.y - before.y - 80) <= 4, [before, after])
  ok('sin cambiarle nunca el tamaño', wide.size === 1 && wide.has(`${before.width}x${before.height}`), [...wide])
  ok('al soltar deja de seguirlo', free.x === after.x && free.y === after.y)
  await p.mouse.dblclick(150, 150); ok('doble clic la cierra', await until(() => a.pages('pin').length === 0))
  for (const [w, h] of [[200, 120], [70, 60], [30, 20], [300, 40]]) { await add(w, h); const q = await a.page('pin'); await q.waitForFunction(() => document.querySelector('canvas')?.width > 1); await q.mouse.move(8, 8); await sleep(300); await q.screenshot({ path: `${tmp}/fijada-${w}x${h}.png` }); await q.keyboard.press('Escape').catch(() => {}); if (!await until(() => a.pages('pin').length === 0)) ok(`Esc cierra la de ${w} × ${h}`, false) }
  await a.main(() => {
    const w = 300, h = 200, data = new Uint8ClampedArray(w * h * 4)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (((x - 150) / 150) ** 2 + ((y - 100) / 100) ** 2 < 1) data.set([20, 20, 20, 255], (y * w + x) * 4)
    globalThis.__app.pins.add({ width: w, height: h, data }, 1.25)
  })
  const free2 = await a.page('pin'); await free2.waitForFunction(() => document.querySelector('canvas')?.width > 1); await sleep(300)
  const corner = await a.main(({ nativeImage }, png) => [...nativeImage.createFromBuffer(Buffer.from(png, 'base64')).toBitmap().subarray(5 * 300 * 4 + 20, 5 * 300 * 4 + 23)].join(), (await free2.screenshot({ path: `${tmp}/fijada-libre.png` })).toString('base64'))
  ok('una forma libre fijada se ve sobre blanco, no sobre el color de la ventana', corner === '255,255,255', corner)
  await free2.keyboard.press('Escape').catch(() => {}); await until(() => a.pages('pin').length === 0)
  await add(3000, 2000); const big = await a.page('pin'); await big.waitForFunction(() => document.querySelector('canvas')?.width > 1); await big.mouse.move(100, 100); await big.keyboard.press('+'); await big.keyboard.press('-'); await sleep(200)
  ok('una más grande que la pantalla entra reducida', (await win(w => w.getBounds())).height <= 960); await btn(big, 'Cerrar').click(); ok('el botón la cierra', await until(() => a.pages('pin').length === 0))
})

for (const theme of ['dark', 'light']) await group(`avisos ${theme}`, { theme }, async a => {
  const thumb = await a.main(({ nativeImage }) => nativeImage.createFromBitmap(Buffer.alloc(80 * 60 * 4, 0xc0), { width: 80, height: 60 }).toDataURL())
  const show = (name, d) => a.main((_, d) => globalThis.__app.toast.show(d), { id: null, kind: 'ok', ...d }).then(async () => { const t = await a.page('toast'); await t.getByRole('heading', { name: d.title }).waitFor(); await sleep(300); await t.screenshot({ path: `${tmp}/aviso-${theme}-${name}.png` }); const cut = await t.evaluate(() => { const m = document.querySelector('main'); return m.scrollHeight > innerHeight || m.scrollWidth > innerWidth || [...document.querySelectorAll('button')].some(b => { const r = b.getBoundingClientRect(); return r.right > innerWidth || r.bottom > innerHeight }) }); ok(`${name} entra en el aviso`, !cut); return t })
  const path = join(a.ud, 'Captura 2026-12-27 03.30.13.png'); writeFileSync(path, '')
  await show('copiada', { id: 'x', title: 'Captura copiada', thumb })
  await show('progreso', { kind: 'progress', title: 'Subiendo la captura', detail: 'catbox.moe' })
  await show('error', { kind: 'error', title: 'No se pudo subir la captura', detail: 'El servidor tardó demasiado en contestar. Revisá la conexión y probá de nuevo, o elegí otro servicio en Configuración.' })
  const tall = { kind: 'error', title: 'La captura se copió, pero no se pudo guardar', detail: 'No hay permiso para escribir en C:\\Users\\Ejemplo\\Imágenes\\Capturas de pantalla. Elegí otra carpeta en Configuración, o revisá que la unidad siga conectada.', id: 'x', thumb }
  let e = await show('error-largo', tall); ok('un error largo se lee entero, con su botón', await e.locator('p').evaluate(p => p.scrollHeight <= p.clientHeight) && await btn(e, 'Editar').isVisible())
  const box = await a.main(({ screen }) => { const b = globalThis.__app.kit.all('toast')[0].getContentBounds(), w = screen.getPrimaryDisplay().workArea; return [b.width, w.x + w.width - (b.x + 10000 + b.width), w.y + w.height - (b.y + b.height)] })
  ok('y crece hacia arriba, sin ensancharse ni moverse de la esquina', Math.abs(box[0] - 380) <= 2 && Math.abs(box[1] - 12) <= 3 && Math.abs(box[2] - 12) <= 3, box)
  e = await show('borrado', { title: 'Enlace copiado', detail: 'El historial no la guardó. Copiá ahora el enlace para borrarla del servicio: después no queda en ningún lado.', url: 'https://ejemplo.test/a.png', deleteUrl: 'https://ejemplo.test/borrar/a', thumb })
  await btn(e, 'Copiar enlace de borrado').click(); ok('se puede copiar el enlace de borrado', await until(async () => (await a.last()).text === 'https://ejemplo.test/borrar/a'))
  let t = await show('todo', { id: 'x', title: 'Captura guardada y enlace copiado', detail: path, path, url: 'https://ejemplo.test/a.png', thumb })
  await btn(t, 'Abrir').click(); await until(async () => (await a.last()).files.length === 1)
  t = await show('otra', { id: 'x', title: 'Captura guardada', detail: path, path, thumb }); await btn(t, 'Carpeta').click(); await until(async () => (await a.last()).files.length === 2)
  ok('Abrir y Carpeta llegan al archivo', (await a.last()).files.join() === `abrir ${path},carpeta ${path}`, (await a.last()).files)
  t = await show('enlace', { title: 'Enlace copiado', detail: 'https://ejemplo.test/a.png', url: 'https://ejemplo.test/a.png', thumb }); await btn(t, 'Copiar enlace').click()
  ok('Copiar enlace lo copia y lo dice', await btn(t, 'Copiado').isVisible() && (await a.last()).text === 'https://ejemplo.test/a.png')
  await btn(t, 'Cerrar').click(); ok('se cierra', await until(() => a.main(() => globalThis.__app.toast.current() === null)))
})

console.log(failed ? `\n${failed} fallas` : '\nTodo bien')
process.exit(failed ? 1 : 0)
