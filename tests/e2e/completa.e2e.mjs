// Recorrido de la interfaz Completa contra el proceso principal real.
// Uso: node tests/e2e/completa.e2e.mjs <carpeta out> <carpeta temporal> [parte]
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join, parse } from 'node:path'
import { launch, seed, sleep, until } from './apoyo/completa.mjs'

const [, , out, tmp, only = ''] = process.argv
let failed = 0
const ok = (name, cond, extra) => { if (!cond) failed++; console.log(`${cond ? 'ok   ' : 'FALLA'} ${name}${extra === undefined || cond ? '' : `  ${JSON.stringify(extra)}`}`) }
const part = async (name, fn) => { if (!name.includes(only)) return; console.log(`\n— ${name}`); try { await fn() } catch (e) { failed++; console.log(`FALLA ${name}: ${e.message.split('\n').slice(0, 6).join(' | ')}`) } }
const foto = join(tmp, 'fotos'); mkdirSync(foto, { recursive: true })
const snap = (page, name) => page.screenshot({ path: join(foto, `${name}.png`) })
const BACK = 'html{background:#f0f3f9}html[data-theme=dark]{background:#202226}'

/** Servidor propio que hace de servicio de imágenes y de almacenamiento S3. */
const got = []
const server = createServer((q, r) => {
  const parts = []
  q.on('data', d => parts.push(d)).on('end', () => {
    got.push({ method: q.method, url: q.url, bytes: Buffer.concat(parts).length, key: q.headers['x-api-key'], auth: q.headers.authorization })
    r.end(q.method === 'PUT' ? '' : JSON.stringify({ link: `http://127.0.0.1:${server.address().port}/i/1.png`, borrar: `http://127.0.0.1:${server.address().port}/borrar/1` }))
  })
})
await new Promise(r => server.listen(0, '127.0.0.1', r))
const base = `http://127.0.0.1:${server.address().port}`

const bar = (page, name) => page.getByRole('toolbar', { name })
const nav = async (page, name) => { await page.locator('nav').getByRole('button', { name: new RegExp(`^${name}`) }).click(); await sleep(150) }
const notice = (page, text) => page.getByText(text).first().waitFor({ timeout: 6000 }).then(() => true, () => false)
const settings = main => main(() => globalThis.__app.settings.get())

await part('bienvenida', async () => {
  const b = await launch(out, tmp, { welcomed: false })
  await b.page.getByText('Comprobá que Win + Alt + X llegue').waitFor()
  await b.page.getByRole('button', { name: 'Comprobar' }).click(); await b.page.getByText('Apretá Win + Alt + X ahora').waitFor()
  await b.main(() => globalThis.__app.registrar.press('Super+Alt+X'))
  ok('los atajos de fábrica quedan registrados y la prueba los reconoce', await notice(b.page, 'Win + Alt + X funciona') && (await b.main(() => globalThis.__app.hotkeys.status())).filter(h => h.state === 'ok').map(h => h.accelerator).sort().join() === ['C', 'V', 'X', 'Z'].map(k => `Super+Alt+${k}`).join())
  await b.quit()
  const a = await launch(out, tmp, { welcomed: false, hotkeys: { lite: 'PrintScreen' } }), { page, main, test } = a
  await page.addStyleTag({ content: BACK }); await a.size(1160, 760); await a.theme('light')
  await page.getByRole('heading', { name: /Te damos la bienvenida/ }).waitFor()
  await snap(page, 'bienvenida')
  await page.getByRole('button', { name: 'Comprobar' }).click()
  await page.getByText('Apretá Impr Pant ahora').waitFor(); await sleep(1300)
  await snap(page, 'bienvenida-esperando')
  await main(() => globalThis.__app.registrar.press('PrintScreen'))
  ok('confirma que la tecla llegó', await notice(page, 'Impr Pant funciona'))
  ok('la prueba no captura nada', !(await main(() => globalThis.__app.session.active())))
  await page.getByRole('button', { name: 'Probar de nuevo' }).click()
  await page.getByText('Impr Pant no llegó').waitFor({ timeout: 13000 })
  ok('si no llega, ofrece reemplazar a Recortes', await page.getByText(/para sus propias capturas/).isVisible())
  await snap(page, 'bienvenida-no-llego')
  await page.getByRole('button', { name: 'Reemplazar a Recortes' }).click()
  await page.getByText('Apretá Impr Pant ahora').waitFor()
  ok('queda activado y la tecla llega por la sustituta', (await settings(main)).replaceWindows && await main(() => globalThis.__app.registrar.press('F19')) && await notice(page, 'Impr Pant funciona'))
  await page.getByRole('button', { name: 'Probar de nuevo' }).click()
  await page.getByText('Impr Pant no llegó').waitFor({ timeout: 13000 })
  ok('si ni así llega, explica la configuración de Windows', await page.getByText(/su propia herramienta, Recortes/).isVisible())
  await page.getByRole('button', { name: 'Configuración del teclado' }).click()
  ok('abre la configuración del teclado', await until(async () => (await test()).opened.includes('ms-settings:easeofaccess-keyboard')))
  await page.getByRole('button', { name: 'Elegir otro atajo' }).click()
  await page.getByRole('button', { name: /Impr Pant/ }).last().click()
  // Playwright no conoce F18
  await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F18', code: '', metaKey: true, shiftKey: true, bubbles: true, cancelable: true })))
  ok('se puede grabar Win + Mayús + S', await until(async () => (await settings(main)).hotkeys.lite === 'Super+Shift+S'), (await settings(main)).hotkeys)
  await page.getByRole('button', { name: 'Elegir otro atajo' }).click()
  await page.getByRole('button', { name: /Win \+ Mayús \+ S/ }).last().click()
  await page.keyboard.press('Control+Shift+Digit2')
  ok('se puede elegir otro atajo ahí mismo', await until(async () => /2$/.test((await settings(main)).hotkeys.lite)), (await settings(main)).hotkeys)
  ok('y vuelve a ofrecer la prueba', await page.getByText('Comprobá que Ctrl + Mayús + 2 llegue').isVisible())
  await page.getByRole('button', { name: 'Empezar' }).click()
  ok('queda guardado y no vuelve', (await settings(main)).welcomed && await page.getByRole('heading', { name: 'Captura', exact: true }).isVisible())
  ok('sin errores', a.problems.length === 0, a.problems)
  ok('sale limpia', await a.quit() === 0)
})

await part('botón nuevo', async () => {
  // Quien no tocó «Empezar» tiene que poder capturar igual
  let w = await launch(out, tmp, { welcomed: false }); await w.page.addStyleTag({ content: BACK }); await w.size(1110, 500); await w.theme('light')
  const start = w.page.getByRole('button', { name: 'Empezar a capturar' }); await start.waitFor(); const at = await start.boundingBox()
  ok('en una ventana baja, Empezar queda a la vista', at.y + at.height <= 500, at); await snap(w.page, 'bienvenida-baja')
  await w.page.getByRole('button', { name: 'Comprobar' }).click(); await w.page.getByText('ahora').first().waitFor(); await w.main(() => { globalThis.__set = globalThis.__app.settings.set; globalThis.__app.settings.set = () => { throw new Error('Disco lleno.') } })
  await nav(w.page, 'Compartir'); await nav(w.page, 'Captura'); ok('aunque no se pueda guardar, la bienvenida se va', await until(() => w.page.locator('.tile').first().isVisible()))
  await w.main(() => globalThis.__app.registrar.press('Super+Alt+X')); ok('la prueba a medias se cancela: el atajo captura', await until(() => w.main(() => globalThis.__app.session.active()))); await w.main(() => { globalThis.__app.settings.set = globalThis.__set; globalThis.__app.session.cancel() })
  await w.quit()
  w = await launch(out, tmp, { welcomed: false }); await nav(w.page, 'Compartir'); await nav(w.page, 'Captura')
  ok('ir a otra sección termina la bienvenida', await until(() => w.page.locator('.tile').first().isVisible()) && (await settings(w.main)).welcomed)
  await w.quit()

  const a = await launch(out, tmp, { welcomed: false, hotkeys: { directWindow: 'Control+Alt+W' } }), { page, main } = a
  await page.addStyleTag({ content: BACK }); await a.size(1160, 760); await a.theme('light')
  await main(() => { globalThis.__calls = []; const s = globalThis.__app.session.start; globalThis.__app.session.start = (r, o) => { globalThis.__calls.push(r); return s(r, o) } })
  const active = () => main(() => globalThis.__app.session.active()), asked = () => main(() => globalThis.__calls.at(-1)), stop = async () => { await main(() => globalThis.__app.session.cancel()); await until(async () => !(await active())); await sleep(120) }
  const fresh = page.locator('nav').getByRole('button', { name: 'Nueva captura' }), menu = page.getByRole('menu', { name: 'Nueva captura', exact: true }), item = (name, role = 'menuitem') => menu.getByRole(role, { name, exact: true })
  await fresh.click(); await sleep(250); await snap(page, 'nueva-menu')
  ok('están todos los modos y las demás opciones', (await menu.locator('[role^=menuitem]').evaluateAll(all => all.map(x => x.dataset.label))).join() === 'Rectángulo,Forma libre,Ventana,Monitor,Pantalla completa,Última región,Leer texto,Elegir color,Abrir imagen,Pegar imagen,Sin espera,Esperar 3 segundos,Esperar 5 segundos,Esperar 10 segundos,Incluir el puntero,Captura directa, sin editar')
  await item('Forma libre').click()
  ok('desde la bienvenida captura, y la bienvenida se va', await until(active) && (await asked()).mode === 'freehand' && await until(async () => (await settings(main)).welcomed)); await stop()
  ok('al cancelar vuelve la ventana, con los modos', await until(() => page.locator('.tile').first().isVisible()) && await until(() => main(() => globalThis.__app.full.window().isVisible())))
  const all = { 'Rectángulo': 'region', Ventana: 'window', Monitor: 'monitor', 'Pantalla completa': 'fullscreen', 'Última región': 'last-region' }, sections = ['Editor', 'Historial', 'Compartir', 'Configuración', 'Novedades']
  for (const [i, [label, mode]] of Object.entries(all).entries()) {
    await nav(page, sections[i]); await fresh.click(); await item(label).click()
    const m = await until(active) && await asked(); ok(`${label} desde ${sections[i]}`, m?.mode === mode && m.intent === 'lite' && m.delay === 0, m); await stop()
  }
  for (const [label, intent] of [['Leer texto', 'text'], ['Elegir color', 'color']]) { await fresh.click(); await item(label).click(); ok(label, await until(active) && (await asked()).intent === intent); await stop() }
  await fresh.click(); await item('Esperar 3 segundos', 'menuitemradio').click(); await item('Incluir el puntero', 'menuitemcheckbox').click(); await item('Captura directa, sin editar', 'menuitemcheckbox').click()
  ok('ajustar no cierra el menú', await menu.isVisible() && await until(async () => (await settings(main)).capture.includeCursor) && await item('Esperar 3 segundos', 'menuitemradio').getAttribute('aria-checked') === 'true')
  await main(() => { globalThis.__app.settings.set({ capture: { delay: 5 } }) }); ok('cambiar la espera en Configuración vale también acá', await until(async () => await item('Esperar 5 segundos', 'menuitemradio').getAttribute('aria-checked') === 'true'))
  await main(() => { globalThis.__app.settings.set({ capture: { delay: 0 } }) }); await until(async () => await item('Esperar 3 segundos', 'menuitemradio').getAttribute('aria-checked') === 'true')
  ok('en directa muestra el atajo de cada modo', /Ctrl \+ Alt \+ W/.test(await item('Ventana').textContent()), await item('Ventana').textContent()); await snap(page, 'nueva-menu-ajustado')
  await item('Ventana').click(); ok('usa la espera y el modo directo', await until(() => main(() => globalThis.__app.kit.all('countdown').length === 1)) && (await asked()).delay === 3 && (await asked()).intent === 'direct', await asked()); await stop()
  await page.keyboard.press('Control+KeyN'); ok('Ctrl+N usa lo mismo', await until(async () => (await asked()).mode === 'region') && (await asked()).delay === 3 && (await asked()).intent === 'direct', await asked()); await until(active); await stop()
  await nav(page, 'Captura'); ok('la sección Captura muestra lo mismo', await page.getByRole('radio', { name: '3 s' }).isChecked() && await page.getByRole('radio', { name: 'Captura directa' }).isChecked())
  await a.size(500, 400); await page.locator('nav:not([inert])').getByRole('button', { name: 'Nueva captura' }).click(); await sleep(250); await snap(page, 'nueva-menu-chica')
  const box = await menu.boundingBox(), view = await page.evaluate(() => [innerWidth, innerHeight]); ok('en la ventana más chica entra y se desplaza', box.y >= 0 && box.y + box.height <= view[1] && box.x + box.width <= view[0], [box, view])
  await page.keyboard.press('End'); await sleep(100); ok('con el teclado se llega a la última', await page.evaluate(() => { const r = document.activeElement.getBoundingClientRect(); return r.bottom <= innerHeight && document.activeElement.dataset.label.startsWith('Captura directa') })); await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Abrir el menú' }).click(); await sleep(300); await snap(page, 'nueva-desplegado'); await page.locator('nav.over').getByRole('button', { name: 'Nueva captura' }).click(); await item('Sin espera', 'menuitemradio').click(); await item('Monitor').click()
  ok('desde el menú desplegado captura y se cierra', await until(async () => (await asked()).mode === 'monitor' && (await asked()).delay === 0) && await until(async () => await page.locator('nav.over').count() === 0))
  await stop(); await a.size(1160, 760); await a.theme('dark'); await fresh.click(); await sleep(250); await snap(page, 'nueva-menu-oscuro'); await page.keyboard.press('Escape')
  ok('sin errores', a.problems.length === 0, a.problems); await a.quit()
})

