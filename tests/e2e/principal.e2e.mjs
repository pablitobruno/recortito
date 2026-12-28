// Recorrido completo del proceso principal con pantalla sintética y ventanas fuera de la pantalla.
// Las páginas son las mínimas de tests/main-core/harness/pages. Uso: node tests/e2e/principal.e2e.mjs <carpeta out> <carpeta temporal>
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import electronPath from 'electron'
import { _electron } from 'playwright-core'

const [, , out, tmp] = process.argv
mkdirSync(tmp, { recursive: true })
let failed = 0
const ok = (name, cond, extra) => { if (!cond) failed++; console.log(`${cond ? 'ok   ' : 'FALLA'} ${name}${extra === undefined ? '' : `  ${typeof extra === 'string' ? extra : JSON.stringify(extra)}`}`) }
const sleep = ms => new Promise(r => setTimeout(r, ms))
async function until(fn, ms = 4000) { const t = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t > ms) return v; await sleep(25) } }

async function launch(fake, settings = {}, ud = mkdtempSync(join(tmp, 'ud-'))) {
  const files = join(ud, 'capturas')
  writeFileSync(join(ud, 'settings.json'), JSON.stringify({ v: 1, output: { folder: files, template: 'Captura {fecha} {hora}' }, direct: ['save'], ...settings }))
  const env = { ...process.env, RECORTITO_USERDATA: ud, RECORTITO_FAKE_SCREEN: fake, RECORTITO_OFFSCREEN: '1' }
  delete env.ELECTRON_RUN_AS_NODE
  const app = await _electron.launch({ executablePath: electronPath, args: [resolve(out, 'main/index.js'), '--force-device-scale-factor=1.25'], env })
  const errors = []
  app.process().stderr.on('data', d => { const s = String(d); if (/Error|error/.test(s)) errors.push(s.trim().slice(0, 300)) })
  await until(() => app.evaluate(() => Boolean(globalThis.__app)))
  const main = (fn, arg) => app.evaluate(fn, arg)
  const page = async role => until(() => app.windows().find(w => w.url().includes(`/${role}/`)))
  const ready = () => main(async ({ BrowserWindow }) => {
    const t = Date.now()
    while (Date.now() - t < 5000 && !globalThis.__app.kit.all('overlay').every(w => !w.webContents.isLoading())) await new Promise(r => setTimeout(r, 20))
    await new Promise(r => setTimeout(r, 200))
    return BrowserWindow.getAllWindows().length
  })
  await ready()
  return { app, main, page, ud, files, env, errors }
}
const start = (main, req) => main(async (_, r) => { const t = performance.now(); await globalThis.__app.session.start(r); return performance.now() - t }, req)
const active = main => main(() => globalThis.__app.session.active())
const overlays = main => main(() => globalThis.__app.kit.all('overlay').map(w => ({ visible: w.isVisible(), focused: w.isFocused(), b: w.getBounds(), opacity: w.getOpacity() })))

