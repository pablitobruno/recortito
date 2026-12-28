// De Lite real a Completa real: capturar, dibujar, mandar al editor y seguir editando. También el menú angosto.
// Uso: node tests/e2e/de-lite-a-completa.e2e.mjs <carpeta out> <carpeta temporal>
import { join } from 'node:path'
import { launch, sleep, until } from './apoyo/completa.mjs'

const [, , out, tmp] = process.argv
let failed = 0
const ok = (name, cond, extra) => { if (!cond) failed++; console.log(`${cond ? 'ok   ' : 'FALLA'} ${name}${extra === undefined || cond ? '' : `  ${JSON.stringify(extra)}`}`) }
const a = await launch(out, tmp), { page, main } = a
await page.addStyleTag({ content: 'html{background:#202226}' }); await a.theme('dark'); await a.size(1160, 760)
await page.getByRole('button', { name: /^Rectángulo/ }).click()
ok('Completa se oculta para la foto', await until(() => main(() => globalThis.__app.session.active() && !globalThis.__app.full.window().isVisible())))
const ov = a.app.windows().find(w => w.url().includes('/overlay/'))
await sleep(500)
await ov.mouse.move(200, 200); await ov.mouse.down(); await ov.mouse.move(500, 400); await ov.mouse.move(900, 600); await ov.mouse.up(); await sleep(500)
await ov.getByRole('button', { name: /^Rectángulo|^Flecha/ }).first().click()
await ov.mouse.move(300, 300); await ov.mouse.down(); await ov.mouse.move(450, 380); await ov.mouse.move(600, 450); await ov.mouse.up(); await sleep(300)
await ov.getByRole('button', { name: 'Abrir en Completa' }).click()
ok('llega al editor con el objeto', await until(() => page.getByText('1 objeto', { exact: true }).isVisible()))
ok('y Completa queda a la vista', await main(() => globalThis.__app.full.window().isVisible()))
await sleep(300); await page.screenshot({ path: join(tmp, 'fotos', 'desde-lite.png') })
await page.locator('.stage canvas').first().focus(); await page.keyboard.press('Control+a'); await page.keyboard.press('Delete')
ok('el objeto se puede borrar y queda guardado', await until(() => main(async () => { const [i] = globalThis.__app.captures.list({ limit: 1 }); return (await globalThis.__app.captures.get(i.id)).doc.objs.length === 0 })))

const items = () => page.locator('nav').boundingBox().then(b => Math.round(b.width))
const wide = await items()
await page.locator('[data-nav-toggle]').click(); await sleep(300)
ok('el botón achica el menú', wide > 200 && await items() < 60, [wide, await items()])
await page.reload(); await page.waitForSelector('nav')
ok('y se recuerda', await items() < 60)
await page.locator('[data-nav-toggle]').click(); await sleep(200)
await a.size(700, 600)
ok('bajo 860 quedan solo los íconos', await items() < 60)
await page.addStyleTag({ content: 'html{background:#202226}' })
await page.locator('[data-nav-toggle]').click(); await sleep(300)
await page.screenshot({ path: join(tmp, 'fotos', 'menu-angosto.png') })
await page.getByRole('button', { name: /^Historial/ }).last().click(); await sleep(300)
ok('elegir una sección cierra el menú', await page.getByRole('heading', { name: 'Historial', exact: true }).isVisible() && await items() < 60, await items())
await page.keyboard.press('Control+f')
ok('Ctrl+F va a la búsqueda', await page.evaluate(() => document.activeElement?.getAttribute('type') === 'search'))
await page.evaluate(() => document.activeElement.blur()); await page.keyboard.press('Control+n')
ok('Ctrl+N captura', await until(() => main(() => globalThis.__app.session.active())))
await main(() => globalThis.__app.session.cancel())
ok('sin errores', a.problems.length === 0, a.problems)
ok('sale limpia', await a.quit() === 0)
console.log(failed ? `\n${failed} fallas` : '\ntodo bien')
process.exit(failed ? 1 : 0)
