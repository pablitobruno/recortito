// Prueba del motor real de Windows. Solo imprime números: no guarda ni muestra imágenes del escritorio.
import koffi from 'koffi'
import { join } from 'node:path'
import { BrowserWindow, app, screen } from 'electron'
import { registerScheme, serveApp } from '../../../src/main/app/protocol'
import { createWindowKit } from '../../../src/main/app/windows'
import { countdownPage, createCountdown } from '../../../src/main/capture/countdown'
import { grabWithDesktopCapturer } from '../../../src/main/platform/desktop-capturer'
import { crop, isBlack } from '../../../src/main/platform/pixels'
import { createWin32 } from '../../../src/main/platform/win32'
import { grabCursorPatch, grabRect } from '../../../src/main/platform/win32/gdi'
import { foreground, grabWindow, listWindows } from '../../../src/main/platform/win32/windows'

const u = koffi.load('user32.dll'), k = koffi.load('kernel32.dll')
const gui = u.func('uint32 GetGuiResources(void *p, uint32 f)'), me = k.func('void *GetCurrentProcess()')
const objects = (): { gdi: number; user: number } => ({ gdi: gui(me(), 0), user: gui(me(), 1) })
const sleep = (ms: number): Promise<void> => new Promise(r => setTimeout(r, ms))
const out: Record<string, unknown> = {}
const time = async <T>(name: string, n: number, fn: () => T | Promise<T>): Promise<T> => {
  const ms: number[] = []
  let last!: T
  for (let i = 0; i < n; i++) { const t = performance.now(); last = await fn(); ms.push(performance.now() - t) }
  ms.sort((a, b) => a - b)
  out[`${name} ms (mediana/máx)`] = [ms[n >> 1]!.toFixed(1), ms.at(-1)!.toFixed(1)].join(' / ')
  return last
}
const pixel = (p: { data: Uint8Array }, i = 0): string => [...p.data.subarray(i * 4, i * 4 + 4)].join(',')

