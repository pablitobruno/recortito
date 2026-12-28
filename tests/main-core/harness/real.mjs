// Lo que solo se puede medir a la vista: capas reales con colores planos, atajos reales y tiempos con GDI.
// Muestra colores lisos en la pantalla durante unos instantes. No guarda ni lee imágenes del escritorio.
// Uso: node tests/main-core/harness/real.mjs <carpeta out> <carpeta temporal>
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import electronPath from 'electron'
import { _electron } from 'playwright-core'

const [, , out, tmp] = process.argv
mkdirSync(tmp, { recursive: true })
const ud = mkdtempSync(join(tmp, 'real-'))
writeFileSync(join(ud, 'settings.json'), JSON.stringify({ v: 1, welcomed: true, output: { folder: ud }, direct: ['save'] }))
const run = async (env, fn) => {
  const app = await _electron.launch({ executablePath: electronPath, args: [resolve(out, 'main/index.js'), '--hidden'], env: { ...process.env, RECORTITO_USERDATA: ud, ...env } })
  try {
    for (let i = 0; i < 100 && !await app.evaluate(() => Boolean(globalThis.__app)); i++) await new Promise(r => setTimeout(r, 50))
    await new Promise(r => setTimeout(r, 1800))
    console.log(JSON.stringify(await app.evaluate(fn, resolve('package.json')), null, 1))
  } finally { await app.evaluate(() => { setTimeout(() => globalThis.__app.quit(), 0) }); await new Promise(r => app.process().on('exit', r)) }
}

console.log('A la vista, con colores lisos')
await run({ RECORTITO_FAKE_SCREEN: '', RECORTITO_OFFSCREEN: '' }, async ({ screen, globalShortcut }, pkg) => {
  const koffi = process.getBuiltinModule('module').createRequire(pkg)('koffi')
  const u = koffi.load('user32.dll'), g = koffi.load('gdi32.dll')
  const GetDC = u.func('void *GetDC(void *h)'), GetPixel = g.func('uint32 GetPixel(void *dc, int x, int y)'), front = u.func('void *GetForegroundWindow()')
  const sleep = ms => new Promise(r => setTimeout(r, ms)), a = globalThis.__app, dc = GetDC(null), res = {}
  res.hotkeys = a.hotkeys.status().map(s => `${s.id}=${s.state}`).join(' ')
  res.registrados = ['Super+Alt+Z', 'Super+Alt+X', 'Super+Alt+C', 'Super+Alt+V'].map(k => globalShortcut.isRegistered(k))
  res.ocupado = a.hotkeys.set('text', 'Alt+PrintScreen').state
  res.invalido = a.hotkeys.set('text', 'Control+NoExiste').state
  const d = screen.getPrimaryDisplay(), W = d.size.width * d.scaleFactor, H = d.size.height * d.scaleFactor
  let color = 0
  a.platform.grabDisplay = async x => { const b = a.platform.physicalBounds(x), data = new Uint8Array(b.w * b.h * 4); new Uint32Array(data.buffer).fill(color); return { width: b.w, height: b.h, data } }
  const cls = h => { if (!h) return null; const b = Buffer.alloc(256); return b.toString('utf16le', 0, u.func('int GetClassNameW(void *h, _Out_ void *b, int n)')(h, b, 128) * 2) }
  const before = front(), ov = a.kit.all('overlay')[0]
  const raf = () => ov.webContents.executeJavaScript('new Promise(r=>{let n=0;const f=()=>{n++;requestAnimationFrame(f)};requestAnimationFrame(f);setTimeout(()=>r(n+" cuadros, "+document.visibilityState),300)})')
  res.rafOcultaSinEstrenar = await raf()
  res.ciclos = []
  const colors = { rojo: 0xff0000ff, verde: 0xff00ff00, azul: 0xffff0000 }, names = Object.keys(colors)
  for (let i = 0; i < 6; i++) {
    const name = names[i % 3], own = colors[name] & 0xffffff
    color = colors[name] >>> 0
    const old = names.filter(n => n !== name).map(n => colors[n] & 0xffffff), seen = []
    const f0 = front()
    const t = performance.now()
    let shown = 0
    const timer = setInterval(() => {
      const p = GetPixel(dc, W >> 1, H >> 1)
      if (p === own && !shown) shown = performance.now() - t
      if (old.includes(p)) seen.push('anterior'); else if (p === 0) seen.push(`negro a los ${Math.round(performance.now() - t)} ms`)
    }, 1)
    await a.session.start({ intent: 'lite', mode: 'region' })
    const opened = performance.now() - t
    await sleep(150)
    const covers = [[2, 2], [W - 3, H - 3], [W >> 1, H - 20]].every(([x, y]) => GetPixel(dc, x, y) === own)
    const focused = ov.isFocused()
    const t1 = performance.now()
    let gone = 0
    a.session.cancel()
    const wait = setInterval(() => { if (!gone && GetPixel(dc, W >> 1, H >> 1) !== own) gone = performance.now() - t1 }, 1)
    await sleep(400)
    clearInterval(timer); clearInterval(wait)
    const flash = [...new Set(seen)]
    res.ciclos.push({ name, abierta: Math.round(opened), enPantalla: Math.round(shown), tapaTodo: covers, foco: focused, seVa: Math.round(gone), restos: flash, focoVuelve: front() === f0, clase: [cls(f0), cls(front())], propia: a.kit.all('overlay').some(w => w.isFocused()) })
  }
  res.rafOcultaDespues = await raf()
  const after = front()
  res.foco = { antes: cls(before), despues: cls(after), igual: after === before }
  u.func('int ReleaseDC(void *h, void *dc)')(null, dc)
  return res
})

console.log('Fuera de la vista, con GDI real')
await run({ RECORTITO_FAKE_SCREEN: '', RECORTITO_OFFSCREEN: '1' }, async () => {
  const a = globalThis.__app, sleep = ms => new Promise(r => setTimeout(r, ms)), ms = []
  for (let i = 0; i < 12; i++) {
    const t = performance.now()
    await a.session.start({ intent: 'lite', mode: 'region' })
    ms.push(Math.round(performance.now() - t))
    a.session.cancel()
    await sleep(250)
  }
  const mem = process.getBuiltinModule('process').memoryUsage()
  return { motor: a.platform.name, inicioAVisible: ms.sort((x, y) => x - y).join(' '), memoriaMainMB: Math.round(mem.rss / 1e6) }
})