{
  console.log('\n— un monitor')
  const { app, main, page, files, env, errors } = await launch('1920x1200@1.25')
  const screen = { b: { width: 1536, height: 960 }, w: 1920, h: 1200, n: 1 }
  // La ventana de prueba toma la escala del monitor real más cercano, y Windows redondea
  const near = (a, b) => Math.abs(a - b) <= 2
  const full = await page('full')
  ok('primer inicio abre Completa en Captura', (await until(() => full.evaluate(() => window.seen['full:go'][0])))?.section === 'capture')
  ok('Completa fuera de la pantalla y sin foco', await main(() => { const w = globalThis.__app.full.window(); return w.isVisible() && !w.isFocused() && w.getBounds().x < -5000 }))
  let o = await overlays(main)
  ok('una capa por monitor, oculta y del tamaño exacto', o.length === screen.n && !o[0].visible && near(o[0].b.width, screen.b.width) && near(o[0].b.height, screen.b.height), o[0])

  const times = []
  const ov = await page('overlay')
  for (let i = 0; i < 8; i++) {
    times.push(await start(main, { intent: 'lite', mode: 'region' }))
    if (i < 7) { await ov.evaluate(() => window.bridge.call('overlay:cancel', window.last.session)); await sleep(150) }
  }
  times.sort((a, b) => a - b)
  ok('inicio a visible', times[4] < 250, `mediana ${times[4].toFixed(0)} ms, máx ${times[7].toFixed(0)} ms`)
  o = await overlays(main)
  ok('la capa se muestra opaca', o[0].visible && o[0].opacity === 1, o[0])
  const begin = await ov.evaluate(() => { const { frame, windows, cursor, ...rest } = window.last; let opaque = true; for (let i = 3; i < frame.data.length; i += 4) if (frame.data[i] !== 255) opaque = false; return { ...rest, w: frame.width, h: frame.height, bytes: frame.data.length, own: frame.data.buffer.byteLength, opaque, windows: windows.length, cursor: cursor && [cursor.width, cursor.height, cursor.x, cursor.y] } })
  ok('cuadro en píxeles físicos y opaco', begin.w === screen.w && begin.h === screen.h && begin.bytes === screen.w * screen.h * 4 && begin.opaque, begin)
  ok('ventana tapada se captura entera', await ov.evaluate(async () => { const w = window.last.windows.find(x => x.id === '104'), p = await window.bridge.call('overlay:grab-window', window.last.session, '104'); return p && p.width === w.bounds.w && p.height === w.bounds.h }))
  ok('ventana protegida o ajena a la lista da null', await ov.evaluate(async () => (await window.bridge.call('overlay:grab-window', window.last.session, '105')) === null && (await window.bridge.call('overlay:grab-window', window.last.session, '1')) === null))
  ok('segunda llamada ignorada', (await start(main, { intent: 'lite', mode: 'region' })) < 5)

  const results = await ov.evaluate(async () => {
    const { frame, session, scaleFactor } = window.last, w = 300, h = 200, X = 150, Y = 160, data = new Uint8Array(w * h * 4)
    for (let y = 0; y < h; y++) data.set(frame.data.subarray(((Y + y) * frame.width + X) * 4, ((Y + y) * frame.width + X + w) * 4), y * w * 4)
    const doc = { v: 1, crop: { x: 0, y: 0, w, h }, turns: 0, scale: 1, objs: [] }
    return window.bridge.call('overlay:finish', session, { base: { width: w, height: h, data }, doc, flat: null, meta: { mode: 'region', app: 'Notas', title: 'Notas', scaleFactor, region: { x: X, y: Y, w, h } } }, ['save', 'pin', 'edit'])
  })
  ok('entrega guarda, fija y abre', results.length === 3 && results.every(r => r.ok), results)
  ok('archivo en disco', readdirSync(files).length === 1)
  await sleep(250)
  o = await overlays(main)
  ok('capa oculta y sin imagen', !o[0].visible && await ov.evaluate(() => document.querySelector('canvas').width === 1), o[0])
  ok('Completa recibe la captura en el editor', (await until(() => full.evaluate(() => window.seen['full:go'].find(g => g.section === 'editor'))))?.captureId?.length > 5)
  const pin = await page('pin')
  await until(() => pin.evaluate(() => Boolean(window.pin)))
  const pinInfo = await main(() => { const w = globalThis.__app.kit.all('pin')[0]; return { b: w.getBounds(), top: w.isAlwaysOnTop(), v: w.isVisible() } })
  // La posición exacta depende del monitor real más cercano: la mide monitores-reales.mjs
  ok('fijada en su lugar, un píxel por píxel', near(pinInfo.b.width, Math.ceil(300 / begin.scaleFactor)) && near(pinInfo.b.x, -10000 + Math.round(150 / begin.scaleFactor)) && pinInfo.top && pinInfo.v, pinInfo)
  await pin.evaluate(() => window.bridge.call('pin:zoom', 2))
  await pin.evaluate(() => window.bridge.call('pin:opacity', .5))
  ok('zoom y opacidad', await main((_, s) => { const w = globalThis.__app.kit.all('pin')[0]; return Math.abs(w.getBounds().width - Math.ceil(600 / s)) <= 2 && Math.abs(w.getOpacity() - .5) < .01 }, begin.scaleFactor))
  await pin.evaluate(() => void window.bridge.call('pin:close')).catch(() => {}) // la ventana se cierra antes de contestar
  ok('se cierra', await until(() => main(() => globalThis.__app.kit.all('pin').length === 0)))

  console.log('\n— capturas directas y atajos')
  const press = k => main((_, key) => globalThis.__app.registrar.press(key), k)
  ok('atajo directo de pantalla completa', await press('Super+Alt+V') && await until(() => readdirSync(files).length === 2))
  await main(() => globalThis.__app.session.start({ intent: 'direct', mode: 'last-region' }))
  ok('última región', await until(() => readdirSync(files).length === 3))
  const sizes = await main(() => globalThis.__app.captures.list({ limit: 2 }).map(i => [i.width, i.height]))
  ok('medidas de la última región y de la pantalla', JSON.stringify(sizes) === JSON.stringify([[300, 200], [screen.w, screen.h]]), sizes)
  await main(() => globalThis.__app.session.start({ intent: 'direct', mode: 'window' }))
  ok('ventana activa', await until(() => readdirSync(files).length === 4))
  ok('nunca se mostró la capa', !(await overlays(main))[0].visible)
  await main(() => globalThis.__app.session.start({ intent: 'direct', mode: 'region' }))
  ok('región directa muestra la capa sin barra', await ov.evaluate(() => window.last.intent === 'direct' && window.last.mode === 'region'))
  await ov.evaluate(() => window.bridge.call('overlay:restart', window.last.session, { intent: 'lite', mode: 'window' }))
  ok('reinicio con otro modo', await active(main) && await ov.evaluate(() => window.last.mode === 'window' && window.last.intent === 'lite'))
  ok('atajo de Completa cierra la captura', await press('Super+Alt+C') && !(await active(main)))
  const st = await full.evaluate(() => window.bridge.call('hotkeys:status'))
  ok('estados de los atajos', st.filter(s => s.state === 'ok').length === 4 && st.filter(s => s.state === 'off').length === 4)
  ok('duplicado e inválido no se guardan', await full.evaluate(async () => (await window.bridge.call('hotkeys:set', 'text', 'Super+Alt+X')).state === 'duplicate' && (await window.bridge.call('settings:get')).hotkeys.text === null))
  for (const theme of ['dark', 'light']) await main((_, t) => { globalThis.__app.settings.set({ ui: { theme: t } }); return new Promise(r => setTimeout(r, 400)) }, theme)
  ok('el tema llega a las páginas', await until(() => full.evaluate(() => window.seen.look.at(-1)?.theme === 'light' && window.seen.settings.at(-1)?.ui.theme === 'light')))

  const fromFull = full.evaluate(() => window.bridge.call('capture:start', { intent: 'lite', mode: 'region' }))
  await fromFull
  ok('desde Completa: se oculta para la foto', await active(main) && !(await main(() => globalThis.__app.full.window().isVisible())))
  await ov.evaluate(() => window.bridge.call('overlay:cancel', window.last.session))
  ok('y vuelve al cancelar', await until(() => main(() => globalThis.__app.full.window().isVisible())))

  // Diálogo y portapapeles reemplazados: la prueba no toca los del usuario
  const png = join(tmp, 'prueba.png')
  await main(({ nativeImage, dialog, clipboard }, file) => {
    const px = Buffer.from([30, 20, 200, 255, 0, 255, 0, 255, 255, 0, 0, 255, 9, 9, 9, 255]) // BGRA
    const data = nativeImage.createFromBitmap(px, { width: 2, height: 2 }).toPNG()
    process.getBuiltinModule('fs').writeFileSync(file, data)
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
    clipboard.read = async () => [{ types: ['image/png'], getType: async () => new Blob([data]) }]
  }, png)
  for (const channel of ['capture:open-file', 'capture:from-clipboard']) {
    const got = await full.evaluate(async c => { const r = await window.bridge.call(c), f = await window.bridge.call('capture:get', r.id); return [r.width, r.height, ...f.base.data.slice(0, 8)] }, channel)
    ok(`${channel} conserva los colores`, JSON.stringify(got) === '[2,2,200,20,30,255,0,255,0,255]', got)
  }

  console.log('\n— cuenta regresiva')
  const t0 = Date.now(), counting = start(main, { intent: 'lite', mode: 'region', delay: 1 })
  await sleep(500)
  ok('visible, sin foco', await main(() => { const w = globalThis.__app.kit.all('countdown')[0]; return w.isVisible() && !w.isFocused() }))
  await counting
  ok('capturó al terminar y la cuenta se fue', await active(main) && await main(() => globalThis.__app.kit.all('countdown').length === 0), `${Date.now() - t0} ms`)
  await main(() => globalThis.__app.session.cancel())
  const c2 = start(main, { intent: 'lite', mode: 'region', delay: 10 })
  await sleep(400)
  await press('Escape')
  await c2
  ok('Esc cancela', !(await active(main)) && !(await press('Escape')))

  console.log('\n— aviso')
  const toast = await page('toast')
  await main(() => globalThis.__app.shell.toast({ id: null, kind: 'ok', title: 'Prueba' }))
  await until(() => main(() => globalThis.__app.kit.all('toast')[0].isVisible()))
  const tb = await main(({ screen }) => { const w = globalThis.__app.kit.all('toast')[0], b = w.getBounds(), a = screen.getPrimaryDisplay().workArea; return { right: a.x + a.width - (b.x + 10000 + b.width), bottom: a.y + a.height - (b.y + b.height), focusable: w.isFocusable() } })
  ok('abajo a la derecha, sin foco', Math.abs(tb.right - 12) <= 3 && Math.abs(tb.bottom - 12) <= 3 && !tb.focusable, tb)
  await toast.evaluate(() => window.bridge.call('toast:hold', true))
  await sleep(6500)
  ok('no se cierra con el puntero encima', await main(() => globalThis.__app.kit.all('toast')[0].isVisible()))
  await toast.evaluate(() => window.bridge.call('toast:hold', false))
  ok('se cierra solo después', await until(() => main(() => !globalThis.__app.kit.all('toast')[0].isVisible()), 4000))
  await main(() => globalThis.__app.shell.toast({ id: null, kind: 'progress', title: 'Subiendo…' }))
  await sleep(6500)
  ok('el progreso no se cierra solo', await main(() => globalThis.__app.kit.all('toast')[0].isVisible()))
  await main(() => globalThis.__app.toast.close())

  console.log('\n— encierro de las páginas')
  const rejects = (p, fn, arg) => p.evaluate(fn, arg).then(() => '', e => e.message.split('\n')[0])
  ok('canal de otra ventana', /no puede usar pin:get/.test(await rejects(full, () => window.bridge.call('pin:get'))))
  ok('canal inexistente', /no permitido/.test(await rejects(full, () => window.bridge.call('fs:read'))))
  ok('argumento inválido', /Dato inválido/.test(await rejects(full, () => window.bridge.call('capture:start', { intent: 'x', mode: 'region' }))))
  ok('enlace no web', /no se puede abrir/.test(await rejects(full, () => window.bridge.call('app:open-external', 'file:///c:/windows'))))
  ok('sin Node ni eval', await full.evaluate(() => window.evalBlocked && window.inlineBlocked && typeof window.require === 'undefined' && typeof process === 'undefined'))
  ok('sin red', /Failed to fetch|NetworkError/.test(await rejects(full, () => fetch('https://example.com'))))
  ok('sin ventanas nuevas', await full.evaluate(() => window.open('https://example.com') === null))
  await full.evaluate(() => { location.href = 'https://example.com' })
  await sleep(300)
  ok('sin navegación', full.url().startsWith('app://recortito/full/'))
  ok('sin salir de la carpeta', await full.evaluate(async () => (await fetch('/..%2fmain/index.js')).status === 404))
  ok('sin permisos del navegador', await full.evaluate(async () => (await navigator.permissions.query({ name: 'notifications' })).state !== 'granted'))

  console.log('\n— capa que falla')
  await ov.evaluate(() => { window.deaf = true })
  const slow = await start(main, { intent: 'lite', mode: 'region' })
  ok('no pintó: se cierra a los 5 s y avisa', !(await active(main)) && slow > 4500 && slow < 6000 && (await main(() => globalThis.__app.toast.current()))?.kind === 'error', `${slow.toFixed(0)} ms`)
  await sleep(1200)
  let next = await page('overlay')
  ok('capa nueva lista', next !== ov && (await start(main, { intent: 'lite', mode: 'region' })) < 2000 && await active(main))
  await main(() => globalThis.__app.kit.all('overlay')[0].webContents.forcefullyCrashRenderer())
  ok('proceso caído: se cierra sola', await until(async () => !(await active(main))))
  await sleep(1500)
  next = await until(() => app.windows().filter(w => w.url().includes('/overlay/')).at(-1))
  await start(main, { intent: 'lite', mode: 'region' })
  ok('vuelve a funcionar', await active(main))
  // sendInputEvent recorre el mismo camino que el teclado, pero solo dentro de esta ventana; las teclas de Playwright saltean main
  const esc = () => main(() => { const w = globalThis.__app.kit.all('overlay')[0].webContents; for (const type of ['keyDown', 'keyUp']) w.sendInputEvent({ type, keyCode: 'Escape' }) })
  await esc()
  await esc()
  ok('un Esc que la página ignora no cierra', await active(main))
  await esc()
  ok('tres Esc cierran aunque la página no responda', await until(async () => !(await active(main))))
  await sleep(200)
  await start(main, { intent: 'lite', mode: 'region' })
  next.evaluate(() => { for (;;); }).catch(() => {})
  const t1 = Date.now()
  ok('página colgada: se cierra sola', await until(async () => !(await active(main)), 25000), `${Date.now() - t1} ms`)
  await sleep(1500)
  await start(main, { intent: 'lite', mode: 'region' })
  ok('la colgada se reemplaza y la siguiente funciona', await active(main))
  await main(() => globalThis.__app.session.cancel())
  await sleep(200)
  ok('y no queda ninguna capa a la vista', (await overlays(main)).every(x => !x.visible || x.opacity === 0))

  console.log('\n— ciclo de vida')
  await main(() => globalThis.__app.full.window().close())
  ok('cerrar Completa la oculta', await main(() => !globalThis.__app.full.window().isVisible()))
  const second = spawn(electronPath, [resolve(out, 'main/index.js')], { env, stdio: 'ignore' })
  const code = await new Promise(r => second.on('exit', r))
  ok('segunda instancia se cierra y abre Completa', code === 0 && await until(() => main(() => globalThis.__app.full.window().isVisible())), code)
  const closed = new Promise(r => app.process().on('exit', r))
  await main(() => { setTimeout(() => globalThis.__app.quit(), 0) })
  ok('sale limpia', await Promise.race([closed, sleep(8000).then(() => 'colgada')]) === 0, await Promise.race([closed, 'sigue abierta']))
  if (errors.length) console.log('stderr:', errors)
}