await part('atajo ocupado', async () => {
  const a = await launch(out, tmp), { page, main } = a
  await main(() => { const r = globalThis.__app.registrar; r.register('Control+Alt+Q', () => {}) })
  await nav(page, 'Configuración')
  const row = page.locator('.setting').filter({ hasText: 'Ventana activa' })
  await row.getByRole('button').first().click(); await page.keyboard.press('Control+Alt+KeyQ')
  ok('avisa que lo usa otro programa', await notice(page, /Otro programa ya usa Ctrl \+ Alt \+ Q/))
  await row.getByRole('button').first().click(); await page.keyboard.press('Control+Alt+KeyW')
  ok('el siguiente intento vale', await until(async () => (await settings(main)).hotkeys.directWindow === 'Control+Alt+W'), (await settings(main)).hotkeys)
  const text = page.locator('.setting').filter({ hasText: 'Leer texto' }).first()
  await text.getByRole('button').first().click(); await page.keyboard.press('Control+Alt+KeyW')
  ok('duplicado nombra la otra acción', await notice(page, /«Ventana activa»/))
  ok('durante la grabación los atajos se suspenden y vuelven', await main(() => globalThis.__app.registrar.press('Control+Alt+W')))
  await main(() => globalThis.__app.session.cancel())
  await sleep(400); await snap(page, 'atajos')
  await row.getByRole('button', { name: 'Quitar atajo' }).click()
  ok('se puede quitar', await until(async () => (await settings(main)).hotkeys.directWindow === null))
  // Como en Windows: esa combinación es del sistema
  await main(() => { globalThis.__app.registrar.register('Super+Shift+S', () => {}) })
  const swap = page.locator('.setting').filter({ hasText: 'Reemplazar los atajos de Windows' }), field = page.locator('.setting').filter({ hasText: 'Interfaz Lite' }).first()
  ok('el reemplazo empieza apagado', !(await settings(main)).replaceWindows)
  await swap.getByRole('switch').click(); await until(async () => (await settings(main)).replaceWindows)
  await field.getByRole('button').first().click()
  // La tecla que aprieta key-hook.ts llega sin code
  const key = (key, more) => page.evaluate(([key, more]) => window.dispatchEvent(new KeyboardEvent('keydown', { key, code: '', bubbles: true, cancelable: true, ...more })), [key, more])
  await key('F18', { metaKey: true, shiftKey: true })
  ok('prendido, se puede grabar Win + Mayús + S', await until(async () => (await settings(main)).hotkeys.lite === 'Super+Shift+S'), (await settings(main)).hotkeys)
  await snap(page, 'atajos-reemplazo')
  await field.getByRole('button').first().click(); await key('F18', { ctrlKey: true, altKey: true })
  ok('una F18 propia queda como F18', await until(async () => (await settings(main)).hotkeys.lite === 'Control+Alt+F18'), (await settings(main)).hotkeys)
  await main(() => globalThis.__app.hotkeys.set('lite', 'Super+Shift+S'))
  await swap.getByRole('switch').click()
  ok('apagado, explica por qué no funciona', await notice(page, /Windows ya usa Win \+ Mayús \+ S/))
  await a.quit()
})

let ud = ''
await part('captura', async () => {
  const a = await launch(out, tmp), { page, main } = a
  await page.addStyleTag({ content: BACK }); await a.size(1160, 760); await a.theme('light')
  await main(() => { globalThis.__calls = []; const s = globalThis.__app.session.start; globalThis.__app.session.start = r => { globalThis.__calls.push(r); return s(r) } })
  const active = () => main(() => globalThis.__app.session.active())
  await nav(page, 'Captura')
  const asked = () => main(() => globalThis.__calls.at(-1))
  for (const [label, mode] of [['Rectángulo', 'region'], ['Forma libre', 'freehand'], ['Ventana', 'window'], ['Monitor', 'monitor']]) {
    await page.locator('.tile').filter({ hasText: label }).first().click()
    const m = await until(active) && await asked()
    ok(`${label} abre la captura`, m.mode === mode && m.intent === 'lite', m)
    await main(() => globalThis.__app.session.cancel()); await until(async () => !(await active())); await sleep(120)
  }
  for (const [label, intent] of [['Leer texto', 'text'], ['Elegir color', 'color']]) {
    await page.locator('.tile').filter({ hasText: label }).click()
    ok(label, await until(active) && (await asked()).intent === intent)
    await main(() => globalThis.__app.session.cancel()); await until(async () => !(await active())); await sleep(120)
  }
  await page.getByRole('radio', { name: 'Captura directa' }).click()
  ok('en directa cambian los atajos de los mosaicos', await page.locator('.tile').filter({ hasText: 'Rectángulo' }).getByText('Win', { exact: true }).isVisible())
  await page.getByRole('button', { name: /^Pantalla completa/ }).click()
  ok('directa guarda en la carpeta', await until(() => existsSync(join(a.ud, 'capturas')) && readdirSync(join(a.ud, 'capturas')).length === 1))
  ok('y aparece en recientes', await until(() => page.locator('.shot').count()) === 1)
  await main(() => { globalThis.__app.session.start({ intent: 'direct', mode: 'fullscreen' }) })
  await page.getByRole('radio', { name: '3 s' }).click()
  await page.locator('.tile').filter({ hasText: 'Rectángulo' }).click()
  ok('la espera muestra la cuenta', await until(() => main(() => globalThis.__app.kit.all('countdown').length === 1)))
  await main(() => globalThis.__app.registrar.press('Escape')); await sleep(200)
  ok('la espera elegida acá no cambia la de los atajos', (await settings(main)).capture.delay === 0)
  await page.getByRole('radio', { name: 'No', exact: true }).click()
  await page.getByRole('switch').click()
  ok('incluir puntero se guarda', await until(async () => (await settings(main)).capture.includeCursor))
  await page.locator('.tile').filter({ hasText: 'Pegar imagen' }).click()
  ok('sin imagen copiada avisa', await notice(page, /No hay ninguna imagen en el portapapeles/))
  await snap(page, 'captura-aviso')
  const png = join(tmp, 'entrada.png')
  await main(({ nativeImage }, f) => process.getBuiltinModule('fs').writeFileSync(f, nativeImage.createFromBitmap(Buffer.alloc(320 * 200 * 4, 200), { width: 320, height: 200 }).toPNG()), png)
  await main((_, f) => { globalThis.__test.openFile = f }, png)
  await page.locator('.tile').filter({ hasText: 'Abrir imagen' }).click()
  ok('abrir imagen lleva al editor', await until(() => page.getByText('320 × 200 px').isVisible()))
  ok('sin errores', a.problems.length === 0, a.problems)
  await a.quit()
})

