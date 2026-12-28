// La ventana Completa como se arma en macOS: barra lateral, barra de herramientas, órdenes del menú y teclas con ⌘.
// En Windows se simula solo lo que ve la página; el menú real, el Dock y los materiales se miran en una Mac (fotos-mac.mjs).
// Uso: node tests/e2e/mac.e2e.mjs <carpeta out> <carpeta temporal>
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { launch, sleep, until } from './apoyo/lite.mjs'
import { seed } from './apoyo/completa.mjs'

const [, , out, tmp] = process.argv
let failed = 0
const ok = (what, cond, extra) => { if (!cond) failed++; console.log(`${cond ? 'ok   ' : 'FALLA'} ${what}${extra === undefined || cond ? '' : `  ${JSON.stringify(extra)}`}`) }
const a = await launch(out, tmp, { theme: 'light', settings: { v: 3 } })
try {
  await a.main(() => {
    const { look, session } = globalThis.__app, was = look.get
    look.get = () => ({ ...was(), platform: 'darwin' })
    globalThis.test.started = 0
    session.start = async () => { globalThis.test.started++ }
    globalThis.__app.full.open({ section: 'capture' })
  })
  const f = await a.page('full')
  f.setDefaultTimeout(5000)
  await f.waitForSelector('nav.side', { state: 'attached' })
  const size = async (w, h) => { await a.main((_, [w, h]) => { const x = globalThis.__app.full.window(); x.setMinimumSize(1, 1); x.setContentSize(w, h) }, [w, h]); await sleep(300) }
  await size(1160, 760)
  const saved = () => readdirSync(a.ud, { recursive: true }).map(String).filter(n => n.startsWith('capturas') && n.endsWith('.png')).length
  const order = what => a.main((_, what) => { const { kit, full } = globalThis.__app; kit.send(full.window(), 'full:command', what) }, what)
  const native = what => a.main((_, what) => globalThis.__app.full.window().webContents[what](), what)
  const label = () => f.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.tagName)
  const title = () => f.locator('header h1').textContent()
  const go = async n => { await f.locator('nav.side').getByRole('button', { name: new RegExp(`^${n}`) }).click(); await sleep(250) }
  const search = f.getByRole('searchbox'), picked = () => f.locator('header [role=status]').textContent({ timeout: 300 }).catch(() => '')
  const ids = await seed({ main: a.main, page: f }, ['Uno', 'Dos', 'Tres'].map(t => ({ title: t, app: 'Programa' })))
  const open = async () => { await a.main((_, id) => { globalThis.__app.full.open({ section: 'editor', captureId: id }) }, ids[0]); await until(async () => await title() === 'Uno'); await sleep(500) }

  console.log('— editor')
  await open()
  ok('el título de la ventana es el de la captura', await title() === 'Uno', await title())
  await f.keyboard.press('Control+Meta+s'); await sleep(500)
  ok('⌃⌘S no guarda', saved() === 0, saved())
  await f.keyboard.press('Control+Meta+f'); await sleep(200)
  ok('⌃⌘F no lleva al historial', await title() === 'Uno', await title())
  await f.keyboard.press('Meta+s')
  ok('⌘S guarda', await until(() => saved() === 1), saved())
  await native('copy')
  ok('Edición > Copiar copia la imagen', !!await until(() => a.main(() => globalThis.test.image !== null)))
  await order('select-all'); await sleep(200)
  await f.keyboard.press('r'); await f.mouse.move(600, 350); await f.mouse.down(); await f.mouse.move(700, 420, { steps: 4 }); await f.mouse.up(); await sleep(300)
  const objs = () => f.getByText(/^\d+ objetos?$/).textContent({ timeout: 400 }).catch(() => '')
  ok('se dibuja', await objs() === '1 objeto', await objs())
  await order('undo'); await sleep(200)
  ok('Edición > Deshacer', await objs() !== '1 objeto', await objs())
  await order('redo'); await sleep(200)
  ok('Edición > Rehacer', await objs() === '1 objeto', await objs())

  console.log('— desde otra sección')
  await go('Historial')
  await search.click(); await f.keyboard.type('hola')
  await order('save'); await sleep(500)
  ok('Guardar no toca una captura que no se ve', saved() === 1, saved())
  await order('undo'); await sleep(200)
  ok('Deshacer corrige lo escrito', await search.inputValue() !== 'hola', await search.inputValue())
  await search.fill(''); await sleep(300)

  console.log('— historial')
  const card = i => f.locator(`[data-index="${i}"]`)
  await card(0).focus(); await f.keyboard.press('Space'); await sleep(200)
  ok('la barra cuenta las elegidas', await picked() === '1 seleccionada', await picked())
  ok('y no está el buscador', await search.count() === 0)
  await order('find'); await sleep(200)
  ok('Buscar quita la selección y va al buscador', await picked() === '' && await label() === 'Buscar en el historial', [await picked(), await label()])
  await order('select-all'); await sleep(100)
  ok('Seleccionar todo con el foco en el buscador es el texto', await picked() === '')
  await card(1).focus(); await order('select-all'); await sleep(300)
  ok('y en la grilla, las capturas', await picked() === '3 seleccionadas', await picked())
  await f.getByRole('button', { name: 'Etiquetas' }).click(); await sleep(300)
  const box = f.locator('dialog[open] input').first()
  await box.click(); await f.keyboard.type('abc'); await order('undo'); await sleep(200)
  ok('en un diálogo, Deshacer corrige lo escrito', await box.inputValue() !== 'abc', await box.inputValue())
  await f.keyboard.press('Escape'); await sleep(300)
  ok('al cerrarlo el foco vuelve a la barra', await label() === 'Etiquetas', await label())
  await f.keyboard.press('Escape'); await sleep(200)
  ok('y Escape quita la selección desde ahí', await picked() === '', await picked())
  await a.main(() => { globalThis.test.image = null })
  await card(2).focus(); await native('copy')
  ok('Edición > Copiar copia la tarjeta', !!await until(() => a.main(() => globalThis.test.image !== null)))
  await card(2).focus(); await f.keyboard.press('Backspace'); await sleep(300)
  ok('Retroceso pregunta antes de eliminar', await f.locator('dialog[open]').count() === 1)
  await f.keyboard.press('Escape'); await sleep(300)

  console.log('— barra lateral')
  await f.locator('nav.side [data-nav-toggle]').focus(); await f.keyboard.press('Space'); await sleep(400)
  ok('al ocultarla el foco pasa al botón que la muestra', await label() === 'Mostrar la barra lateral', await label())
  await f.keyboard.press('Space'); await sleep(400)
  ok('y al revés', await label() === 'Ocultar la barra lateral' && !await f.evaluate(() => !!document.activeElement.closest('header')), await label())
  await size(700, 560)
  await f.locator('header [data-nav-toggle]').focus(); await f.keyboard.press('Space'); await sleep(400)
  ok('en una ventana angosta se abre encima, con el foco', await f.evaluate(() => !!document.activeElement.closest('.over')), await label())
  await f.keyboard.press('Escape'); await sleep(300)
  ok('Escape la cierra y devuelve el foco', await f.locator('nav.over').count() === 0 && await label() === 'Mostrar la barra lateral', await label())
  for (const [w, h] of [[700, 560], [500, 400]]) {
    await size(w, h); await open()
    const out = await f.evaluate(() => [...document.querySelectorAll('header button')].filter(b => { const r = b.getBoundingClientRect(); return r.width && (r.right > innerWidth + .5 || r.left < 92) }).map(b => b.getAttribute('aria-label') ?? b.textContent.trim()))
    ok(`los botones entran en ${w}x${h}`, out.length === 0, out)
  }
  ok('nada de esto empezó una captura', await a.main(() => globalThis.test.started) === 0)
  ok('sin errores', a.errors.length === 0, a.errors)
} catch (e) { failed++; console.log('FALLA', e.stack) }
ok('sale limpia', await a.quit() === 0)
console.log(failed ? `\n${failed} fallas` : '\ntodo bien')
process.exit(failed ? 1 : 0)
