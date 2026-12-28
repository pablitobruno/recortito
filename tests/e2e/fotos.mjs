// Fotos de cada sección de Completa en claro y oscuro. Uso: node tests/e2e/fotos.mjs <carpeta out> <carpeta temporal> [filtro]
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { launch, seed, sleep } from './apoyo/completa.mjs'

const [, , out, tmp, filter = ''] = process.argv
const dir = join(tmp, 'fotos')
mkdirSync(dir, { recursive: true })
const a = await launch(out, tmp, {})
const { page, size, theme } = a
// Detrás de la ventana fuera de la pantalla no hay Mica: se pinta su color aproximado
await page.addStyleTag({ content: 'html{background:#f0f3f9}html[data-theme=dark]{background:#202226}' })
const objs = [
  { id: 'a', t: 'rect', x: 330, y: 150, w: 330, h: 60, color: '#e81123', width: 4 },
  { id: 'b', t: 'arrow', a: { x: 900, y: 420 }, b: { x: 680, y: 200 }, color: '#e81123', width: 6 }
]
const names = ['Panel de ventas', 'Correo: factura', 'Mapa de entregas', 'Editor de código', 'Planilla de gastos', 'Chat del equipo', 'Calendario', 'Reproductor', 'Documento largo', 'Foto de la obra']
await seed(a, names.map((title, i) => ({ title, hue: i * 37, daysAgo: [9, 9, 4, 4, 4, 1, 1, 0, 0, 0][i], w: i === 8 ? 500 : 1200, h: i === 8 ? 1400 : 760, app: 'Programa' })))
const [id] = await seed(a, [{ title: 'Panel de ventas', objs }])
await a.main((_, id) => { globalThis.__app.captures.tag(id, ['trabajo']) }, id)
const go = async name => { await page.locator('nav').getByRole('button', { name: new RegExp(`^${name}`) }).click(); await sleep(350) }
const shot = async name => { if (name.includes(filter)) await page.screenshot({ path: join(dir, `${name}.png`) }) }

for (const t of ['light', 'dark']) {
  await theme(t)
  await size(1160, 760)
  await go('Captura'); await sleep(200); await shot(`captura-${t}`)
  await go('Editor'); await shot(`editor-vacio-${t}`)
  await go('Historial'); await shot(`historial-${t}`)
  await go('Compartir'); await shot(`compartir-${t}`)
  await go('Configuración'); await shot(`config-${t}`)
  await go('Novedades'); await shot(`novedades-${t}`)
}
await go('Configuración')
const scroll = page.locator('main .page, .page').last()
for (let i = 1; i < 7; i++) { await scroll.evaluate((el, i) => { el.scrollTop = i * 640 }, i); await sleep(100); await shot(`config-abajo${i}-dark`) }
await a.main((_, id) => { globalThis.__app.full.open({ section: 'editor', captureId: id }) }, id)
await sleep(700)
await shot('editor-dark'); await theme('light'); await shot('editor-light')
await size(700, 620); await shot('editor-700-light')
await size(500, 560); await shot('editor-500-light')
await go('Captura'); await shot('captura-500-light'); await go('Historial'); await shot('historial-500-light'); await go('Configuración'); await shot('config-500-light')
console.log(a.problems)
await a.quit()