await part('editor', async () => {
  const a = await launch(out, tmp), { page, main, test } = a
  ud = a.ud
  await page.addStyleTag({ content: BACK }); await a.size(1160, 760); await a.theme('light')
  const objs = [{ id: 'r1', t: 'rect', x: 340, y: 150, w: 330, h: 60, color: '#e81123', width: 4 }]
  const [one, two] = await seed(a, [{ title: 'Planilla', objs }, { title: 'Mapa', hue: 100 }])
  const doc = id => main(async (_, id) => (await globalThis.__app.captures.get(id))?.doc, id)
  await main((_, id) => { globalThis.__app.full.open({ section: 'editor', captureId: id }) }, one)
  await page.getByText('1200 × 760 px').waitFor(); await sleep(300)
  ok('abre lo que manda Lite con sus objetos', await page.getByText('1 objeto', { exact: true }).isVisible())

  // Coordenadas de la imagen a la pantalla: ajustada a la ventana y centrada
  const at = async (x, y) => { const b = await page.locator('.stage canvas').first().boundingBox(), z = Math.min((b.width - 48) / 1200, (b.height - 48) / 760, 1 / await page.evaluate(() => devicePixelRatio)); return [b.x + b.width / 2 + (x - 600) * z, b.y + b.height / 2 + (y - 380) * z] }
  const drag = async (x1, y1, x2, y2) => { await page.mouse.move(...await at(x1, y1)); await page.mouse.down(); await page.mouse.move(...await at((x1 + x2) / 2, (y1 + y2) / 2)); await page.mouse.move(...await at(x2, y2)); await page.mouse.up() }
  await page.mouse.click(...await at(341, 180))
  ok('el objeto se elige y muestra sus propiedades', await bar(page, 'Propiedades').getByText('Rectángulo').isVisible())
  await page.keyboard.press('Delete')
  ok('y se borra: sigue siendo editable', await until(async () => (await doc(one)).objs.length === 0))
  await page.keyboard.press('Control+z')
  ok('deshacer se guarda', await until(async () => (await doc(one)).objs.length === 1))

  const tools = [['Flecha', 'arrow'], ['Línea', 'line'], ['Rectángulo', 'rect'], ['Elipse', 'ellipse'], ['Lápiz', 'pen'], ['Resaltador', 'highlight'], ['Globo', 'callout'], ['Paso', 'step'], ['Sello', 'stamp'], ['Ocultar', 'redact']]
  let row = 0
  for (const [label, t] of tools) {
    const direct = bar(page, 'Herramientas').getByRole('button', { name: new RegExp(`^${label}`) })
    if (await direct.count()) await direct.first().click()
    else { await page.getByRole('button', { name: /Más herramientas/ }).click(); await page.getByRole('menuitemradio', { name: new RegExp(`^${label}`) }).click() }
    const x = 320 + (row % 5) * 170, y = 300 + Math.floor(row / 5) * 190; row++
    await drag(x, y, x + 120, y + 90)
    if (t === 'callout') { await page.keyboard.type('Mirá acá'); await page.keyboard.press('Escape') }
    ok(`${label} dibuja`, await until(async () => (await doc(one)).objs.some(o => o.t === t && (t !== 'rect' || o.id !== 'r1')), 3000), (await doc(one)).objs.map(o => o.t))
  }
  await bar(page, 'Herramientas').getByRole('button', { name: /^Texto/ }).click()
  await page.mouse.click(...await at(900, 130)); await page.keyboard.type('Revisar'); await sleep(1200)
  ok('mientras se escribe no se corta el texto', !(await doc(one)).objs.some(o => o.t === 'text'))
  await snap(page, 'editor-texto')
  await nav(page, 'Historial')
  await nav(page, 'Editor')
  await page.keyboard.press('Escape')
  ok('el texto a medio escribir no se pierde al cambiar de sección', await until(async () => (await doc(one)).objs.some(o => o.text === 'Revisar')), (await doc(one)).objs.map(o => o.t))
  await snap(page, 'editor-completo')

  // Propiedades
  await bar(page, 'Herramientas').getByRole('button', { name: /^Elegir|^Seleccionar/ }).click()
  await page.keyboard.press('Escape')
  await page.mouse.click(...await at(341, 180))
  const props = bar(page, 'Propiedades')
  await props.getByRole('combobox', { name: 'Relleno' }).click(); await page.getByRole('option', { name: 'Relleno sólido' }).click()
  ok('relleno', await until(async () => (await doc(one)).objs.find(o => o.id === 'r1').fill))
  await props.getByRole('button', { name: 'Color' }).click(); await sleep(200); await snap(page, 'color')
  await page.getByRole('dialog', { name: 'Color' }).getByRole('radio').nth(3).click(); await page.keyboard.press('Escape')
  ok('color', await until(async () => (await doc(one)).objs.find(o => o.id === 'r1').color !== '#e81123'))
  await props.getByRole('slider', { name: 'Grosor' }).focus(); await page.keyboard.press('ArrowRight')
  ok('grosor', await until(async () => (await doc(one)).objs.find(o => o.id === 'r1').width === 5))
  const n = (await doc(one)).objs.length
  await props.getByRole('button', { name: 'Duplicar y ordenar' }).click(); await page.getByRole('menuitem', { name: /^Duplicar/ }).click()
  ok('duplicar', await until(async () => (await doc(one)).objs.length === n + 1))
  await props.getByRole('button', { name: 'Duplicar y ordenar' }).click(); await page.getByRole('menuitem', { name: /Enviar al fondo/ }).click()
  ok('orden', await until(async () => { const o = (await doc(one)).objs; return o[0].t === 'rect' && o[0].id !== 'r1' }))
  await props.getByRole('button', { name: 'Eliminar' }).click()
  ok('eliminar', await until(async () => (await doc(one)).objs.length === n))
  ok('el estilo queda para la próxima', await until(async () => (await settings(main)).editor.width === 5), (await settings(main)).editor)
  for (const [tool, name] of [['Ocultar', 'propiedades-ocultar'], ['Texto', 'propiedades-texto']]) { await bar(page, 'Herramientas').getByRole('button', { name: new RegExp(`^${tool}`) }).click(); await sleep(250); await snap(page, name) }

  // Imagen
  await props.getByRole('button', { name: 'Girar a la derecha' }).click()
  ok('girar', await until(async () => (await doc(one)).turns === 1) && await page.getByText('760 × 1200 px').isVisible())
  await props.getByRole('button', { name: 'Girar a la izquierda' }).click()
  await props.getByRole('button', { name: 'Cambiar tamaño' }).click(); await sleep(200)
  await snap(page, 'tamano')
  await page.getByRole('textbox', { name: 'Ancho' }).or(page.getByRole('spinbutton', { name: 'Ancho' })).fill('600'); await page.keyboard.press('Enter')
  ok('tamaño por ancho', await until(async () => (await doc(one)).scale === .5) && await until(() => page.getByText('600 × 380 px').isVisible()), (await doc(one)).scale)
  await page.getByRole('button', { name: 'Tamaño original' }).click(); await page.keyboard.press('Escape')
  await bar(page, 'Herramientas').getByRole('button', { name: /^Recortar/ }).click(); await sleep(200)
  ok('recorte muestra su barra', await props.getByRole('button', { name: 'Aplicar' }).isVisible())
  await drag(1, 1, 200, 160); await snap(page, 'recorte')
  await props.getByRole('button', { name: 'Aplicar' }).click()
  ok('recorte aplicado', await until(async () => (await doc(one)).crop.x > 100), (await doc(one)).crop)
  await page.keyboard.press('Control+z')

  // Zoom
  await page.getByRole('button', { name: /^Acercar/ }).click(); await sleep(150)
  const pct = () => page.locator('.percent').innerText()
  const before = await pct()
  await page.locator('.percent').click(); await page.getByRole('menuitemradio', { name: /^200/ }).click(); await sleep(150)
  ok('zoom', before !== '200 %' && (await pct()).startsWith('200'), [before, await pct()])
  await page.getByRole('button', { name: /^Ajustar a la ventana/ }).click(); await sleep(200)

  // Entregas
  await bar(page, 'Herramientas').getByRole('button', { name: /^Copiar/ }).click()
  ok('copiar', await notice(page, 'Imagen copiada') && (await test()).images === 1)
  await page.keyboard.press('Control+s')
  ok('guardar', await notice(page, /^Se guardó/) && readdirSync(join(ud, 'capturas')).length === 1)
  await page.getByRole('button', { name: 'Mostrar en carpeta' }).click()
  ok('mostrar en carpeta', await until(async () => (await test()).shown.length === 1))
  await main((_, p) => { globalThis.__test.saveAs = p }, join(ud, 'otra.jpg'))
  await page.getByRole('button', { name: 'Más acciones' }).click(); await page.getByRole('menuitem', { name: /Guardar como/ }).click()
  ok('guardar como', await until(() => existsSync(join(ud, 'otra.jpg'))))
  await bar(page, 'Herramientas').getByRole('button', { name: /^Fijar/ }).click()
  ok('fijar', await until(() => main(() => globalThis.__app.kit.all('pin').length === 1)))
  await sleep(500); await main(() => { for (const w of globalThis.__app.kit.all('pin')) w.close() })

  // Texto
  await props.getByRole('button', { name: 'Texto' }).click()
  const text = page.getByRole('textbox', { name: 'Texto reconocido' })
  ok('lee el texto', await text.waitFor({ timeout: 40000 }).then(() => text.inputValue()).then(v => /diciembre/i.test(v), () => false))
  await sleep(200); await snap(page, 'texto')
  await page.getByRole('button', { name: 'Copiar el texto' }).click()
  ok('copia el texto', await until(async () => /diciembre/i.test((await test()).text.at(-1) ?? '')))

  // Atajos con el foco o el texto en otro lado
  await bar(page, 'Herramientas').getByRole('button', { name: /^Texto/ }).click()
  await page.mouse.click(...await at(700, 130)); await page.keyboard.type('Sin salir'); const files = readdirSync(join(ud, 'capturas')).length
  await page.keyboard.press('Control+s')
  ok('Ctrl+S guarda aunque se esté escribiendo, con el texto', await until(() => readdirSync(join(ud, 'capturas')).length === files + 1) && (await doc(one)).objs.some(o => o.text === 'Sin salir'))
  await bar(page, 'Herramientas').getByRole('button', { name: /^Recortar/ }).click(); await sleep(150); await drag(1, 1, 200, 160)
  await page.keyboard.press('Control+s')
  ok('guardar con un recorte sin aplicar lo aplica', await until(async () => (await doc(one)).crop.x > 100) && await until(() => readdirSync(join(ud, 'capturas')).length === files + 2), (await doc(one)).crop)
  await page.keyboard.press('Control+z')
  ok('y se puede deshacer', await until(async () => (await doc(one)).crop.x === 0))
  await props.getByRole('button', { name: 'Cambiar tamaño' }).click(); await sleep(200)
  await page.getByRole('textbox', { name: 'Ancho' }).or(page.getByRole('spinbutton', { name: 'Ancho' })).fill('300'); await page.keyboard.press('Escape'); await sleep(200)
  if (await page.getByRole('button', { name: 'Tamaño original' }).count()) { await page.keyboard.press('Escape'); await sleep(200) }
  ok('Esc descarta el tamaño a medio escribir', (await doc(one)).scale === 1, (await doc(one)).scale)

  // Otra captura y vuelta, sin esperar el guardado
  await bar(page, 'Herramientas').getByRole('button', { name: /^Flecha/ }).click()
  const spot = id => main(async (_, id) => { const { width, data } = await globalThis.__app.captures.flat(id), i = (670 * width + 415) * 4; return [...data.subarray(i, i + 3)].join() }, id)
  const plain = await spot(one)
  await drag(330, 640, 500, 700)
  await main((_, id) => { globalThis.__app.full.open({ section: 'editor', captureId: id }) }, two)
  await main((_, [one, two]) => { const { full } = globalThis.__app; full.open({ section: 'editor', captureId: one }); full.open({ section: 'editor', captureId: two }) }, [one, two])
  ok('abrir otra guarda la anterior', await until(async () => await spot(one) !== plain) && await until(() => page.getByLabel('Imagen de Mapa').first().isVisible()))
  ok('y como tenía algo tapado, queda aplanada: ya no se puede destapar', await until(async () => (await doc(one)).objs.length === 0))
  await drag(330, 640, 500, 700)

  // Seguir dibujando mientras la siguiente se está abriendo, y arrepentirse
  const slow = on => main((_, on) => { const c = globalThis.__app.captures; if (on) { globalThis.__get = c.get; c.get = async id => { await new Promise(r => setTimeout(r, 700)); return globalThis.__get(id) } } else c.get = globalThis.__get }, on)
  await until(async () => (await doc(two)).objs.length === 1); await slow(true)
  await main((_, id) => { globalThis.__app.full.open({ section: 'editor', captureId: id }) }, one); await sleep(250)
  await drag(600, 300, 760, 360); await slow(false)
  ok('lo dibujado mientras se abría otra se guarda', await until(() => page.getByLabel('Imagen de Planilla').first().isVisible()) && await until(async () => (await doc(two)).objs.length === 2), (await doc(two)).objs.length)
  await main((_, id) => { globalThis.__app.full.open({ section: 'editor', captureId: id }) }, two); await page.getByLabel('Imagen de Mapa').first().waitFor(); await sleep(300)
  await slow(true); await main((_, [one, two]) => { const { full } = globalThis.__app; full.open({ section: 'editor', captureId: one }); setTimeout(() => full.open({ section: 'editor', captureId: two }), 150) }, [one, two])
  await sleep(1300); await slow(false)
  ok('volver a la que estaba abierta cancela la otra', await page.getByLabel('Imagen de Mapa').first().isVisible() && await page.getByLabel('Imagen de Planilla').count() === 0)
  await page.keyboard.press('Control+a'); await page.keyboard.press('Delete'); await until(async () => (await doc(two)).objs.length === 0)
  await bar(page, 'Herramientas').getByRole('button', { name: /^Flecha/ }).click(); await drag(330, 640, 500, 700); await until(async () => (await doc(two)).objs.length === 1)

  // Falla al guardar
  await main(({ ipcMain }) => { globalThis.__update = globalThis.__app.captures.update; globalThis.__app.captures.update = async () => { throw new Error('No hay lugar en el disco.') } })
  await page.keyboard.press('Control+z'); await page.keyboard.press('Control+y')
  const broke = await notice(page, 'No se guardaron los últimos cambios')
  if (broke) {
    ok('un fallo al guardar se ve', true); await snap(page, 'fallo')
    await main((_, id) => { globalThis.__app.full.open({ section: 'editor', captureId: id }) }, one)
    ok('no deja la captura sin preguntar', await notice(page, 'Hay cambios sin guardar'))
    await page.getByRole('button', { name: 'Seguir editando' }).click()
    await main(() => { globalThis.__app.captures.update = globalThis.__update })
    await page.getByRole('button', { name: 'Reintentar' }).click()
    ok('reintentar guarda', await until(async () => (await doc(two)).objs.length === 1))
  } else ok('un fallo al guardar se ve', false)

  // Cerrar la ventana y salir enseguida
  await drag(600, 640, 800, 700)
  await main(() => globalThis.__app.full.window().close())
  ok('cerrar la ventana la oculta y guarda', await until(async () => (await doc(two)).objs.length === 2))
  await main((_, id) => { globalThis.__app.full.open({ section: 'editor', captureId: id }) }, two); await sleep(300)
  await drag(850, 640, 1000, 700)
  ok('sin errores', a.problems.filter(p => !/No hay lugar en el disco/.test(p)).length === 0, a.problems)
  ok('sale limpia', await a.quit() === 0)
  const b = await launch(out, tmp, {}, ud)
  ok('lo último antes de salir quedó guardado', (await b.main(async (_, id) => (await globalThis.__app.captures.get(id)).doc.objs.length, two)) === 3)
  await b.quit()
})

