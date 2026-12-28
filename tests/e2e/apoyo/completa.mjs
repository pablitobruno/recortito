// Abre la app compilada con pantalla sintética, ventanas fuera de la pantalla y su propia carpeta de datos.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import electronPath from 'electron'
import { _electron } from 'playwright-core'

export const sleep = ms => new Promise(r => setTimeout(r, ms))
export async function until(fn, ms = 5000) { const t = Date.now(); for (;;) { const v = await fn(); if (v || Date.now() - t > ms) return v; await sleep(30) } }

export async function launch(out, tmp, settings = {}, ud) {
  mkdirSync(tmp, { recursive: true })
  if (!ud) {
    ud = mkdtempSync(join(tmp, 'ud-'))
    writeFileSync(join(ud, 'settings.json'), JSON.stringify({ v: 1, welcomed: true, output: { folder: join(ud, 'capturas') }, ...settings }))
  }
  const env = { ...process.env, RECORTITO_USERDATA: ud, RECORTITO_FAKE_SCREEN: '1920x1080@1', RECORTITO_OFFSCREEN: '1' }
  delete env.ELECTRON_RUN_AS_NODE
  const app = await _electron.launch({ executablePath: electronPath, args: [resolve(out, 'main/index.js'), '--force-device-scale-factor=1.25'], env })
  const problems = []
  app.process().stderr.on('data', d => { const s = String(d); if (/error/i.test(s)) problems.push(s.trim().slice(0, 400)) })
  await until(() => app.evaluate(() => Boolean(globalThis.__app)))
  const main = (fn, arg) => app.evaluate(fn, arg)
  const page = await until(() => app.windows().find(w => w.url().includes('/full/')))
  page.on('pageerror', e => problems.push(`página: ${e.message}`))
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') problems.push(`consola: ${m.text()}`) })
  await page.waitForSelector('nav')
  // Nada toca lo del usuario: portapapeles, diálogos y programas externos quedan reemplazados.
  await main(({ clipboard, dialog, shell }) => {
    const T = globalThis.__test = { text: [], images: 0, opened: [], shown: [], openFile: null, folder: null, saveAs: null }
    clipboard.writeText = t => { T.text.push(t) }
    clipboard.write = async () => { T.images++ }
    clipboard.writeImage = () => { T.images++ }
    clipboard.read = async () => []
    dialog.showOpenDialog = async (...a) => {
      const o = a.at(-1), dir = o.properties?.includes('openDirectory'), f = dir ? T.folder : T.openFile
      return { canceled: !f, filePaths: f ? [f] : [] }
    }
    dialog.showSaveDialog = async () => ({ canceled: !T.saveAs, filePath: T.saveAs ?? '' })
    shell.openExternal = async u => { T.opened.push(u) }
    shell.showItemInFolder = p => { T.shown.push(p) }
    shell.openPath = async p => { T.shown.push(p); return '' }
  })
  const test = () => main(() => globalThis.__test)
  const size = async (w, h) => { await main((_, [w, h]) => { const x = globalThis.__app.full.window(); x.setMinimumSize(1, 1); x.setContentSize(w, h) }, [w, h]); await sleep(250) }
  const theme = async t => { await main((_, t) => { globalThis.__app.settings.set({ ui: { theme: t } }) }, t); await sleep(300) }
  const quit = async () => { const done = new Promise(r => app.process().once('exit', r)); await main(() => { setTimeout(() => globalThis.__app.quit(), 0) }); return Promise.race([done, sleep(9000).then(() => 'colgada')]) }
  return { app, main, page, ud, problems, test, size, theme, quit }
}

/** Capturas inventadas: páginas y ventanas dibujadas, con el día que se pida. */
export async function seed({ main, page }, list) {
  const ids = []
  for (const it of list) {
    const png = await page.evaluate(([w, h, hue, title, lines]) => {
      const c = document.createElement('canvas'); c.width = w; c.height = h
      const x = c.getContext('2d')
      x.fillStyle = '#fff'; x.fillRect(0, 0, w, h)
      x.fillStyle = `hsl(${hue} 55% 42%)`; x.fillRect(0, 0, w, 56)
      x.fillStyle = '#fff'; x.font = '600 24px Segoe UI'; x.fillText(title, 20, 37)
      x.fillStyle = `hsl(${hue} 40% 94%)`; x.fillRect(0, 56, Math.min(220, w * .25), h)
      x.fillStyle = '#222'; x.font = '20px Segoe UI'
      lines.forEach((l, i) => x.fillText(l, Math.min(220, w * .25) + 24, 110 + i * 38))
      return c.toDataURL('image/png')
    }, [it.w ?? 1200, it.h ?? 760, it.hue ?? 210, it.title, it.lines ?? ['Resumen del mes de diciembre', 'Pedidos entregados: 128', 'Pedidos pendientes: 9']])
    ids.push(await main(async ({ nativeImage }, [png, it]) => {
      const img = nativeImage.createFromDataURL(png), { width, height } = img.getSize(), data = new Uint8Array(img.toBitmap())
      for (let i = 0; i < data.length; i += 4) { const b = data[i]; data[i] = data[i + 2]; data[i + 2] = b }
      const real = Date.now
      if (it.daysAgo) Date.now = () => real() - it.daysAgo * 864e5
      try {
        const ref = await globalThis.__app.captures.add({
          base: { width, height, data }, doc: { v: 1, crop: { x: 0, y: 0, w: width, h: height }, turns: 0, scale: 1, objs: it.objs ?? [] }, flat: it.objs?.length ? { width, height, data: data.slice() } : null,
          meta: { mode: it.mode ?? 'window', app: it.app ?? 'Navegador', title: it.title, scaleFactor: 1, region: null }
        })
        return ref.id
      } finally { Date.now = real }
    }, [png, it]))
  }
  return ids
}