async function run(): Promise<void> {
  const p = createWin32(e => { out.error = String(e) }, () => new Map()), d = screen.getPrimaryDisplay()
  const phys = p.physicalBounds(d)
  out.display = { dip: d.bounds, scale: d.scaleFactor, phys }
  const shot = await time('grabDisplay', 15, () => p.grabDisplay(d))
  out.size = [shot.width, shot.height, shot.data.length === shot.width * shot.height * 4, 'negra:', isBlack(shot)]
  let opaque = true
  for (let i = 3; i < shot.data.length; i += 4) if (shot.data[i] !== 255) { opaque = false; break }
  out.opaque = opaque
  await time('listWindows', 15, () => p.listWindows())
  const list = await p.listWindows()
  out.windows = { total: list.length, conTitulo: list.filter(w => w.title).length, conApp: list.filter(w => w.app).length, ordenadas: list.every((w, i) => !i || list[i - 1]!.z < w.z) }
  const cur = await time('grabCursor', 15, () => p.grabCursor())
  await p.grabDisplay(d)
  await time('grabCursor sobre la captura', 1, () => p.grabCursor())
  const fresh = await p.grabDisplay(d), over = await p.grabCursor()
  const plain = over && crop(fresh, { x: over.x - phys.x, y: over.y - phys.y, w: over.width, h: over.height })
  let drawn = 0
  if (over && plain && plain.width === over.width) for (let i = 0; i < over.data.length; i += 4) if (over.data[i] !== plain.data[i] || over.data[i + 1] !== plain.data[i + 1]) drawn++
  out.cursor = cur && { w: cur.width, h: cur.height, pixelesDibujados: drawn }
  const dc = await time('desktopCapturer', 3, () => grabWithDesktopCapturer(d, phys))
  out.fallbackSize = [dc.width, dc.height]

  // Ventana propia con colores conocidos: exactitud, ventana tapada y filtro del proceso propio
  const page = 'data:text/html,<body style="margin:0;background:linear-gradient(90deg,rgb(200,30,10) 50%25,rgb(10,60,220) 50%25)">'
  const a = new BrowserWindow({ x: 40, y: 40, width: 240, height: 160, frame: false, thickFrame: false, roundedCorners: false, show: false, skipTaskbar: true, focusable: false })
  await a.loadURL(page)
  a.setAlwaysOnTop(true, 'screen-saver')
  a.showInactive()
  await sleep(400)
  const r = screen.dipToScreenRect(a, a.getBounds()), rect = { x: r.x, y: r.y, w: r.width, h: r.height }
  const g = grabRect(rect)
  out.exact = { izq: pixel(g, 5 * g.width + 5), der: pixel(g, 5 * g.width + g.width - 5), tam: [g.width, g.height] }
  const id = String(a.getNativeWindowHandle().readBigUInt64LE())
  out.ownHidden = !listWindows(process.pid).some(w => w.id === id) && await grabWindow(id, process.pid) === null
  const seen = listWindows(0).find(w => w.id === id)
  out.bounds = seen && { dwm: seen.bounds, esperado: rect }
  const cover = new BrowserWindow({ x: 30, y: 30, width: 300, height: 200, frame: false, show: false, skipTaskbar: true, focusable: false, backgroundColor: '#00ff00' })
  await cover.loadURL('data:text/html,<body style="background:lime">')
  cover.setAlwaysOnTop(true, 'screen-saver')
  cover.showInactive()
  await sleep(300)
  const pw = await time('grabWindow tapada', 10, () => grabWindow(id, 0))
  out.covered = { enPantalla: pixel(grabRect(rect), 5 * g.width + 5), printWindow: pw && pixel(pw, 5 * pw.width + 5), tam: pw && [pw.width, pw.height] }
  cover.destroy()
  a.setContentProtection(true)
  await sleep(150)
  out.protectedIsNull = await grabWindow(id, 0) === null
  a.setContentProtection(false)
  a.minimize()
  await sleep(200)
  out.minimizedIsNull = await grabWindow(id, 0) === null
  a.destroy()
  await sleep(100)
  out.invalid = (await Promise.all([id, '0', '-5', 'abc', '99999999999999999999999', '18446744073709551615'].map(x => grabWindow(x, 0)))).map(x => x === null)
  out.foregroundType = typeof foreground(process.pid)

  // Fugas: cada captura crea y libera un DC, un mapa de bits y las máscaras del puntero
  grabRect(phys); grabCursorPatch(); listWindows(process.pid)
  const before = objects()
  for (let i = 0; i < 200; i++) {
    await p.grabDisplay(d)
    grabCursorPatch()
    listWindows(process.pid)
    if (i % 20 === 0) for (const w of listWindows(process.pid).slice(0, 2)) await grabWindow(w.id, process.pid)
  }
  out.leak = { antes: before, despues: objects() }
  // La falla también tiene que liberar
  let failures = 0
  for (let i = 0; i < 50; i++) try { grabRect({ x: 0, y: 0, w: 2_000_000, h: 2_000_000 }) } catch { failures++ }
  out.leakOnError = { fallas: failures, despues: objects() }

  // Tiempo que tarda en irse de la pantalla una ventana como Completa
  const f = new BrowserWindow({ x: 60, y: 60, width: 520, height: 420, show: false, skipTaskbar: true, titleBarStyle: 'hidden', titleBarOverlay: { height: 48 }, backgroundMaterial: 'mica' })
  await f.loadURL('data:text/html,<body style="margin:0;background:rgb(255,0,255)">')
  f.setAlwaysOnTop(true, 'screen-saver')
  f.showInactive()
  await sleep(600)
  const spot = { x: rect.x + 120, y: rect.y + 200, w: 4, h: 4 }
  out.fullVisible = pixel(grabRect(spot))
  const t0 = performance.now()
  f.hide()
  let gone = 0
  while (performance.now() - t0 < 1000) { const [r0, g0, b0] = grabRect(spot).data; if (Math.abs(r0! - 255) + g0! + Math.abs(b0! - 255) > 0 && !gone) gone = performance.now() - t0; await sleep(4) }
  const settled = pixel(grabRect(spot))
  f.showInactive()
  await sleep(400)
  const t1 = performance.now()
  f.hide()
  while (pixel(grabRect(spot)) !== settled && performance.now() - t1 < 1000) await sleep(2)
  out.hideMs = { primerCambio: gone.toFixed(0), limpio: (performance.now() - t1).toFixed(0) }
  f.destroy()

  // La cuenta regresiva no sale en la foto, ni mientras se ve ni después
  const here = import.meta.dirname
  const kit = createWindowKit({ preload: join(here, '../preload/index.cjs'), icon: null, devUrl: null, offscreen: false, quitting: () => true })
  serveApp(join(here, '../renderer'), { countdown: () => countdownPage(true) }, null)
  const count = createCountdown({ kit, dark: () => true })
  const wa = d.workArea, zone = screen.dipToScreenRect(null, { x: Math.round(wa.x + wa.width / 2) - 116, y: wa.y + 16, width: 232, height: 56 })
  const area = { x: zone.x, y: zone.y, w: zone.width, h: zone.height }
  const diff = (m: Uint8Array, n: Uint8Array): number => { let c = 0; for (let i = 0; i < m.length; i += 4) if (m[i] !== n[i] || m[i + 1] !== n[i + 1] || m[i + 2] !== n[i + 2]) c++; return c }
  const clean = grabRect(area)
  const t2 = performance.now()
  const running = count.run(2, d)
  await sleep(900)
  const w = kit.all('countdown')[0]
  out.countdown = { visible: w?.isVisible(), foco: w?.isFocused(), texto: await w?.webContents.executeJavaScript('document.body.innerText'), diferentesDurante: diff(clean.data, grabRect(area).data), pixeles: area.w * area.h }
  out.countdownResult = [await running, `${(performance.now() - t2).toFixed(0)} ms`, 'diferentes después:', diff(clean.data, grabRect(area).data)]
  const cancelled = count.run(10, d)
  await sleep(400)
  await kit.all('countdown')[0]?.webContents.executeJavaScript('document.querySelector("a").click()')
  out.countdownCancel = [await cancelled, kit.all('countdown').length]
  out.crop = crop(clean, { x: -5, y: -5, w: 10, h: 10 })?.width
}

registerScheme()
app.setPath('userData', process.env.RECORTITO_USERDATA!)
app.on('window-all-closed', () => {})
app.whenReady().then(run).catch(e => { out.FAIL = e instanceof Error ? e.stack : String(e) }).finally(() => {
  console.log(JSON.stringify(out, null, 1))
  app.exit(out.FAIL ? 1 : 0)
})