{
  console.log('\n— dos monitores inventados con distinta escala')
  const { app, main, errors } = await launch('1920x1200@1.25,2560x1440@1', { welcomed: true })
  await start(main, { intent: 'lite', mode: 'region' })
  const pages = app.windows().filter(w => w.url().includes('/overlay/'))
  const seen = await Promise.all(pages.map(p => p.evaluate(() => ({ b: window.last.bounds, s: window.last.scaleFactor, w: window.last.frame.width, a: window.last.active, n: window.last.monitors, bridge: window.last.windows.find(w => w.id === '201')?.bounds, id: window.last.displayId }))))
  seen.sort((a, b) => a.id - b.id)
  ok('una capa por monitor, cada una con lo suyo', seen.length === 2 && seen[0].w === 1920 && seen[1].w === 2560 && seen[1].b.x === 1920 && seen[0].a && !seen[1].a, seen)
  ok('ventana que cruza, relativa a cada uno', seen[0].bridge.x === 1620 && seen[1].bridge.x === -300)
  ok('las dos visibles', (await overlays(main)).every(o => o.visible))
  const all = await pages[0].evaluate(async () => { const p = await window.bridge.call('overlay:all-monitors', window.last.session, true); return [p.width, p.height, p.data.length] })
  ok('todos los monitores juntos', all[0] === 4480 && all[1] === 1440 && all[2] === 4480 * 1440 * 4, all)
  await main(() => globalThis.__app.session.cancel())
  await app.close()
  if (errors.length) console.log('stderr:', errors)
}
console.log(failed ? `\n${failed} fallas` : '\ntodo bien')
process.exit(failed ? 1 : 0)
