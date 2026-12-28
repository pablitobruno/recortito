// Fotos de la app en una Mac, con su material, sus botones y sus íconos de verdad. Las toma el sistema: solo para máquinas de prueba como las de GitHub.
// La pantalla que se captura es inventada. Uso: node tests/e2e/fotos-mac.mjs <carpeta out> <carpeta temporal> <destino>
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { launch, sleep, until } from './apoyo/lite.mjs'
import { seed } from './apoyo/completa.mjs'

if (process.platform !== 'darwin') throw new Error('Esto necesita una Mac.')
const [, , out, tmp, dest] = process.argv
mkdirSync(dest, { recursive: true })
const a = await launch(out, tmp, { screen: '1600x1000@1', theme: 'light', visible: true })
try {
  const missing = await (async () => { const got = await a.main(() => Object.keys(globalThis.__app.symbols())); const { symbolNames } = await import('../../src/main/app/symbols.ts').catch(() => ({ symbolNames: {} })); return Object.keys(symbolNames).filter(k => !got.includes(k)) })()
  console.log('íconos sin símbolo del sistema:', missing.join(', ') || 'ninguno')
  await a.main(() => globalThis.__app.full.open({ section: 'capture' }))
  const f = await a.page('full')
  f.setDefaultTimeout(8000)
  await f.waitForSelector('nav', { state: 'attached' })
  const size = async (w, h) => { await a.main((_, [w, h]) => { const win = globalThis.__app.full.window(); win.setContentSize(w, h); win.center() }, [w, h]); await sleep(700) }
  await size(1160, 760)
  const id = await a.main(({ app }) => { app.focus({ steal: true }); const w = globalThis.__app.full.window(); w.focus(); return w.getMediaSourceId().split(':')[1] })
  await sleep(800)
  const shot = name => { try { execFileSync('screencapture', ['-x', `-l${id}`, join(dest, `${name}.png`)]) } catch (e) { console.log(`::warning::Sin foto de ${name}: ${e.message}`) } }
  const go = async n => { await f.locator('nav').getByRole('button', { name: new RegExp(`^${n}`) }).last().click(); await sleep(600) }
  const at = { main: a.main, page: f }
  const names = ['Panel de ventas', 'Correo: factura', 'Mapa de entregas', 'Editor de código', 'Planilla de gastos', 'Calendario']
  await seed(at, names.map((title, i) => ({ title, hue: i * 47, daysAgo: [4, 4, 1, 1, 0, 0][i], app: 'Programa' })))
  const [shotId] = await seed(at, [{ title: 'Panel de ventas', objs: [{ id: 'a', t: 'rect', x: 330, y: 150, w: 330, h: 60, color: '#e81123', width: 4 }, { id: 'b', t: 'arrow', a: { x: 900, y: 420 }, b: { x: 680, y: 200 }, color: '#e81123', width: 6 }] }])
  for (const theme of ['light', 'dark']) {
    await a.main((_, theme) => { globalThis.__app.settings.set({ ui: { theme } }) }, theme)
    await sleep(500)
    for (const [n, file] of [['Captura', 'captura'], ['Historial', 'historial'], ['Compartir', 'compartir'], ['Novedades', 'novedades'], ['Configuración', 'configuracion']]) { await go(n); shot(`${file}-${theme}`) }
    await a.main((_, id) => globalThis.__app.full.open({ section: 'editor', captureId: id }), shotId)
    await sleep(1200)
    shot(`editor-${theme}`)
    const lite = await a.page('overlay')
    await a.start({ mode: 'region' }); await sleep(900)
    if (theme === 'light') {
      execFileSync('screencapture', ['-x', join(dest, 'lite-escritorio.png')])
      console.log('Lite recibe el teclado:', await lite.evaluate(() => document.hasFocus()))
    }
    await lite.screenshot({ path: join(dest, `lite-elegir-${theme}.png`) })
    await lite.mouse.move(120, 110); await lite.mouse.down(); await lite.mouse.move(400, 300, { steps: 3 }); await lite.mouse.move(720, 500, { steps: 3 }); await lite.mouse.up(); await sleep(700)
    await lite.screenshot({ path: join(dest, `lite-seleccion-${theme}.png`) })
    await a.cancel(); await sleep(500)
  }
  await go('Captura')
  await f.locator('main button[aria-label="Nueva captura"]').click(); await sleep(500); shot('menu-dark'); await f.keyboard.press('Escape')
  await size(700, 560); shot('angosta-dark')
  await size(1160, 760)
  // El menú de verdad: órdenes de la barra de macOS, y qué ítems quedan atenuados
  await a.main((_, id) => globalThis.__app.full.open({ section: 'editor', captureId: id }), shotId); await sleep(1000)
  console.log('menú en el editor:', await a.main(({ Menu }) => ['save', 'save-as', 'undo', 'redo', 'sidebar'].map(id => `${id}=${Menu.getApplicationMenu().getMenuItemById(id).enabled}`).join(' ')))
  await a.main(({ Menu }) => { globalThis.test.image = null; Menu.sendActionToFirstResponder('copy:') }); await sleep(1000)
  console.log('Edición > Copiar copia la imagen:', (await a.last()).image !== null)
  await go('Captura')
  // Pantalla completa: cerrarla no puede dejar un espacio vacío ni la ventana a la vista. En una máquina virtual la animación tarda
  await a.main(() => {
    const w = globalThis.__app.full.window(), t0 = Date.now(), seen = globalThis.seen = []
    for (const e of ['enter-full-screen', 'leave-full-screen', 'show', 'hide']) w.on(e, () => seen.push(`${e} ${Date.now() - t0}`))
  })
  const status = () => a.main(({ app }) => { const w = globalThis.__app.full.window(); return JSON.stringify({ visible: w.isVisible(), completa: w.isFullScreen(), dock: app.dock.isVisible(), pasos: globalThis.seen.splice(0) }) })
  const entered = () => a.main(() => globalThis.seen.some(e => e.startsWith('enter')))
  const hidden = () => a.main(() => { const w = globalThis.__app.full.window(); return !w.isVisible() && !w.isFullScreen() })
  // Control: una ventana vacía, sin nada de la app. Si tampoco entra, la que no puede es la máquina
  const able = await a.main(({ BrowserWindow }) => new Promise(done => {
    const w = new BrowserWindow({ width: 600, height: 400 })
    const end = ok => { clearTimeout(timer); done(ok); if (!ok) return w.destroy(); w.once('leave-full-screen', () => w.destroy()); w.setFullScreen(false) }
    const timer = setTimeout(end, 15_000, false)
    w.once('enter-full-screen', () => setTimeout(end, 500, true))
    w.setFullScreen(true)
  }))
  console.log('esta máquina puede usar pantalla completa:', able)
  await sleep(2500)
  const must = (what, yes) => { if (!yes && able) { console.log(`::warning::${what}`); process.exitCode = 1 } }
  await a.main(() => globalThis.__app.full.window().setFullScreen(true)); must('No entró en pantalla completa', await until(entered, 15_000)); await sleep(1000)
  execFileSync('screencapture', ['-x', join(dest, 'pantalla-completa.png')])
  await a.main(() => globalThis.__app.full.window().close()); must('No se cerró desde pantalla completa', await until(hidden, 15_000)); await sleep(1500)
  execFileSync('screencapture', ['-x', join(dest, 'cerrada.png')])
  console.log('cerrada desde pantalla completa:', await status())
  await a.main(() => globalThis.__app.full.open()); await sleep(2000)
  await a.main(() => { const w = globalThis.__app.full.window(); w.setFullScreen(true); setTimeout(() => w.close(), 200) })
  must('No volvió a entrar en pantalla completa', await until(entered, 15_000)); must('No se cerró mientras entraba en pantalla completa', await until(hidden, 15_000)); await sleep(1500)
  execFileSync('screencapture', ['-x', join(dest, 'cerrada-entrando.png')])
  console.log('cerrada mientras entraba:', await status())
  // El aviso, con la pantalla de verdad: la inventada tiene otra medida
  await a.main(({ screen }) => {
    const { toast, platform } = globalThis.__app
    platform.pointerDisplay = () => screen.getPrimaryDisplay()
    toast.close(); toast.show({ id: null, kind: 'ok', title: 'Prueba', detail: 'Un aviso común.' })
  }); await sleep(1500)
  execFileSync('screencapture', ['-x', join(dest, 'aviso.png')])
  console.log('aviso:', await a.main(({ BrowserWindow, screen }) => JSON.stringify({ aviso: BrowserWindow.getAllWindows().find(w => w.webContents.getURL().includes('/toast/'))?.getBounds(), util: screen.getPrimaryDisplay().workArea })))
  await a.main(() => globalThis.__app.full.open()); await sleep(2000)
  // TextEdit sirve de control: si tampoco aparece en el Dock, es cosa de la máquina y no de la app
  console.log('Dock según Electron:', await a.main(({ app }) => app.dock.isVisible()))
  try { console.log('Tipo según macOS:', execFileSync('lsappinfo', ['list'], { encoding: 'utf8' }).split('\n').find(l => l.includes(`pid = ${a.app.process().pid} `))?.trim()) } catch (e) { console.log(e.message) }
  execFileSync('open', ['-g', '-a', 'TextEdit']); await sleep(3000)
  execFileSync('screencapture', ['-x', join(dest, 'escritorio.png')])
  console.log('errores:', a.errors)
  if (a.errors.length) process.exitCode = 1
} finally { await a.app.close() }
