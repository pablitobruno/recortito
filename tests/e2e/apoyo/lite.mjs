// Abre la app compilada con pantalla sintética, fuera de la pantalla, sin tocar el portapapeles ni el navegador reales.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import electronPath from 'electron'
import { _electron } from 'playwright-core'

export const sleep = ms => new Promise(r => setTimeout(r, ms))
export async function until(fn, ms = 5000) {
  const t = Date.now()
  for (;;) {
    const v = await fn()
    if (v || Date.now() - t > ms) return v
    await sleep(25)
  }
}

export async function launch(out, tmp, { screen = '1920x1200@1.25', theme = 'dark', settings = {}, ud: again, scale = 1.25, /** A la vista, para fotografiar la ventana del sistema. Solo en máquinas de prueba. */ visible = false } = {}) {
  mkdirSync(tmp, { recursive: true })
  const ud = again ?? mkdtempSync(join(tmp, 'ud-')), files = join(ud, 'capturas')
  if (!again) writeFileSync(join(ud, 'settings.json'), JSON.stringify({ v: 1, welcomed: true, output: { folder: files, template: 'Captura {fecha} {hora}' }, direct: ['save'], ...settings, ui: { theme, ...settings.ui } }))
  const env = { ...process.env, RECORTITO_USERDATA: ud, RECORTITO_FAKE_SCREEN: screen, RECORTITO_OFFSCREEN: visible ? '0' : '1' }
  delete env.ELECTRON_RUN_AS_NODE
  const app = await _electron.launch({ executablePath: electronPath, args: [resolve(out, 'main/index.js'), '--hidden', ...(visible ? [] : [`--force-device-scale-factor=${scale}`])], env })
  const errors = []
  app.on('window', p => {
    p.on('pageerror', e => errors.push(`${p.url()} ${e.message}`))
    p.on('console', m => { if ((m.type() === 'error' || m.type() === 'warning')) errors.push(`${p.url()} ${m.text()}`) })
  })
  app.process().stderr.on('data', d => { const s = String(d).trim(); /* de Chromium, "[pid:hora:ERROR:…]" */ if (/error/i.test(s) && !/^\[\d+:.*(gpu|cache|\/gl\/)/i.test(s)) errors.push(s.slice(0, 400)) })
  const main = (fn, arg) => app.evaluate(fn, arg)
  await until(() => main(() => Boolean(globalThis.__app)))
  await main(({ clipboard, shell }) => {
    globalThis.test = { text: null, image: null, opened: [], files: [] }
    clipboard.writeText = async t => { globalThis.test.text = t }
    shell.openExternal = async u => { globalThis.test.opened.push(u) }
    shell.openPath = async p => { globalThis.test.files.push(`abrir ${p}`); return '' }
    shell.showItemInFolder = p => { globalThis.test.files.push(`carpeta ${p}`) }
    globalThis.__app.exporter.copyImage = async px => { globalThis.test.image = { width: px.width, height: px.height, data: px.data.slice() } }
  })
  const pages = role => app.windows().filter(w => w.url().includes(`/${role}/`))
  const page = role => until(() => pages(role)[0])
  const count = await main(() => globalThis.__app.platform.displays().length)
  await until(() => pages('overlay').length === count)
  for (const p of pages('overlay')) await p.waitForFunction(() => document.documentElement.dataset.theme)
  await sleep(300)
  const start = req => main((_, r) => globalThis.__app.session.start(r), { intent: 'lite', mode: 'region', ...req })
  const active = () => main(() => globalThis.__app.session.active())
  const cancel = async () => { await main(() => globalThis.__app.session.cancel()); await sleep(200) }
  const quit = async () => { const done = new Promise(r => app.process().once('exit', r)); await main(() => { setTimeout(() => globalThis.__app.quit(), 0) }); return Promise.race([done, sleep(9000).then(() => 'colgada')]) }
  return { app, main, quit, pages, page, files, ud, errors, start, active, cancel, last: () => main(() => globalThis.test) }
}