await part('historial', async () => {
  const a = await launch(out, tmp, { history: { readText: false } }), { page, main, test } = a
  await page.addStyleTag({ content: BACK }); await a.size(1160, 760); await a.theme('dark')
  const names = Array.from({ length: 70 }, (_, i) => ({ title: `Captura número ${i + 1}`, w: 400, h: 260, hue: i * 11, daysAgo: Math.floor((69 - i) / 12) }))
  const ids = await seed(a, names)
  await nav(page, 'Historial'); await sleep(400)
  const cards = page.locator('.cell'), count = () => cards.count()
  ok('dibuja solo lo visible', await count() > 8 && await count() < 45, await count())
  await page.locator('section.page').evaluate(e => { e.scrollTop = e.scrollHeight }); await sleep(500)
  await page.locator('section.page').evaluate(e => { e.scrollTop = e.scrollHeight }); await sleep(400)
  ok('llega hasta la primera', await page.getByText('Captura número 1', { exact: true }).isVisible())
  ok('desplazar libera lo de arriba', await page.getByText('Captura número 70', { exact: true }).count() === 0)
  await page.keyboard.press('Control+f'); await page.keyboard.type('número 33')
  ok('búsqueda al instante', await until(async () => await count() === 1) && await page.getByRole('status').filter({ hasText: /1 captura/ }).isVisible())
  await main((_, id) => globalThis.__app.captures.get(id).then(c => globalThis.__app.captures.setText(id, 'Remito 4471 entregado', c.rev)), ids[10])
  await page.keyboard.press('Control+a'); await page.keyboard.type('4471')
  ok('busca en el texto reconocido', await until(async () => await count() === 1 && await page.getByText('Captura número 11', { exact: true }).isVisible()))
  await cards.first().click({ button: 'right' }); await sleep(150); await snap(page, 'historial-menu')
  await page.getByRole('menuitem', { name: /Copiar el texto/ }).click()
  ok('copia el texto guardado', await until(async () => (await test()).text.includes('Remito 4471 entregado')))
  await page.keyboard.press('Control+f'); await page.keyboard.press('Control+a'); await page.keyboard.type('zzz'); await until(async () => await count() === 0)
  ok('sin resultados', await notice(page, 'No hay capturas que coincidan')); await snap(page, 'historial-nada')
  await page.locator('section.page').press('Control+a'); await sleep(200)
  ok('seleccionar todo sin resultados no traba la ventana', await page.evaluate(() => 1 + 1) === 2)
  await page.getByRole('button', { name: 'Quitar el filtro' }).click(); await until(async () => await count() > 8)

  // Selección, etiquetas
  await page.locator('section.page').evaluate(e => { e.scrollTop = 0 }); await sleep(150)
  await cards.nth(0).locator('.main').click({ modifiers: ['Control'] })
  await cards.nth(3).locator('.main').click({ modifiers: ['Shift'] })
  ok('selección por rango', await page.getByText('4 seleccionadas').isVisible()); await snap(page, 'historial-seleccion')
  await page.keyboard.press('Escape'); await cards.nth(0).locator('.main').click({ modifiers: ['Control'] })
  for (const w of [500, 640, 760, 900]) {
    await a.size(w, 620); await snap(page, `historial-seleccion-${w}`)
    const out = await page.getByRole('toolbar', { name: 'Capturas seleccionadas' }).getByRole('button').evaluateAll(l => l.filter(b => { const r = b.getBoundingClientRect(); return r.right > innerWidth || r.left < 0 || r.height < 24 }).map(b => b.getAttribute('aria-label') ?? b.textContent))
    ok(`la barra de selección entra a ${w} px`, out.length === 0, out)
  }
  await a.size(1160, 760); await cards.nth(3).locator('.main').click({ modifiers: ['Shift'] })
  await page.getByRole('toolbar', { name: 'Capturas seleccionadas' }).getByRole('button', { name: 'Etiquetas' }).click()
  await page.getByRole('textbox', { name: 'Etiqueta nueva' }).fill('cliente'); await page.keyboard.press('Enter'); await sleep(100); await snap(page, 'etiquetas')
  await page.getByRole('dialog').getByRole('button', { name: 'Guardar' }).click()
  ok('etiqueta varias', await until(() => main((_, ids) => ids.every(id => globalThis.__app.captures.list({ limit: 100, tag: 'cliente' }).some(i => i.id === id)), ids.slice(-4))))
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: /Filtrar por etiqueta|Todas las etiquetas/ }).or(page.getByRole('combobox')).first().click(); await page.getByRole('option', { name: 'cliente' }).click()
  ok('filtra por etiqueta', await until(async () => await count() === 4), await count())
  await page.getByRole('combobox').or(page.getByRole('button', { name: /cliente/ })).first().click(); await page.getByRole('option', { name: 'Todas las etiquetas' }).click()
  await until(async () => await count() > 8)
  await page.getByRole('combobox').first().click(); await page.getByRole('option', { name: 'cliente' }).click(); await until(async () => await count() === 4)
  await nav(page, 'Captura'); await page.getByRole('button', { name: 'Ver todas' }).click()
  ok('Ver todas las muestra todas, sin la etiqueta de antes', await until(async () => await count() > 8), await count())

  // Teclado
  await cards.first().locator('.main').focus()
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowDown')
  ok('flechas mueven el foco', await page.evaluate(() => Number(document.activeElement?.dataset.index)) > 1)
  await page.keyboard.press('End'); await sleep(300)
  ok('Fin va al último cargado', await page.evaluate(() => Number(document.activeElement?.dataset.index)) > 40, await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 90)))
  await page.keyboard.press('Home'); await sleep(200); await page.keyboard.press('Control+c')
  ok('Ctrl+C copia la imagen', await until(async () => (await test()).images === 1))
  await page.keyboard.press('Delete')
  ok('Supr pregunta', await notice(page, '¿Eliminar esta captura?')); await snap(page, 'historial-eliminar')
  await page.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click()
  ok('cancelar no borra', await main((_, id) => globalThis.__app.captures.get(id).then(Boolean), ids.at(-1)))
  await page.keyboard.press('Delete'); await page.getByRole('dialog').getByRole('button', { name: 'Eliminar' }).click()
  ok('eliminar borra', await until(async () => !(await main((_, id) => globalThis.__app.captures.get(id).then(Boolean), ids.at(-1)))))
  await page.keyboard.press('Escape')
  await cards.first().locator('.main').focus(); await page.keyboard.press('Enter')
  ok('Enter abre en el editor', await until(() => page.getByText('400 × 260 px').isVisible()))
  await nav(page, 'Historial')
  await page.getByRole('button', { name: 'Más opciones' }).click(); await page.getByRole('menuitem', { name: /Vaciar/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Vaciar' }).click()
  ok('vaciar con confirmación', await until(() => main(() => globalThis.__app.captures.list({ limit: 1 }).length === 0)) && await notice(page, 'Todavía no hay capturas'))
  await nav(page, 'Editor')
  ok('la que estaba abierta se cierra', await page.getByText('No hay ninguna captura abierta').isVisible())
  await main(() => globalThis.__app.settings.set({ history: { enabled: false } })); await nav(page, 'Historial')
  ok('avisa si está apagado', await notice(page, 'El historial está apagado')); await snap(page, 'historial-apagado')
  await page.getByRole('button', { name: 'Activar' }).click()
  ok('y se activa desde ahí', await until(async () => (await settings(main)).history.enabled))
  ok('sin errores', a.problems.length === 0, a.problems)
  await a.quit()
})

