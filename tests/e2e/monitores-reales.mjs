// Con los monitores conectados de verdad: medidas, posición y píxeles de cada uno, aunque tengan distinta resolución y escala.
// Las capas se abren en su lugar pero transparentes, sin foco y dejando pasar el mouse. No guarda ni muestra imágenes del escritorio.
// Uso: node tests/e2e/monitores-reales.mjs <carpeta out> <carpeta temporal>
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import electronPath from 'electron'
import { _electron } from 'playwright-core'
import { sleep, until } from './apoyo/lite.mjs'

const [, , out, tmp] = process.argv
let failed = 0
const ok = (name, cond, extra) => { if (!cond) failed++; console.log(`${cond ? 'ok   ' : 'FALLA'} ${name}${extra === undefined || cond ? '' : `  ${JSON.stringify(extra)}`}`) }
mkdirSync(tmp, { recursive: true })
const ud = mkdtempSync(join(tmp, 'ud-'))
const none = Object.fromEntries(['lite', 'full', 'directRegion', 'directWindow', 'directFullscreen', 'lastRegion', 'text', 'color'].map(k => [k, null]))
writeFileSync(join(ud, 'settings.json'), JSON.stringify({ v: 1, welcomed: true, hotkeys: none, output: { folder: join(ud, 'capturas') }, direct: ['copy'], history: { enabled: false, readText: false } }))
const env = { ...process.env, RECORTITO_USERDATA: ud }
delete env.RECORTITO_FAKE_SCREEN; delete env.RECORTITO_OFFSCREEN; delete env.ELECTRON_RUN_AS_NODE
const app = await _electron.launch({ executablePath: electronPath, args: [resolve(out, 'main/index.js'), '--hidden'], env })
const main = (fn, arg) => app.evaluate(fn, arg)
try {
  await until(() => main(() => Boolean(globalThis.__app)))
  await main(({ app, BrowserWindow }) => {
    const T = globalThis.T = { frames: new Map(), image: null }, { kit, exporter, platform } = globalThis.__app
    const veil = w => { const o = w.setOpacity.bind(w), m = w.setIgnoreMouseEvents.bind(w); o(0); m(true); w.setOpacity = () => o(0); w.setIgnoreMouseEvents = () => m(true); w.focus = () => {} }
    BrowserWindow.getAllWindows().forEach(veil)
    app.on('browser-window-created', (_, w) => veil(w))
    kit.show = w => w.showInactive()
    exporter.copyImage = async px => { T.image = { width: px.width, height: px.height, data: px.data.slice() } }
    const grab = platform.grabDisplay
    platform.grabDisplay = async d => { const px = await grab(d); T.frames.set(d.id, { width: px.width, height: px.height, data: px.data.slice() }); return px }
    const koffi = process.getBuiltinModule('node:module').createRequire(app.getAppPath() + '/x.js')('koffi'), user = koffi.load('user32.dll')
    const rect = user.func('int GetWindowRect(void *h, _Out_ int32 *r)')
    T.rect = w => { const r = [0, 0, 0, 0]; const b = Buffer.alloc(16); rect(w.getNativeWindowHandle().readBigUInt64LE(), b); for (let i = 0; i < 4; i++) r[i] = b.readInt32LE(i * 4); return { x: r[0], y: r[1], w: r[2] - r[0], h: r[3] - r[1] } }
    /** Diferencias entre la última imagen y una zona de la pantalla congelada de un monitor. */
    T.diff = (id, r, ox = 0, oy = 0) => {
      const f = T.frames.get(id), g = T.image
      if (!g) return 'sin imagen'
      let bad = 0
      for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) { const i = ((y + oy) * g.width + x + ox) * 4, j = ((r.y + y) * f.width + r.x + x) * 4; if (g.data[i] !== f.data[j] || g.data[i + 1] !== f.data[j + 1] || g.data[i + 2] !== f.data[j + 2]) bad++ }
      return bad
    }
  })
  const list = await main(() => { const p = globalThis.__app.platform; return p.displays().map(d => ({ id: d.id, scale: d.scaleFactor, dip: d.bounds, work: d.workArea, px: p.physicalBounds(d) })) })
  console.log(list.map(d => `${d.px.w}x${d.px.h} al ${d.scale * 100} % en ${d.px.x},${d.px.y}`).join('  |  '))
  await until(() => main(n => globalThis.__app.kit.all('overlay').length === n, list.length))
  await sleep(1500)

  // Lo capturado es de ese monitor: se compara en chico con el otro motor de captura
  const alike = await main(async ({ desktopCapturer }, list) => {
    const W = 64, H = 36, src = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1280, height: 1280 } })
    const small = (data, w, h, bgr) => { const o = []; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const c = [0, 0, 0]; let n = 0; for (let v = 0; v < 4; v++) for (let u = 0; u < 4; u++) { const i = (Math.floor((y + (v + .5) / 4) * h / H) * w + Math.floor((x + (u + .5) / 4) * w / W)) * 4; for (let k = 0; k < 3; k++) c[k] += data[i + (bgr ? 2 - k : k)]; n++ } o.push(...c.map(v => v / n)) } return o }
    const res = []
    for (const d of globalThis.__app.platform.displays()) {
      const px = await globalThis.__app.platform.grabDisplay(d), a = small(px.data, px.width, px.height, false)
      res.push(src.map(s => { const z = s.thumbnail.getSize(), b = small(s.thumbnail.toBitmap(), z.width, z.height, true); return { own: s.display_id === String(d.id), diff: a.reduce((t, v, i) => t + Math.abs(v - b[i]), 0) / a.length } }))
    }
    return res
  }, list)
  ok('cada captura es de su monitor', alike.every(r => { const own = r.find(x => x.own); return own && own.diff < 12 && r.every(x => x.own || x.diff > own.diff) }), alike)

  const start = req => main((_, r) => globalThis.__app.session.start(r), { intent: 'lite', mode: 'region', ...req })
  const active = () => main(() => globalThis.__app.session.active())
  const windows = () => main(() => globalThis.__app.kit.all('overlay').map(w => ({ id: w.webContents.id, r: globalThis.T.rect(w), url: w.webContents.getURL() })))
  const pages = () => app.windows().filter(w => w.url().includes('/overlay/'))

  for (const [i, d] of list.entries()) {
    console.log(`\n— monitor ${i + 1}: ${d.px.w}x${d.px.h} al ${d.scale * 100} %`)
    await start()
    const at = (await windows()).map(w => w.r), mine = at.find(r => Math.abs(r.x - d.px.x) <= 2 && Math.abs(r.y - d.px.y) <= 2)
    ok('la capa empieza en el primer píxel', mine && mine.x === d.px.x && mine.y === d.px.y, { capas: at, monitor: d.px })
    ok('y lo cubre entero', mine && mine.x + mine.w >= d.px.x + d.px.w && mine.y + mine.h >= d.px.y + d.px.h && mine.w - d.px.w <= 3 && mine.h - d.px.h <= 3, { capa: mine, monitor: d.px })
    let page = null
    for (const p of pages()) if (await p.evaluate(([w, h]) => { const c = [...document.querySelectorAll('canvas')].find(c => c.width > 1); return c?.width === w && c.height === h }, [d.px.w, d.px.h])) page = p
    ok('dibuja un píxel por píxel', Boolean(page), await Promise.all(pages().map(p => p.evaluate(() => [...document.querySelectorAll('canvas')].map(c => [c.width, c.height])))))
    if (!page) { await main(() => globalThis.__app.session.cancel()); continue }
    const k = await page.evaluate(() => devicePixelRatio)
    ok('con la escala del monitor', k === d.scale, k)
    const box = await page.evaluate(() => { const c = [...document.querySelectorAll('canvas')].find(c => c.width > 1), r = c.getBoundingClientRect(); return [r.x, r.y, r.width * devicePixelRatio, r.height * devicePixelRatio] })
    ok('sin correrla ni estirarla', box[0] === 0 && box[1] === 0 && Math.abs(box[2] - d.px.w) < .1 && Math.abs(box[3] - d.px.h) < .1, box)
    ok('la barra entra en la pantalla', i > 0 || await page.evaluate(() => { const b = document.querySelector('[role=toolbar]')?.getBoundingClientRect(); return !b || (b.left >= 0 && b.right <= innerWidth) }))

    const css = v => (v + .5) / k, drag = async (x0, y0, x1, y1) => { await page.mouse.move(css(x0), css(y0)); await page.mouse.down(); await page.mouse.move(css((x0 + x1) >> 1), css((y0 + y1) >> 1), { steps: 2 }); await page.mouse.move(css(x1), css(y1), { steps: 2 }); await page.mouse.up() }
    // Medidas impares y hasta la última esquina, donde se nota cualquier redondeo
    for (const [name, r] of [['una zona del medio', { x: 333, y: 217, w: 501, h: 303 }], ['la esquina de abajo a la derecha', { x: d.px.w - 401, y: d.px.h - 301, w: 401, h: 301 }]]) {
      if (!await active()) await start()
      await main(() => { globalThis.T.image = null })
      await drag(r.x, r.y, r.x + r.w - 1, r.y + r.h - 1)
      await page.getByRole('button', { name: 'Copiar', exact: true }).waitFor({ timeout: 5000 })
      const bar = await page.getByRole('toolbar', { name: 'Edición rápida' }).evaluate(e => { const b = e.getBoundingClientRect(); return [b.left, b.top, innerWidth - b.right, innerHeight - b.bottom] })
      ok(`${name}: la barra queda a la vista`, bar.every(v => v >= 0), bar)
      await page.keyboard.press('Control+c')
      const got = await until(() => main(() => globalThis.T.image && [globalThis.T.image.width, globalThis.T.image.height]))
      ok(`${name}: mide lo marcado`, got && got[0] === r.w && got[1] === r.h, { got, r })
      const bad = await main((_, [id, r]) => globalThis.T.diff(id, r), [d.id, r])
      ok(`${name}: son esos píxeles, sin tocar`, bad === 0, bad)
      await until(async () => !(await active()))
      await sleep(250)
    }

    // Una ventana entera y sin nada encima, de las que haya abiertas en ese monitor
    const free = await main(async (_, d) => {
      const all = await globalThis.__app.platform.listWindows(), hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
      const w = all.find(w => w.bounds.w > 300 && w.bounds.h > 200 && w.bounds.x >= d.px.x && w.bounds.y >= d.px.y && w.bounds.x + w.bounds.w <= d.px.x + d.px.w && w.bounds.y + w.bounds.h <= d.px.y + d.px.h && !all.some(o => o.z < w.z && hit(o.bounds, w.bounds)))
      return w && { x: w.bounds.x - d.px.x, y: w.bounds.y - d.px.y, w: w.bounds.w, h: w.bounds.h }
    }, d)
    if (!free) console.log('      (no hay una ventana libre para probar)')
    else {
      await main(() => { globalThis.T.image = null })
      await start({ mode: 'window' })
      await page.mouse.move(css(free.x + (free.w >> 1)), css(free.y + (free.h >> 1))); await sleep(200)
      await page.mouse.down(); await page.mouse.up()
      await page.getByRole('button', { name: 'Copiar', exact: true }).waitFor({ timeout: 5000 })
      await page.keyboard.press('Control+c')
      const got = await until(() => main(() => globalThis.T.image && [globalThis.T.image.width, globalThis.T.image.height]))
      ok('ventana: mide lo que ocupa', got && got[0] === free.w && got[1] === free.h, { got, free })
      const bad = got && got[0] === free.w && got[1] === free.h ? await main((_, [id, r]) => globalThis.T.diff(id, r), [d.id, free]) : 'otra medida'
      ok('ventana: son esos píxeles', bad === 0, { distintos: bad, de: free.w * free.h })
      await until(async () => !(await active()))
      await sleep(250)
    }

    // Fijada donde se capturó: tapa exactamente lo mismo
    const pin = await main(async (_, d) => {
      const { pins, kit } = globalThis.__app, w = 501, h = 303, before = new Set(kit.all('pin'))
      const at = { x: d.px.x + 336, y: d.px.y + 216, w, h }
      pins.add({ width: w, height: h, data: new Uint8Array(w * h * 4).fill(255) }, d.scale, at)
      await new Promise(r => setTimeout(r, 1200))
      const win = kit.all('pin').find(x => !before.has(x)), r = globalThis.T.rect(win), dpr = await win.webContents.executeJavaScript('devicePixelRatio')
      win.destroy()
      return { r, at, dpr }
    }, d)
    ok('fijada: queda en su lugar', Math.abs(pin.r.x - pin.at.x) <= 2 && Math.abs(pin.r.y - pin.at.y) <= 2 && pin.r.w - pin.at.w >= 0 && pin.r.w - pin.at.w <= 2 && pin.r.h - pin.at.h >= 0 && pin.r.h - pin.at.h <= 2 && pin.dpr === d.scale, pin)

    // Avisos: dentro del área útil de ese monitor
    const toast = await main(async (_, i) => {
      const { platform, toast, kit } = globalThis.__app, was = platform.pointerDisplay
      // El de la copia anterior puede seguir a la vista, y a propósito no salta de monitor
      toast.close()
      for (let n = 0; n < 60 && kit.all('toast').some(w => w.isVisible()); n++) await new Promise(r => setTimeout(r, 50))
      platform.pointerDisplay = () => platform.displays()[i]
      toast.show({ id: null, kind: 'ok', title: 'Prueba', detail: 'Aviso de prueba' })
      await new Promise(r => setTimeout(r, 1200))
      const w = kit.all('toast')[0], b = w?.isVisible() ? w.getBounds() : null
      toast.close(); platform.pointerDisplay = was
      await new Promise(r => setTimeout(r, 400))
      return b
    }, i)
    ok('aviso: entra en ese monitor', toast && toast.x >= d.work.x && toast.y >= d.work.y && toast.x + toast.width <= d.work.x + d.work.width + 1 && toast.y + toast.height <= d.work.y + d.work.height + 1, { toast, work: d.work })
  }

  console.log('\n— todos juntos')
  await main(() => { globalThis.T.image = null })
  await start({ intent: 'direct', mode: 'fullscreen' })
  const size = await until(() => main(() => globalThis.T.image && [globalThis.T.image.width, globalThis.T.image.height]))
  const x0 = Math.min(...list.map(d => d.px.x)), y0 = Math.min(...list.map(d => d.px.y)), want = [Math.max(...list.map(d => d.px.x + d.px.w)) - x0, Math.max(...list.map(d => d.px.y + d.px.h)) - y0]
  ok('mide el escritorio entero', size && size[0] === want[0] && size[1] === want[1], { size, want })
  for (const [i, d] of list.entries()) { const bad = await main((_, [id, r, x, y]) => globalThis.T.diff(id, r, x, y), [d.id, { x: 0, y: 0, w: d.px.w, h: d.px.h }, d.px.x - x0, d.px.y - y0]); ok(`monitor ${i + 1} en su lugar, píxel por píxel`, bad === 0, bad) }
} catch (e) { failed++; console.log('FALLA', e.message.split('\n').slice(0, 8).join(' | ')) } finally {
  const gone = new Promise(r => app.process().once('exit', r))
  await main(() => { setTimeout(() => globalThis.__app.quit(), 0) }).catch(() => {})
  if (await Promise.race([gone, sleep(9000).then(() => 'colgada')]) === 'colgada') { failed++; console.log('FALLA no cerró sola'); app.process().kill() }
}
console.log(failed ? `\n${failed} fallas` : '\ntodo bien')
process.exit(failed ? 1 : 0)