await part('compartir', async () => {
  const a = await launch(out, tmp), { page, main, test } = a
  await page.addStyleTag({ content: BACK }); await a.size(1160, 760); await a.theme('light')
  const [id] = await seed(a, [{ title: 'Para subir' }])
  await main(({ dialog }) => { globalThis.__test.asked = []; globalThis.__test.answer = 0; dialog.showMessageBox = async (...x) => { globalThis.__test.asked.push(x.at(-1)); return { response: globalThis.__test.answer, checkboxChecked: false } } })
  await nav(page, 'Compartir')
  const file = join(tmp, 'propio.sxcu')
  writeFileSync(file, JSON.stringify({ Version: '15.0.0', Name: 'Mi servidor', DestinationType: 'ImageUploader', RequestMethod: 'POST', RequestURL: `${base}/subir`, Headers: { 'X-Api-Key': 'clave-de-prueba' }, Body: 'MultipartFormData', FileFormName: 'archivo', URL: '{json:link}', DeletionURL: '{json:borrar}' }))
  await main((_, f) => { globalThis.__test.openFile = f }, file)
  await page.getByRole('button', { name: 'Elegir archivo' }).click()
  await page.getByRole('dialog').waitFor(); await sleep(250); await snap(page, 'importar')
  ok('muestra el servidor antes de agregar', await page.getByRole('dialog').getByText(base.replace('http://', ''), { exact: true }).isVisible())
  ok('nada se agregó todavía', (await settings(main)).share.custom.length === 0)
  await page.getByRole('dialog').getByRole('button', { name: 'Agregar' }).click()
  ok('queda agregado y elegido', await until(async () => { const s = (await settings(main)).share; return s.custom.length === 1 && s.host === s.custom[0].id }), (await settings(main)).share)
  await sleep(300); await snap(page, 'compartir-propio')
  ok('la clave del archivo ya está guardada', await main(() => { const { settings, secrets } = globalThis.__app; return secrets.has(settings.get().share.custom[0].id) }))
  const leak = JSON.stringify(await settings(main)).match(/.{60}clave-de-prueba/)?.[0]
  ok('no guarda claves a la vista', !JSON.stringify(await settings(main)).includes('clave-de-prueba') && !(await page.content()).includes('clave-de-prueba'), leak ?? 'en la página')

  await main((_, id) => { globalThis.__app.full.open({ section: 'editor', captureId: id }) }, id); await page.getByText('1200 × 760 px').waitFor()
  const up = () => bar(page, 'Herramientas').getByRole('button', { name: /^Subir/ }).click()
  await main(() => { globalThis.__test.answer = 1 }); await up(); await sleep(500)
  ok('sin permiso no sube', got.length === 0 && (await test()).asked.length === 1, (await test()).asked)
  await main(() => { globalThis.__test.answer = 0 }); await up()
  ok('sube y copia el enlace', await notice(page, 'Enlace copiado') && got.length === 1 && got[0].key === 'clave-de-prueba' && (await test()).text.at(-1) === `${base}/i/1.png`, [got, await test()])
  ok('Completa muestra el resultado y main no suma otro aviso', !(await main(() => globalThis.__app.toast.current())), await main(() => globalThis.__app.toast.current()))
  await nav(page, 'Historial')
  await page.locator('.cell').first().hover(); await page.locator('.more').first().click(); await sleep(200); await snap(page, 'menu-enlace')
  await page.getByRole('menuitem', { name: /enlace de borrado/ }).click()
  ok('abre el enlace de borrado', await until(async () => (await test()).opened.includes(`${base}/borrar/1`)), (await test()).opened)

  await nav(page, 'Compartir')
  await page.getByRole('button', { name: 'Retirar permiso' }).click()
  ok('retira el permiso', await until(async () => (await settings(main)).share.accepted.length === 0))
  await page.getByRole('button', { name: 'Quitar de la lista' }).click(); await page.getByRole('dialog').getByRole('button', { name: 'Quitar' }).click()
  ok('quita el destino', await until(async () => { const s = (await settings(main)).share; return s.custom.length === 0 && s.host === '' }))
  ok('y no queda otro en su lugar', await notice(page, 'Todavía no elegiste un servicio'))

  await page.getByRole('radio', { name: /ImgBB/ }).click()
  await page.getByRole('textbox', { name: 'Clave de ImgBB' }).or(page.locator('input[type=password]')).first().fill('prueba-imgbb'); await snap(page, 'imgbb')
  await page.getByRole('button', { name: 'Guardar clave' }).click()
  ok('la clave se guarda', await notice(page, /guardada y cifrada en esta computadora/) && !(await page.content()).includes('prueba-imgbb'))
  await page.getByRole('button', { name: 'Borrar', exact: true }).click()
  ok('y se borra', await until(() => page.getByText('Falta tu clave de ImgBB').isVisible()))

  await page.getByRole('radio', { name: /S3/ }).click(); await sleep(200)
  for (const [l, v] of [['Servidor', 'nada'], ['Región', 'auto'], ['Espacio (bucket)', 'fotos'], ['Identificador de la clave', 'id-prueba']]) { await page.getByRole('textbox', { name: l }).fill(v); await page.keyboard.press('Tab') }
  ok('dirección mala: avisa y no guarda', await notice(page, /empiece con https/) && (await settings(main)).share.s3.endpoint === '')
  await page.getByRole('textbox', { name: 'Servidor' }).fill(base); await page.keyboard.press('Tab')
  await page.locator('input[type=password]').fill('secreta-prueba'); await page.keyboard.press('Enter')
  ok('S3 listo', await until(async () => !(await page.getByText('Todavía no se puede usar').isVisible()))); await snap(page, 's3')
  await nav(page, 'Editor'); await up()
  ok('sube a S3 firmado', await until(() => got.some(g => g.method === 'PUT' && /^\/fotos\//.test(g.url) && /X-Amz-Signature=/.test(g.url))), got)
  await nav(page, 'Compartir'); await page.getByRole('switch').click()
  ok('acortar se guarda', await until(async () => (await settings(main)).share.shorten))
  await page.getByRole('radio', { name: /S3/ }).focus(); await page.keyboard.press('ArrowUp')
  ok('flechas cambian el destino', await until(async () => (await settings(main)).share.host === 'imgbb'), (await settings(main)).share.host)
  ok('sin errores', a.problems.length === 0, a.problems)
  await a.quit()
})

await part('elegir servicio', async () => {
  const a = await launch(out, tmp), { page, main, test } = a
  await page.addStyleTag({ content: BACK }); await a.size(1160, 760); await a.theme('light')
  const [id, second] = await seed(a, [{ title: 'Primera' }, { title: 'Segunda' }])
  // Nada sale a internet: se anota a dónde iría. El cuadro del sistema no tiene que aparecer
  await main(({ dialog }) => {
    const { uploader } = globalThis.__app; globalThis.__up = []; globalThis.__asked = 0
    uploader.upload = async host => { globalThis.__up.push(host); return { url: `https://ejemplo.test/${globalThis.__up.length}`, deleteUrl: null, expiresAt: null } }
    dialog.showMessageBox = async () => { globalThis.__asked++; return { response: 1 } }
  })
  const ups = () => main(() => globalThis.__up), asks = () => main(() => globalThis.__asked), waiting = () => main(() => globalThis.__app.hostChoice.waiting())
  const ask = page.getByText('Elegí a dónde subir la captura'), send = page.getByRole('button', { name: /^Aceptar y subir/ })
  ok('de fábrica viene tmpfiles.org, sin permiso', (await settings(main)).share.host === 'tmpfiles' && (await settings(main)).share.accepted.length === 0)

  await nav(page, 'Configuración')
  const set = page.getByText('tmpfiles.org. 2 días'); await set.scrollIntoViewIfNeeded()
  ok('Configuración lo dice y ofrece los recomendados', await set.isVisible() && await page.getByText('(recomendado)').count() === 1 && await page.getByText('BasePic', { exact: true }).isVisible()); await snap(page, 'subida-configuracion')
  await page.getByRole('button', { name: 'Backblaze B2' }).click(); ok('con enlaces', await until(async () => (await test()).opened.at(-1) === 'https://www.backblaze.com/cloud-storage'), (await test()).opened)

  await main((_, id) => { globalThis.__app.full.open({ section: 'editor', captureId: id }) }, id); await page.getByText('1200 × 760 px').waitFor()
  const up = bar(page, 'Herramientas').getByRole('button', { name: /^Subir/ }); await up.click()
  ok('la primera vez lo muestra marcado y deja elegir', await until(() => ask.isVisible()) && await page.getByRole('button', { name: 'Aceptar y subir a tmpfiles.org' }).isEnabled() && await waiting() === 1 && (await ups()).length === 0); await sleep(300); await snap(page, 'subida-elegir')
  await a.size(500, 560); await snap(page, 'subida-elegir-500'); await a.size(1160, 760)
  await page.getByRole('radio', { name: /ImgBB/ }).click()
  ok('ImgBB muestra los pasos y todavía no deja', await page.getByText('Creá una cuenta en ImgBB').isVisible() && await send.isDisabled()); await sleep(200); await snap(page, 'subida-imgbb'); await a.theme('dark'); await snap(page, 'subida-imgbb-oscuro'); await a.theme('light')
  await page.getByRole('button', { name: 'Abrir la página de la clave' }).click(); ok('cada paso abre su página', await until(async () => (await test()).opened.at(-1) === 'https://api.imgbb.com/'))
  await page.locator('input[type=password]').fill('prueba'); await page.keyboard.press('Enter')
  ok('con la clave ya se puede, y los pasos se guardan', await until(() => send.isEnabled()) && !(await page.getByText('Creá una cuenta en ImgBB').isVisible()))
  await page.getByRole('radio', { name: /BasePic/ }).click(); ok('dice a quién se manda', await page.getByRole('button', { name: 'Aceptar y subir a BasePic' }).isVisible()); await sleep(200); await snap(page, 'subida-basepic')
  ok('nada salió todavía', (await ups()).length === 0)
  await send.click()
  ok('sube, vuelve al editor y avisa', await notice(page, 'Enlace copiado') && await page.getByText('1200 × 760 px').isVisible() && (await ups()).join() === 'basepic' && (await test()).text.at(-1) === 'https://ejemplo.test/1', await ups())
  ok('el permiso queda guardado, sin otra pregunta', (await settings(main)).share.accepted.join() === 'basepic' && await asks() === 0)
  await up.click(); ok('la segunda sube directo', await until(async () => (await ups()).length === 2) && await waiting() === 0)

  // El servicio no la recibe: dice por qué y deja elegir otro, sin perder el que estaba
  await main(() => { const { uploader } = globalThis.__app, real = uploader.upload; let n = 0; uploader.upload = async host => { if (n++ < 2) { throw new Error('BasePic pausó las subidas por un tiempo.') } return real(host) } })
  const other = page.getByRole('button', { name: 'Elegir otro servicio' })
  await up.click(); ok('si el servicio falla, dice por qué y ofrece otro', await notice(page, 'BasePic pausó las subidas') && await other.isVisible()); await snap(page, 'subida-fallo')
  await other.click(); ok('lleva a elegir', await until(() => ask.isVisible()) && await waiting() === 1); await page.getByRole('radio', { name: /tmpfiles/ }).click(); await page.getByRole('button', { name: 'Aceptar y subir a tmpfiles.org' }).click()
  ok('si el otro también falla, se puede seguir', await until(() => other.isVisible())); await other.click(); await until(() => ask.isVisible()); await send.click()
  ok('y al final sube', await until(async () => (await ups()).join() === 'basepic,basepic,tmpfiles'), await ups())
  await main(() => { globalThis.__up.length = 2; globalThis.__app.settings.set({ share: { host: 'basepic' } }) })
  // Lo mismo desde el aviso flotante, que es donde lo cuenta Lite
  await main(() => { const { uploader } = globalThis.__app, real = uploader.upload; let n = 0; uploader.upload = async host => { if (!n++) throw new Error('BasePic pausó las subidas por un tiempo.'); return real(host) } })
  await main((_, id) => { void globalThis.__app.actions.runAll(id, ['save', 'upload']) }, id); const toast = await until(() => a.app.windows().find(w => w.url().includes('/toast/')))
  const again = toast.getByRole('button', { name: 'Elegir otro servicio' }); ok('el aviso flotante también lo ofrece', await until(() => again.isVisible())); await sleep(300); await snap(toast, 'subida-fallo-aviso')
  await again.click(); ok('y abre Compartir', await until(() => ask.isVisible()) && await waiting() === 1 && await main(() => globalThis.__app.toast.current() === null)); await page.getByRole('button', { name: 'No subir' }).click()
  ok('desistir no avisa nada', await until(async () => await waiting() === 0) && await sleep(300).then(() => main(() => globalThis.__app.toast.current() === null)))
  // Desde el aviso, con algo recién dibujado que el editor todavía no guardó
  await main(() => { const { uploader, exporter } = globalThis.__app, real = uploader.upload, encode = exporter.encode; let n = 0; uploader.upload = async host => { if (!n++) throw new Error('BasePic pausó las subidas por un tiempo.'); return real(host) }; exporter.encode = (px, ...r) => { globalThis.__red = px.data.reduce((n, _, i, d) => n + (i % 4 === 0 && d[i] > 200 && d[i + 1] < 60 ? 1 : 0), 0); return encode(px, ...r) } })
  await nav(page, 'Editor'); await main((_, id) => { void globalThis.__app.actions.runAll(id, ['upload']) }, id); await until(() => again.isVisible())
  const red = await main(() => globalThis.__red); await page.keyboard.press('r'); const stage = await page.locator('.stage canvas').first().boundingBox(); await page.mouse.move(stage.x + 200, stage.y + 150); await page.mouse.down(); await page.mouse.move(stage.x + 300, stage.y + 220); await page.mouse.move(stage.x + 420, stage.y + 300); await page.mouse.up()
  await again.click(); await until(() => ask.isVisible()); await send.click(); await until(async () => (await ups()).length === 3)
  ok('sube lo que se ve en el editor, con lo último', red === 0 && await main(() => globalThis.__red) > 100, [red, await main(() => globalThis.__red)])
  await page.keyboard.press('Control+KeyZ'); await main(() => { globalThis.__up.length = 2 }); await nav(page, 'Editor')

  // Irse, cerrar la ventana o tocar No subir cancelan, y el botón vuelve a servir
  const clear = () => main(() => { globalThis.__app.settings.set({ share: { host: '' } }) })
  await clear(); await up.click(); await until(() => ask.isVisible()); await nav(page, 'Historial')
  ok('irse a otra parte cancela', await until(async () => await waiting() === 0) && await page.getByText('Elegí a dónde subir').count() === 0)
  await nav(page, 'Editor'); await up.click(); await until(() => ask.isVisible()); await page.getByRole('button', { name: 'No subir' }).click()
  ok('No subir vuelve al editor', await until(() => up.isVisible()) && await waiting() === 0)
  await up.click(); await until(() => ask.isVisible()); await main(() => { globalThis.__app.full.window().close() })
  ok('cerrar la ventana también', await until(async () => await waiting() === 0)); await main(() => { globalThis.__app.full.open() })
  ok('y no subió ninguna', (await ups()).length === 2)

  // Dos capturas directas, con la ventana cerrada
  await main(() => { globalThis.__app.full.window().close() })
  await main((_, ids) => { for (const id of ids) void globalThis.__app.actions.runAll(id, ['upload']) }, [id, second])
  ok('desde un atajo se abre la ventana y se juntan', await until(() => page.getByText('Elegí a dónde subir las 2 capturas').isVisible()) && await main(() => globalThis.__app.full.window().isVisible()))
  await page.getByRole('radio', { name: /BasePic/ }).click(); await until(() => send.isEnabled()); await send.click()
  ok('suben las dos', await until(async () => (await ups()).length === 4), await ups())
  ok('y se copian los dos enlaces', await until(async () => (await test()).text.at(-1) === 'https://ejemplo.test/3\nhttps://ejemplo.test/4'), (await test()).text.at(-1))

  // Otra captura que se abre sola mientras una espera no la cancela
  await clear(); await nav(page, 'Editor'); await main((_, id) => { void globalThis.__app.actions.runAll(id, ['edit', 'upload']) }, id); await until(() => ask.isVisible())
  await main((_, id) => { void globalThis.__app.actions.runAll(id, ['edit', 'upload']) }, second)
  ok('abrir otra en el editor no cancela la que espera', await until(() => page.getByText('Elegí a dónde subir las 2 capturas').isVisible()) && await waiting() === 2); await sleep(400); ok('y sigue esperando', await waiting() === 2)
  // Con las flechas se parte de la que tiene el foco, aunque no haya ninguna elegida
  const radio = page.getByRole('radio'); await radio.first().focus(); await page.keyboard.press('ArrowUp')
  ok('flecha arriba va a la última', await until(async () => (await settings(main)).share.host === 's3'), (await settings(main)).share.host)
  await a.size(500, 560); await clear(); await sleep(200); await page.getByRole('radio', { name: /S3/ }).click(); await sleep(900); await snap(page, 'subida-s3-500')
  const clear500 = await page.evaluate(() => { const head = document.querySelector('[data-host=s3]').getBoundingClientRect(), bar = document.querySelector('.ask').getBoundingClientRect(); return [Math.round(bar.bottom), Math.round(head.top), innerHeight] })
  ok('el aviso fijo no tapa el servicio elegido', clear500[1] >= clear500[0] && clear500[1] < clear500[2], clear500); await a.size(1160, 760)
  await page.getByRole('radio', { name: /BasePic/ }).click(); await page.getByRole('button', { name: 'No subir' }).click(); await until(async () => await waiting() === 0)

  // Mirar los pasos de otro no cambia el que ya anda
  await nav(page, 'Configuración'); const steps = page.locator('.setting').filter({ hasText: 'ImgBB (recomendado)' }).getByRole('button', { name: 'Ver los pasos' }); await steps.scrollIntoViewIfNeeded(); await snap(page, 'subida-configuracion-elegido')
  for (const w of [600, 700]) { await a.size(w, 760); await steps.scrollIntoViewIfNeeded(); await sleep(150); await snap(page, `subida-configuracion-${w}`)
    const text = await page.locator('.setting').filter({ hasText: 'Almacenamiento S3' }).locator('.text').first().boundingBox(); ok(`a ${w} px el texto de S3 tiene lugar`, text.width > 180, text) }
  await a.size(1160, 760); await steps.click(); await page.getByText('Creá una cuenta en ImgBB').waitFor(); await sleep(500); await snap(page, 'subida-mirar')
  ok('ver los pasos no cambia el servicio', (await settings(main)).share.host === 'basepic' && await page.getByText('Mientras tanto se sigue usando BasePic').isVisible())
  await page.getByRole('button', { name: 'Elegir ImgBB' }).click(); ok('elegirlo sí', await until(async () => (await settings(main)).share.host === 'imgbb'))
  await page.getByRole('button', { name: 'Borrar', exact: true }).click(); await page.getByText('Todavía no se puede usar').waitFor(); await sleep(700); await page.getByRole('switch').first().scrollIntoViewIfNeeded(); await sleep(300)
  const top = () => page.getByRole('switch').first().evaluate(e => Math.round(e.getBoundingClientRect().top)), was = await top()
  await page.getByRole('switch').first().click(); await sleep(700); ok('cambiar otra opción no mueve la página', Math.abs(await top() - was) < 3, [was, await top()])
  ok('sin errores', a.problems.length === 0, a.problems)
  await a.quit()

  const b = await launch(out, tmp, { history: { enabled: false } }); await b.page.addStyleTag({ content: BACK }); await b.size(1160, 760)
  const loose = await seed(b, [{ title: 'Una' }, { title: 'Dos' }])
  await b.main((_, ids) => { for (const id of ids) void globalThis.__app.actions.runAll(id, ['upload']) }, loose)
  await b.page.getByText('Elegí a dónde subir las 2 capturas').waitFor(); await b.page.getByRole('button', { name: 'No subir' }).click(); await sleep(400); await nav(b.page, 'Editor')
  ok('sin historial, cancelar no pierde ninguna', await until(() => b.page.getByText('Quedaron 2 capturas sin abrir').isVisible()) && /^No se subieron 2 capturas/.test(await b.main(() => globalThis.__app.toast.current()?.title ?? '')))
  await b.page.getByRole('button', { name: 'Abrir la primera' }).click(); ok('y se pueden abrir', await until(() => b.page.getByText('Quedó otra captura sin abrir').isVisible()))
  await b.page.getByRole('button', { name: 'Descartarla' }).click()
  // Dibujar, y subirla con el botón del aviso flotante: al cerrarla no puede decir que se pierde
  await b.main(() => { const { uploader } = globalThis.__app; let n = 0; uploader.upload = async () => { if (!n++) throw new Error('No quiso.'); return { url: 'https://ejemplo.test/1', deleteUrl: null, expiresAt: null } }; uploader.consent = async () => true; globalThis.__app.settings.set({ share: { host: 'basepic' } }) })
  await b.main((_, id) => { void globalThis.__app.actions.runAll(id, ['upload']) }, loose[0]); const t = await until(() => b.app.windows().find(w => w.url().includes('/toast/'))), retry = t.getByRole('button', { name: 'Elegir otro servicio' }); await until(() => retry.isVisible())
  await b.page.keyboard.press('r'); const c = await b.page.locator('.stage canvas').first().boundingBox(); await b.page.mouse.move(c.x + 200, c.y + 150); await b.page.mouse.down(); await b.page.mouse.move(c.x + 300, c.y + 220); await b.page.mouse.move(c.x + 420, c.y + 300); await b.page.mouse.up()
  await retry.click(); await b.page.getByRole('button', { name: /^Aceptar y subir/ }).click(); await until(() => b.main(() => globalThis.__test.text.at(-1) === 'https://ejemplo.test/1')); await sleep(300)
  await b.page.getByRole('button', { name: 'Nueva captura o cerrar esta' }).click(); await b.page.getByRole('menuitem', { name: /Cerrar esta captura/ }).click()
  ok('subida desde el aviso, se cierra sin preguntar', await until(() => b.page.getByText('No hay ninguna captura abierta').isVisible())); await b.quit()
})

await part('salir', async () => {
  const open = async (more, w = 320) => {
    const a = await launch(out, tmp, { history: { enabled: false }, ...more }), { page, main } = a
    await page.addStyleTag({ content: BACK }); await a.size(1160, 760); await a.theme('light')
    const add = (w, objs = 0) => main(async (_, [w, objs]) => { const { captures, full } = globalThis.__app, px = () => ({ width: w, height: 200, data: new Uint8Array(w * 200 * 4).fill(200) }), { id } = await captures.add({ base: px(), doc: { v: 1, crop: { x: 0, y: 0, w, h: 200 }, turns: 0, scale: 1, objs: objs ? [{ id: 'a', t: 'arrow', a: { x: 20, y: 20 }, b: { x: 90, y: 90 }, color: '#e81123', width: 4, heads: 1 }] : [] }, flat: objs ? px() : null, meta: { mode: 'region', app: '', title: '', scaleFactor: 1, region: null } }); full.open({ section: 'editor', captureId: id }); return id }, [w, objs])
    const id = await add(w); await page.getByText(`${w} × 200 px`).waitFor(); await sleep(200)
    const draw = async () => { await bar(page, 'Herramientas').getByRole('button', { name: /^Flecha/ }).click(); const b = await page.locator('.stage canvas').first().boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2; await page.mouse.move(x - 60, y - 30); await page.mouse.down(); await page.mouse.move(x, y); await page.mouse.move(x + 60, y + 30); await page.mouse.up() }
    const gone = new Promise(r => a.app.process().once('exit', r)), leave = () => main(() => { setTimeout(() => globalThis.__app.quit(), 0) })
    return { ...a, id, add, draw, leave, ends: () => Promise.race([gone, sleep(8000).then(() => 'abierta')]), alive: async () => { await sleep(700); return a.app.process().exitCode === null }, box: page.getByRole('dialog', { name: 'Hay cambios sin guardar' }), files: () => { const f = join(a.ud, 'capturas'); return existsSync(f) ? readdirSync(f) : [] } }
  }
  const cases = {
    async 'sin cambios'() { const a = await open(); await a.leave(); ok('sin cambios sale sin preguntar', await a.ends() === 0) },
    async 'con historial'() {
      const a = await open({ history: { enabled: true } }); await a.draw(); await a.leave()
      ok('con historial guarda solo y sale', await a.ends() === 0)
      const b = await launch(out, tmp, {}, a.ud); ok('y el último trazo quedó', await b.main(async (_, id) => (await globalThis.__app.captures.get(id)).doc.objs.length, a.id) === 1); await b.quit()
    },
    async 'con cambios'() {
      const a = await open(); await a.draw(); await nav(a.page, 'Compartir'); await a.main(() => { globalThis.__app.full.window().close() }); await a.leave()
      ok('con cambios muestra la ventana y pregunta', await until(() => a.box.isVisible()) && await a.main(() => globalThis.__app.full.window().isVisible())); await sleep(300); await snap(a.page, 'salir-pregunta')
      await a.leave(); ok('pedirlo de nuevo no pregunta dos veces', await a.alive() && await a.box.count() === 1)
      await a.box.getByRole('button', { name: 'Seguir editando' }).click(); ok('Seguir editando no cierra', await a.alive() && await a.page.getByText('1 objeto', { exact: true }).isVisible())
      await a.main(({ app }) => { setTimeout(() => app.quit(), 0) }); ok('Cmd+Q también pregunta', await until(() => a.box.isVisible()))
      ok('Enter no pierde nada: el foco va a guardar', await a.page.evaluate(() => document.activeElement?.textContent.trim()) === 'Guardar y salir')
      await a.box.getByRole('button', { name: 'Salir sin guardar' }).click(); ok('Salir sin guardar cierra', await a.ends() === 0 && a.files().length === 0)
    },
    async 'guardar'() {
      const a = await open(); await a.draw(); await sleep(1100)
      await a.main(() => { const { exporter } = globalThis.__app; globalThis.__save = exporter.save; exporter.save = async () => { throw new Error('Disco lleno.') } })
      await a.leave(); await until(() => a.box.isVisible()); await a.box.getByRole('button', { name: 'Guardar y salir' }).click()
      ok('si no se puede guardar lo dice y no cierra', await until(() => a.box.getByText('Disco lleno.').isVisible()) && await a.alive()); await snap(a.page, 'salir-error')
      await a.main(() => { globalThis.__app.exporter.save = globalThis.__save }); await a.box.getByRole('button', { name: 'Guardar y salir' }).click()
      ok('Guardar y salir guarda y cierra', await a.ends() === 0 && a.files().length === 1, a.files())
    },
    async 'las que esperan'() {
      const a = await open(); await a.draw(); await a.add(360, 1)
      const other = a.page.getByRole('dialog', { name: 'Esta captura no está en el historial' }); await until(() => other.isVisible()); await other.getByRole('button', { name: 'Seguir editando' }).click(); await sleep(300)
      await a.leave(); ok('cuenta también la que quedó sin abrir', await until(() => a.box.getByText('Quedó una captura sin abrir').isVisible())); await snap(a.page, 'salir-otra')
      await a.box.getByRole('button', { name: 'Guardar y salir' }).click(); ok('y guarda las dos', await a.ends() === 0 && a.files().length === 2, a.files())
    },
    async 'otra pregunta abierta'() {
      const a = await open(); await a.draw(); await a.add(360, 1); await until(() => a.page.getByRole('dialog', { name: 'Esta captura no está en el historial' }).isVisible())
      await a.leave(); ok('con otra pregunta abierta, cuenta las dos', await until(() => a.box.getByText('Quedó una captura sin abrir').isVisible()))
      // Y con esta abierta llega otra más
      await a.add(400, 1); await sleep(400); await a.box.getByRole('button', { name: 'Guardar y salir' }).click()
      ok('si llega otra mientras tanto, vuelve a preguntar', await until(async () => a.files().length === 2 && await a.box.isVisible()) && await a.alive(), a.files())
      await a.box.getByRole('button', { name: 'Guardar y salir' }).click(); ok('y no se pierde ninguna', await a.ends() === 0 && a.files().length === 3, a.files())
    },
    async 'falla una'() {
      const a = await open(); await a.draw(); await a.add(360, 1); const other = a.page.getByRole('dialog', { name: 'Esta captura no está en el historial' }); await until(() => other.isVisible()); await other.getByRole('button', { name: 'Seguir editando' }).click(); await sleep(300)
      await a.main(() => { const { exporter } = globalThis.__app, save = exporter.save; let n = 0; exporter.save = (...x) => ++n === 2 ? Promise.reject(new Error('Disco lleno.')) : save(...x) })
      await a.leave(); await until(() => a.box.isVisible()); const go = a.box.getByRole('button', { name: 'Guardar y salir' }); await go.click(); await until(() => a.box.getByText('Disco lleno.').isVisible()); await go.click()
      ok('al reintentar no repite la que ya guardó', await a.ends() === 0 && a.files().length === 2, a.files())
    },
    async 'borrar lo dibujado'() { const a = await open(); await a.draw(); await a.page.getByText('1 objeto', { exact: true }).waitFor(); await a.page.keyboard.press('Delete'); await sleep(1100); await a.leave(); ok('dibujar y borrar no pregunta', await a.ends() === 0) },
    async 'ya copiada en Lite'() {
      const a = await open(); await a.main(async () => { const { captures, actions } = globalThis.__app, px = () => ({ width: 360, height: 200, data: new Uint8Array(288000).fill(200) }), { id } = await captures.add({ base: px(), doc: { v: 1, crop: { x: 0, y: 0, w: 360, h: 200 }, turns: 0, scale: 1, objs: [{ id: 'a', t: 'arrow', a: { x: 20, y: 20 }, b: { x: 90, y: 90 }, color: '#e81123', width: 4, heads: 1 }] }, flat: px(), meta: { mode: 'region', app: '', title: '', scaleFactor: 1, region: null } }); await actions.runAll(id, ['copy', 'edit']) })
      await a.page.getByText('360 × 200 px').waitFor(); await sleep(300); await a.leave(); ok('ya copiada desde Lite, no pregunta', await a.ends() === 0)
    },
    async 'subiendo'() {
      const a = await open(); await a.main(async () => { const { captures, actions, uploader, settings } = globalThis.__app; settings.set({ share: { host: 'basepic', accepted: ['basepic'] } }); uploader.upload = () => new Promise(() => {}); const { id } = await captures.add({ base: { width: 50, height: 40, data: new Uint8Array(8000).fill(200) }, doc: { v: 1, crop: { x: 0, y: 0, w: 50, h: 40 }, turns: 0, scale: 1, objs: [] }, flat: null, meta: { mode: 'region', app: '', title: '', scaleFactor: 1, region: null } }); void actions.runAll(id, ['upload']) })
      await sleep(400); await a.leave(); ok('con una subida en curso pregunta', await until(() => a.box.isVisible())); await a.box.getByRole('button', { name: 'Salir sin guardar' }).click(); ok('y se puede salir igual', await a.ends() === 0)
    },
    async 'deshacer'() { const a = await open(); await a.draw(); await a.page.getByText('1 objeto', { exact: true }).waitFor(); await sleep(1100); await a.page.keyboard.press('Control+z'); await sleep(1100); await a.leave(); ok('dibujar y deshacer no pregunta', await a.ends() === 0 && a.files().length === 0) },
    async 'recorte'() {
      const a = await open(); await bar(a.page, 'Herramientas').getByRole('button', { name: /^Recortar/ }).click(); await sleep(200)
      await a.page.evaluate(() => document.activeElement?.blur()); const b = await a.page.locator('.stage canvas').first().boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2
      await a.page.mouse.move(x - 160, y - 100); await a.page.mouse.down(); await a.page.mouse.move(x - 100, y - 60, { steps: 4 }); await a.page.mouse.up(); await sleep(200); await snap(a.page, 'salir-recorte')
      await a.leave(); ok('un recorte sin aplicar cuenta como cambio', await until(() => a.box.isVisible())); await a.box.getByRole('button', { name: 'Guardar y salir' }).click(); await a.ends()
      const png = a.files().length === 1 ? readFileSync(join(a.ud, 'capturas', a.files()[0])) : null; ok('y se guarda recortado', png !== null && png.readUInt32BE(16) < 320, png?.readUInt32BE(16))
    },
    async 'disco'() {
      const a = await open({ history: { enabled: true } }), img = join(a.ud, 'historial', 'img'); await sleep(500)
      const state = t => until(() => a.page.getByRole('status').getByText(t, { exact: true }).isVisible())
      rmSync(img, { recursive: true }); writeFileSync(img, ''); await a.draw()
      ok('la barra de estado no dice Guardado', await state('No se pudo escribir en el disco') && await a.page.getByText('Guardado', { exact: true }).count() === 0); await snap(a.page, 'disco-lleno')
      rmSync(img); await a.main(() => globalThis.__app.captures.flush()); ok('cuando se puede, lo escribe y lo dice', await state('Guardado') && readdirSync(img).length > 0)
      rmSync(img, { recursive: true }); writeFileSync(img, ''); await a.draw(); await a.leave()
      ok('con historial, si el disco no deja escribir, pregunta', await until(() => a.box.getByText('no se pudieron escribir en el historial').isVisible())); await snap(a.page, 'salir-disco')
      await a.box.getByRole('button', { name: 'Guardar y salir' }).click(); ok('y deja guardarla en un archivo', await a.ends() === 0 && a.files().length === 1, a.files())
    },
    async 'subida en espera'() {
      const a = await open(); await a.main(async () => { const { captures, actions } = globalThis.__app, { id } = await captures.add({ base: { width: 50, height: 40, data: new Uint8Array(8000).fill(200) }, doc: { v: 1, crop: { x: 0, y: 0, w: 50, h: 40 }, turns: 0, scale: 1, objs: [] }, flat: null, meta: { mode: 'region', app: '', title: '', scaleFactor: 1, region: null } }); void actions.runAll(id, ['upload']) })
      const waits = a.page.getByText('Elegí a dónde subir la captura'); await waits.waitFor(); await a.leave()
      ok('con una subida en espera también pregunta', await until(() => a.box.getByText('todavía no se terminó de subir').isVisible())); await snap(a.page, 'salir-subida')
      await a.box.getByRole('button', { name: 'No salir' }).click(); await sleep(300); ok('No salir la deja esperando', await waits.isVisible() && await a.main(() => globalThis.__app.hostChoice.waiting()) === 1)
      const next = a.app.waitForEvent('window', { timeout: 15000 }); await a.main(() => { globalThis.__app.full.window().webContents.forcefullyCrashRenderer() }); await sleep(300); await a.leave()
      const p = await next, box = p.getByRole('dialog', { name: 'Hay cambios sin guardar' }); ok('y con la ventana caída la vuelve a abrir para preguntar', await until(() => box.isVisible(), 8000))
      await box.getByRole('button', { name: 'Guardar y salir' }).click(); ok('y la guarda', await a.ends() === 0 && a.files().length === 1, a.files())
    },
    async 'ya copiada'() { const a = await open(); await a.draw(); await a.page.keyboard.press('Control+c'); await until(async () => (await a.test()).images === 1); await sleep(300); await a.leave(); ok('ya copiada, sale sin preguntar', await a.ends() === 0) },
    async 'colgada'() { const a = await open(); await a.main(() => { globalThis.__app.full.window().webContents.forcefullyCrashRenderer() }); await sleep(300); await a.leave(); ok('con la ventana caída igual se puede salir', await a.ends() === 0) }
  }
  // De a pocas: cada una es una app entera
  const list = Object.entries(cases), next = async () => { for (let c; (c = list.shift());) await one(c) }, one = async ([name, fn]) => { try { await fn() } catch (e) { ok(`salir, ${name}: ${e.message.split('\n').slice(0, 4).join(' | ')}`, false) } }
  await Promise.all([next(), next(), next(), next()])
})

await part('configuración y novedades', async () => {
  const a = await launch(out, tmp), { page, main, test } = a
  await page.addStyleTag({ content: BACK }); await a.size(1160, 760); await a.theme('light')
  ok('punto en Novedades', await page.locator('nav').getByRole('button', { name: /Novedades/ }).locator('.dot').count() === 1)
  await nav(page, 'Novedades')
  ok('se va al verlas', await until(async () => await page.locator('nav .dot').count() === 0) && await page.getByText(/^Versión 0/).isVisible())
  await nav(page, 'Configuración')
  const card = t => page.locator('.setting').filter({ has: page.getByText(t, { exact: true }) })
  const flat = (o, p = '') => Object.entries(o).flatMap(([k, v]) => v && typeof v === 'object' && !Array.isArray(v) ? flat(v, `${p}${k}.`) : [[p + k, v]])
  const read = async key => new Map(flat(await settings(main))).get(key)
  for (const [t, key] of [['Incluir el puntero', 'capture.includeCursor'], ['Lupa al elegir la zona', 'capture.magnifier'], ['Líneas de guía', 'capture.crosshair'], ['Guardar también al copiar', 'liteAutoSave'], ['Leer el texto de cada captura', 'history.readText'],
    ['Conservar el original de lo que ocultás', 'history.keepOriginal'], ['Guardar el historial', 'history.enabled'], ['Avisos después de capturar', 'ui.toast'], ['Abrir al iniciar sesión', 'ui.launchAtLogin']]) {
    const was = await read(key)
    await card(t).getByRole('switch').click()
    ok(t, await until(async () => await read(key) === !was, 1500))
    await card(t).getByRole('switch').click()
    if (key === 'history.keepOriginal') {
      await page.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click(); await sleep(200)
      ok('apagar los originales pregunta antes, y cancelar los deja', await read(key) === true && await card(t).getByRole('switch').getAttribute('aria-checked') === 'true')
      await card(t).getByRole('switch').click(); await sleep(250); await snap(page, 'config-originales'); await page.getByRole('dialog').getByRole('button', { name: 'Apagar y borrar' }).click()
    }
    ok(`${t}, de vuelta`, await until(async () => await read(key) === was, 1500))
  }
  await card('Formato del color').getByRole('combobox').click(); await page.getByRole('option', { name: 'RGB' }).click()
  ok('formato del color', await until(async () => await read('capture.colorFormat') === 'rgb'))
  await card('Esperar antes de capturar').getByRole('radio', { name: '5 s' }).click()
  ok('espera de los atajos', await until(async () => await read('capture.delay') === 5))
  const list = page.getByRole('list', { name: 'Acciones automáticas en orden' })
  await list.getByText('Fijar en la pantalla').click()
  ok('agrega una acción al final', await until(async () => (await read('direct')).at(-1) === 'pin'), await read('direct'))
  await page.getByRole('button', { name: 'Subir «Fijar en la pantalla»' }).click()
  ok('cambia el orden', await until(async () => (await read('direct')).at(-2) === 'pin')); await sleep(250); await snap(page, 'acciones')
  await main((_, f) => { globalThis.__test.folder = f }, tmp)
  await page.getByRole('button', { name: 'Cambiar', exact: true }).first().click()
  ok('carpeta', await until(async () => (await read('output.folder')).toLowerCase().replaceAll('\\', '/') === tmp.toLowerCase().replaceAll('\\', '/')), await read('output.folder'))
  await page.getByRole('button', { name: 'Mostrar', exact: true }).click(); ok('mostrar carpeta', await until(async () => (await test()).shown.length === 1))
  const name = card('Nombre de los archivos')
  await name.getByRole('textbox').fill('a {nada}'); await page.keyboard.press('Tab')
  const bad = await name.getByRole('alert').count() > 0 || /no existe/i.test(await name.innerText())
  ok('plantilla mala avisa y no se guarda', bad && await read('output.template') !== 'a {nada}', [bad, await name.innerText()])
  await name.getByRole('textbox').fill('Foto '); await name.getByRole('button', { name: /{contador}/ }).click()
  ok('el botón agrega la variable y guarda', await until(async () => /^Foto {contador}/.test(await read('output.template'))), await read('output.template'))
  ok('muestra el ejemplo', /Foto 0*1\.png/.test(await name.innerText()), await name.innerText())
  await card('Próximo número').getByRole('textbox').or(card('Próximo número').getByRole('spinbutton')).fill('41'); await page.keyboard.press('Enter')
  ok('contador', await until(async () => await read('output.counter') === 41)); await snap(page, 'plantilla')
  await card('Formato').getByRole('combobox').or(card('Formato').getByRole('button')).first().click(); await sleep(150); await snap(page, 'formatos'); await page.getByRole('option', { name: /^JPG/ }).click()
  ok('formato', await until(async () => await read('output.format') === 'jpg'))
  await card('Calidad del JPG').getByRole('slider').focus(); await page.keyboard.press('ArrowLeft')
  ok('calidad', await until(async () => await read('output.jpgQuality') === 91), await read('output.jpgQuality'))
  await card('Cantidad máxima').locator('input').click(); await page.keyboard.press('PageDown')
  ok('bajar la cantidad pregunta antes', await notice(page, /¿Guardar solo 1 captura\?/) && await read('history.maxItems') === 500); await sleep(200); await snap(page, 'config-cantidad')
  await page.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click(); await sleep(200)
  ok('y cancelar deja la que estaba', await card('Cantidad máxima').locator('input').inputValue() === '500' && await read('history.maxItems') === 500)
  await card('Cantidad máxima').locator('input').fill('200'); await page.keyboard.press('Enter')
  await page.getByRole('dialog').getByRole('button', { name: 'Cambiar' }).click()
  ok('cantidad', await until(async () => await read('history.maxItems') === 200))
  await card('Idioma del texto').getByRole('combobox').click(); await page.getByRole('option', { name: 'Inglés' }).click()
  ok('idioma', await until(async () => await read('ocr.language') === 'en'))
  await card('Idioma del texto').getByRole('button', { name: /Idiomas de Windows/ }).click(); ok('idiomas de Windows', await until(async () => (await test()).opened.includes('ms-settings:regionlanguage')))
  await card('Tema').getByRole('combobox').or(card('Tema').getByRole('button')).first().click(); await page.getByRole('option', { name: 'Oscuro' }).click()
  ok('tema', await until(() => page.evaluate(() => document.documentElement.dataset.theme === 'dark')))
  for (const t of ['Privacidad', 'Licencias']) { await card(t).getByRole('button').click(); await page.locator('.prose').waitFor(); await sleep(250); await snap(page, t.toLowerCase()); ok(t, (await page.locator('.prose').innerText()).length > 800); await page.getByRole('button', { name: 'Cerrar' }).click(); await sleep(200) }

  // Actualizaciones: esta copia no las busca, así que se inventan los estados
  await main(({ ipcMain }) => {
    globalThis.__checks = 0
    globalThis.__app.updater.check = async () => { globalThis.__checks++; return { s: 'none', at: Date.now() } }
    globalThis.__app.updater.install = () => { globalThis.__installs = (globalThis.__installs ?? 0) + 1 }
  })
  const push = s => main((_, s) => globalThis.__app.kit.broadcast('updates:state', s), s)
  await main(async ({ ipcMain }) => {
    const info = { name: 'Recortito', version: '0.1.0', platform: 'win32', repo: 'ejemplo/recortito', updateMode: 'auto' }
    ipcMain.removeHandler('app:info'); ipcMain.handle('app:info', () => info)
    ipcMain.removeHandler('updates:check'); ipcMain.handle('updates:check', () => globalThis.__app.updater.check())
    ipcMain.removeHandler('updates:install'); ipcMain.handle('updates:install', () => globalThis.__app.updater.install())
  })
  await page.reload(); await page.waitForSelector('nav'); await page.addStyleTag({ content: BACK }); await nav(page, 'Configuración')
  await page.getByRole('button', { name: 'Buscar ahora' }).click()
  ok('buscar actualizaciones', await notice(page, /Tenés la última versión/) && await main(() => globalThis.__checks === 1))
  for (const [t, key] of [['Actualizar automáticamente', 'updates.auto'], ['Recibir versiones de prueba', 'updates.beta']]) { const was = await read(key); await card(t).getByRole('switch').click(); ok(t, await until(async () => await read(key) === !was)) }
  await page.getByRole('button', { name: 'Página del proyecto' }).click(); ok('página del proyecto', await until(async () => (await test()).opened.includes('https://github.com/ejemplo/recortito')))
  await nav(page, 'Novedades')
  await push({ s: 'downloading', version: '0.2.0', percent: 40 }); await sleep(200); await snap(page, 'descarga')
  await push({ s: 'ready', version: '0.2.0' }); await page.getByRole('button', { name: 'Reiniciar ahora' }).click()
  ok('instalar', await until(() => main(() => globalThis.__installs === 1)))
  await nav(page, 'Configuración')
  await page.getByText('Comprobar el atajo de captura').click()
  ok('se puede volver a la bienvenida', await notice(page, /Te damos la bienvenida/))
  await page.getByRole('button', { name: 'Empezar' }).click()
  ok('sin errores', a.problems.length === 0, a.problems)
  const gone = new Promise(r => a.app.process().once('exit', r))
  await nav(page, 'Configuración'); await page.getByRole('button', { name: 'Salir', exact: true }).click()
  ok('Salir cierra la app', await Promise.race([gone, sleep(8000).then(() => 'abierta')]) === 0)
})

await part('sin historial', async () => {
  const a = await launch(out, tmp, { history: { enabled: false }, direct: [], share: { host: 'local', accepted: ['local'], custom: [{ id: 'local', name: 'Prueba', builtin: false, method: 'POST', url: `${base}/subir`, body: 'multipart', fileField: 'file', urlTemplate: '{json:link}', deleteTemplate: '{json:borrar}', notice: '' }] } }), { page, main, test } = a
  await page.addStyleTag({ content: BACK }); await a.size(1160, 760); await a.theme('light')
  const png = async (name, w) => { const f = join(tmp, name); await main(({ nativeImage }, [f, w]) => process.getBuiltinModule('fs').writeFileSync(f, nativeImage.createFromBitmap(Buffer.alloc(w * 200 * 4, 200), { width: w, height: 200 }).toPNG()), [f, w]); return f }
  const first = await png('primera.png', 320), second = await png('segunda.png', 360)
  const bring = async f => { await main((_, f) => { globalThis.__test.openFile = f }, f); await page.keyboard.press('Control+o') }
  const empty = () => page.getByText('No hay ninguna captura abierta').isVisible(), shows = w => until(() => page.getByText(`${w} × 200 px`).isVisible())
  const shut = async () => { await page.getByRole('button', { name: 'Nueva captura o cerrar esta' }).click(); await page.getByRole('menuitem', { name: /Cerrar esta captura/ }).click(); await sleep(250) }
  const dialog = page.getByRole('dialog', { name: 'Esta captura no está en el historial' })
  const draw = async () => { await bar(page, 'Herramientas').getByRole('button', { name: /^Flecha/ }).click(); const b = await page.locator('.stage canvas').first().boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2; await page.mouse.move(x - 60, y - 30); await page.mouse.down(); await page.mouse.move(x, y); await page.mouse.move(x + 60, y + 30); await page.mouse.up(); await sleep(1200) }
  await nav(page, 'Editor')

  const bad = join(tmp, 'rota.png'); writeFileSync(bad, 'nada')
  await bring(bad); const broken = page.locator('.notice.error'); ok('una imagen dañada avisa', await until(() => broken.isVisible()))
  await bring(first); ok('abrir una buena se lleva el error de antes', await shows(320) && await broken.count() === 0)
  await bring(bad); await until(() => broken.isVisible()); await nav(page, 'Compartir'); await sleep(200)
  ok('y cambiar de sección también', await broken.count() === 0); await nav(page, 'Editor')

  ok('la barra de estado no dice Guardado', await page.getByText('No está en el historial', { exact: true }).isVisible() && await page.getByText('Guardado', { exact: true }).count() === 0); await snap(page, 'sin-historial-estado')
  await page.getByRole('button', { name: 'Nueva captura o cerrar esta' }).click(); await sleep(200); await snap(page, 'sin-historial-menu')
  ok('ni el menú dice que queda', await page.getByText('Se pierde: no está en el historial').isVisible()); await page.keyboard.press('Escape')
  await shut(); ok('sin cambios se cierra sin preguntar', await until(empty))
  await bring(first); await shows(320); await draw(); await shut()
  ok('con cambios pregunta', await dialog.isVisible()); await snap(page, 'sin-historial-cerrar')
  await dialog.getByRole('button', { name: 'Seguir editando' }).click(); ok('y se puede seguir', await page.getByText('1 objeto', { exact: true }).isVisible())
  await bring(second); ok('abrir otra encima también pregunta', await until(() => dialog.isVisible())); await dialog.getByRole('button', { name: 'Seguir editando' }).click()
  const other = page.getByRole('button', { name: 'Abrir la otra' }); ok('y la otra queda a mano', await until(() => other.isVisible())); await snap(page, 'sin-historial-otra')
  const copied = async n => { await page.keyboard.press('Control+c'); await until(async () => (await test()).images === n); await sleep(200) }
  await copied(1); await page.locator('.notice').waitFor({ state: 'detached', timeout: 9000 }); ok('y sigue a mano cuando se va el aviso de copiado', await other.isVisible())
  await other.click(); ok('ya copiada la primera, la otra se abre sin preguntar', await shows(360) && await until(async () => await other.count() === 0))

  // Otra más mientras se pregunta: no se pierde ninguna
  const third = await png('tercera.png', 400), fourth = await png('cuarta.png', 440)
  const send = async f => main(async (_, w) => { const { captures, full } = globalThis.__app, data = new Uint8Array(w * 200 * 4).fill(200), { id } = await captures.add({ base: { width: w, height: 200, data }, doc: { v: 1, crop: { x: 0, y: 0, w, h: 200 }, turns: 0, scale: 1, objs: [] }, flat: null, meta: { mode: 'region', app: '', title: '', scaleFactor: 1, region: null } }); full.open({ section: 'editor', captureId: id }) }, f)
  await draw(); await send(400); await until(() => dialog.isVisible()); await send(440); await sleep(300)
  ok('una sola pregunta', await dialog.count() === 1 && await dialog.isVisible()); await dialog.getByRole('button', { name: 'Seguir editando' }).click(); await sleep(200)
  ok('las dos quedan esperando', await page.getByText('Quedaron 2 capturas sin abrir.').isVisible() && !(await dialog.isVisible())); await snap(page, 'sin-historial-dos')
  await a.size(500, 560); await snap(page, 'sin-historial-dos-500'); await a.size(1160, 760)
  await copied(2); await page.getByRole('button', { name: 'Abrir la primera' }).click(); ok('primero la que llegó antes', await shows(400))
  await shut(); ok('cerrar no pierde la que espera', await until(empty) && await other.isVisible()); await snap(page, 'sin-historial-espera-vacio')
  await other.click(); ok('y después la segunda', await shows(440) && await until(async () => await other.count() === 0))
  await draw(); await bring(second); await until(() => dialog.isVisible()); await dialog.getByRole('button', { name: 'Seguir editando' }).click()
  await page.getByRole('button', { name: 'Descartarla' }).click(); ok('se puede descartar la que espera', await until(async () => await other.count() === 0) && await shows(440))
  await bring(second); await until(() => dialog.isVisible()); await dialog.getByRole('button', { name: 'Descartar captura' }).click(); ok('descartar pasa a la otra', await shows(360) && await other.count() === 0)
  await draw(); await page.keyboard.press('Control+c'); await until(async () => (await test()).images === 3); await sleep(200)
  await shut(); ok('ya copiada, no pregunta', await until(empty) && !(await dialog.isVisible()))

  // Dos casi a la vez: la segunda llega mientras la primera se está abriendo
  await main(() => { const c = globalThis.__app.captures; globalThis.__get = c.get; c.get = async id => { await new Promise(r => setTimeout(r, 500)); return globalThis.__get(id) } })
  await send(400); await sleep(120); await send(440)
  ok('se abre la última y la anterior no se pierde', await shows(440) && await until(() => other.isVisible())); await main(() => { globalThis.__app.captures.get = globalThis.__get })
  await other.click(); ok('y se puede abrir', await shows(400) && await until(async () => await other.count() === 0)); await shut(); await until(empty)

  // Subir: los dos enlaces, sin que copiar uno cierre el aviso
  await bring(first); await shows(320); await bar(page, 'Herramientas').getByRole('button', { name: /^Subir/ }).click()
  const box = page.locator('.notice'), link = box.getByRole('button', { name: 'Copiar enlace', exact: true }), erase = box.getByRole('button', { name: 'Copiar enlace de borrado' })
  ok('ofrece los dos enlaces', await until(() => erase.isVisible()) && await link.isVisible()); await snap(page, 'sin-historial-enlaces')
  await a.size(500, 560); await snap(page, 'sin-historial-enlaces-500'); await a.size(1160, 760)
  await erase.click(); ok('copiar el de borrado lo dice y el aviso sigue', await until(() => box.getByRole('button', { name: 'Copiado' }).isVisible()) && await link.isVisible() && /borrar/.test((await test()).text.at(-1)))
  await link.click(); ok('y el de la imagen se puede volver a copiar', await until(async () => (await test()).text.at(-1) === `${base}/i/1.png`))
  await main(({ clipboard }) => { globalThis.__write = clipboard.writeText; clipboard.writeText = () => { throw new Error('ocupado') } })
  await erase.click(); ok('si falla, avisa y los deja', await notice(page, 'No se pudo copiar el enlace') && await erase.isVisible() && await link.isVisible()); await snap(page, 'sin-historial-enlaces-error')
  const why = box.getByText('Sin historial, el enlace para borrarla no queda guardado'); ok('sin dejar de decir por qué copiarlo', await broken.count() === 1 && await why.isVisible())
  await main(({ clipboard }) => { clipboard.writeText = globalThis.__write })
  await erase.click(); ok('si después sale bien, se va el error', await until(() => box.getByRole('button', { name: 'Copiado' }).isVisible()) && await broken.count() === 0 && await page.getByText('No se pudo copiar el enlace').count() === 0 && await why.isVisible())
  await box.getByRole('button', { name: 'Cerrar aviso' }).click()

  await nav(page, 'Configuración')
  const warn = page.getByText('Sin acciones y con el historial apagado, las capturas directas no quedan en ningún lado.')
  ok('Configuración advierte que las directas se pierden', await warn.count() === 1); await warn.scrollIntoViewIfNeeded(); await snap(page, 'sin-historial-directas')
  const folder = join(a.ud, 'capturas'); ok('la carpeta de salida todavía no existe', !existsSync(folder))
  await page.getByRole('button', { name: 'Mostrar', exact: true }).click(); ok('Mostrar la crea y la abre', await until(async () => (await test()).shown.length === 1) && existsSync(folder), await test())
  // Windows no deja "crear" la raíz de una unidad, aunque exista
  const { root } = parse(folder); await main((_, folder) => { globalThis.__app.settings.set({ output: { folder } }) }, root); await sleep(200)
  await page.getByRole('button', { name: 'Mostrar', exact: true }).click(); ok('también si es la raíz de una unidad', await until(async () => (await test()).shown.at(-1) === root), await test())

  // Vaciar el historial no se lleva la que está abierta y no está ahí
  await nav(page, 'Editor'); await draw()
  await main(() => { globalThis.__app.settings.set({ history: { enabled: true } }) }); await seed(a, [{ title: 'Vieja' }]); await main(() => { globalThis.__app.settings.set({ history: { enabled: false } }) })
  await nav(page, 'Historial'); await page.getByRole('button', { name: 'Más opciones' }).click(); await page.getByRole('menuitem', { name: /Vaciar/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Vaciar' }).click(); await until(() => main(() => globalThis.__app.captures.list({ limit: 1 }).length === 0)); await sleep(200); await nav(page, 'Editor')
  ok('vaciar el historial no cierra la que no está en él', await page.getByText('320 × 200 px').isVisible() && await page.getByText('1 objeto', { exact: true }).isVisible()); await snap(page, 'sin-historial-vaciado')
  await page.keyboard.press('Control+z'); await sleep(1200); ok('y se puede seguir editando', await page.getByText('No se guardaron los últimos cambios').count() === 0 && await page.getByText('1 objeto', { exact: true }).count() === 0)
  ok('sin errores', a.problems.filter(p => !/ocupado|No se pudo copiar el enlace|imagen/i.test(p)).length === 0, a.problems)
  await a.quit()
})

await part('ida y vuelta', async () => {
  const a = await launch(out, tmp), { page, main } = a
  await page.addStyleTag({ content: BACK }); await a.size(1160, 760); await a.theme('light')
  const [one, two] = await seed(a, [{ title: 'Uno' }, { title: 'Dos', hue: 90 }]), [wide] = await seed(a, [{ title: 'Ancha', w: 35000, h: 60, lines: [] }])
  const show = id => main((_, id) => { globalThis.__app.full.open({ section: 'editor', captureId: id }) }, id)
  const objs = id => main(async (_, id) => (await globalThis.__app.captures.get(id)).doc.objs.length, id)
  await show(one); await page.getByLabel('Imagen de Uno').first().waitFor(); await sleep(300)
  await bar(page, 'Herramientas').getByRole('button', { name: /^Flecha/ }).click()
  const b = await page.locator('.stage canvas').first().boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2
  await page.mouse.move(x - 90, y - 60); await page.mouse.down(); await page.mouse.move(x, y); await page.mouse.move(x + 60, y + 30); await page.mouse.up()
  await until(async () => await objs(one) === 1)
  // El número del portapapeles del sistema: la pantalla inventada no lo tiene
  const away = async n => { await page.evaluate(() => dispatchEvent(new Event('blur'))); await sleep(80); await main((_, n) => { globalThis.__stamp += n }, n); await page.evaluate(() => dispatchEvent(new Event('focus'))); await sleep(80) }
  await main(() => { globalThis.__stamp = 5; globalThis.__app.platform.clipboardStamp = () => globalThis.__stamp })
  await page.keyboard.press('Control+x'); await until(async () => await objs(one) === 0); await away(0); await page.keyboard.press('Control+v')
  ok('lo cortado se pega al volver si nadie copió otra cosa', await until(async () => await objs(one) === 1))
  await page.keyboard.press('Control+x'); await until(async () => await objs(one) === 0); await away(1); await page.keyboard.press('Control+v')
  ok('si se copió algo afuera, se pega eso', await notice(page, 'No hay ninguna imagen en el portapapeles') && await objs(one) === 0)

  // Cerrar mientras se abre otra
  await main(() => { const c = globalThis.__app.captures; globalThis.__get = c.get; c.get = async id => { await new Promise(r => { globalThis.__go = r }); return globalThis.__get(id) } })
  await show(two); await until(() => main(() => Boolean(globalThis.__go)))
  await page.getByRole('button', { name: 'Nueva captura o cerrar esta' }).click(); await page.getByRole('menuitem', { name: /Cerrar esta captura/ }).click()
  await main(() => { globalThis.__app.captures.get = globalThis.__get; globalThis.__go() })
  ok('cerrar cancela la que se estaba abriendo', await until(() => page.getByText('No hay ninguna captura abierta').isVisible()) && await page.getByText('Abriendo la captura…').count() === 0)

  await show(wide); await page.getByText('35000 × 60 px').waitFor(); await sleep(200)
  await bar(page, 'Propiedades').getByRole('button', { name: 'Cambiar tamaño' }).click(); await page.getByRole('radio', { name: '200 %' }).click(); await sleep(200)
  ok('un tamaño rechazado no queda marcado', await notice(page, /demasiado grande/) && await page.getByRole('radio', { name: '100 %' }).getAttribute('aria-checked') === 'true' && await page.getByRole('radio', { name: '200 %' }).getAttribute('aria-checked') === 'false'); await snap(page, 'tamano-rechazado')
  await page.getByRole('radio', { name: '50 %' }).click(); ok('y uno que entra sí', await until(async () => await page.getByRole('radio', { name: '50 %' }).getAttribute('aria-checked') === 'true')); await page.keyboard.press('Escape')

  await nav(page, 'Captura'); await page.getByRole('radio', { name: 'Editar' }).or(page.getByRole('radio').first()).first().click()
  const tile = t => page.locator('.tile').filter({ hasText: t }).first()
  ok('para editar, Ventana no muestra el atajo que captura directo', await tile('Ventana').locator('kbd').count() === 0); await snap(page, 'mosaicos-editar')
  await page.getByRole('radio', { name: 'Captura directa' }).click(); ok('en directa dice cuál toma', await tile('Monitor').getByText('donde está el puntero').isVisible() && await tile('Ventana').getByText('La que estabas usando').isVisible()); await snap(page, 'mosaicos-directa')

  await nav(page, 'Historial'); await page.keyboard.press('Control+f'); await page.keyboard.type('uno'); await sleep(200)
  ok('la búsqueda tiene una sola cruz', await page.evaluate(() => [...document.styleSheets].some(s => [...s.cssRules].some(r => /search-cancel-button/.test(r.cssText) && /display: none/.test(r.cssText))))); await snap(page, 'busqueda')
  await page.keyboard.press('Control+a'); await page.keyboard.press('Delete'); await sleep(200)
  ok('hoy es hoy', await page.getByText('Hoy', { exact: true }).isVisible())
  await page.evaluate(() => { const now = Date.now; Date.now = () => now() + 864e5; document.dispatchEvent(new Event('visibilitychange')) })
  ok('al día siguiente dice Ayer', await until(() => page.getByText('Ayer', { exact: true }).isVisible()) && await page.getByText('Hoy', { exact: true }).count() === 0)
  ok('sin errores', a.problems.length === 0, a.problems)
  await a.quit()
})

server.close()
console.log(failed ? `\n${failed} fallas` : '\ntodo bien')
process.exit(failed ? 1 : 0)
