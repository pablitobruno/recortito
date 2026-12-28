// Comprueba la app ya empaquetada, sin instalarla: arranca, captura, lee texto y códigos con sus propios recursos, y sale.
// Uso: node scripts/empaquetar.mjs --win && node tests/e2e/empaquetada.mjs [ruta del ejecutable]
// Las variables de prueba no valen en la app empaquetada: usa la pantalla real una vez y borra la imagen apenas la mide.
// Corre con los atajos apagados, sin mostrar ventanas y con su propia carpeta de datos. No toca el portapapeles.
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright-core'

const exe = resolve(process.argv[2] ?? join(import.meta.dirname, '../../dist/win-unpacked/Recortito.exe'))
if (!existsSync(exe)) throw new Error(`No está ${exe}. Primero hay que empaquetar.`)
const sleep = ms => new Promise(r => setTimeout(r, ms))
const until = async (fn, ms = 15000) => { for (const t = Date.now(); ;) { const v = await fn(); if (v || Date.now() - t > ms) return v; await sleep(50) } }
let bad = 0
const ok = (name, cond, extra) => { if (!cond) bad++; console.log(`${cond ? 'ok   ' : 'FALLA'} ${name}${extra === undefined ? '' : `  ${JSON.stringify(extra)}`}`) }

const ud = mkdtempSync(join(tmpdir(), 'recortito-paquete-')), folder = join(ud, 'capturas')
const hotkeys = Object.fromEntries(['lite', 'full', 'directRegion', 'directWindow', 'directFullscreen', 'lastRegion', 'text', 'color'].map(k => [k, null]))
writeFileSync(join(ud, 'settings.json'), JSON.stringify({ v: 1, welcomed: true, hotkeys, output: { folder }, direct: ['save'], history: { enabled: false, readText: false }, ui: { toast: false }, updates: { auto: false } }))
const env = { ...process.env }
for (const k of ['ELECTRON_RUN_AS_NODE', 'RECORTITO_USERDATA', 'RECORTITO_FAKE_SCREEN', 'RECORTITO_OFFSCREEN']) delete env[k]
const child = spawn(exe, ['--hidden', `--user-data-dir=${ud}`, '--remote-debugging-port=0'], { env, stdio: 'ignore' })
const exited = new Promise(r => child.once('exit', r))
let browser
try {
  const portFile = join(ud, 'DevToolsActivePort')
  const port = await until(() => existsSync(portFile) && readFileSync(portFile, 'utf8').split('\n')[0])
  ok('arranca', Boolean(port))
  browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`)
  const page = await until(() => browser.contexts().flatMap(c => c.pages()).find(p => p.url().startsWith('app://recortito/overlay/')))
  await page.waitForFunction(() => document.documentElement.dataset.theme)
  const info = await page.evaluate(() => window.bridge.call('app:info'))
  ok('es la empaquetada', info.packaged === true, info)

  // Un texto y un código dibujados acá: nada de la pantalla del usuario pasa por el lector
  const read = lines => page.evaluate(async lines => {
    const c = new OffscreenCanvas(900, 300), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 900, 300); x.fillStyle = '#111'; x.font = '44px Segoe UI'
    lines.forEach((l, i) => x.fillText(l, 40, 90 + i * 90))
    return window.bridge.call('recognize:pixels', { width: 900, height: 300, data: new Uint8Array(x.getImageData(0, 0, 900, 300).data.buffer) })
  }, lines)
  const seen = await read(['Reunión del martes', 'Pedido 4471 entregado'])
  ok('lee texto con el lector de Windows', seen.engine === 'windows' && /4471/.test(seen.text) && /martes/i.test(seen.text), seen)
  // Un idioma que Windows no tiene obliga a usar el lector incluido
  await page.evaluate(() => window.bridge.call('settings:set', { ocr: { language: 'xx' } }))
  const own = await read(['Reunión del martes', 'Pedido 4471 entregado'])
  ok('lee texto con el lector incluido', own.engine === 'tesseract' && /4471/.test(own.text) && /martes/i.test(own.text), own.text)
  const code = await page.evaluate(async rows => {
    const n = rows[0].length, k = 8, side = (n + 8) * k, data = new Uint8Array(side * side * 4).fill(255)
    const on = (r, c) => { const ch = rows[r >> 1]?.[c]; return ch === '█' || ch === (r % 2 ? '▄' : '▀') }
    for (let y = 0; y < n * k; y++) for (let x = 0; x < n * k; x++) if (on(Math.floor(y / k), Math.floor(x / k))) data.fill(0, ((y + 4 * k) * side + x + 4 * k) * 4, ((y + 4 * k) * side + x + 4 * k) * 4 + 3)
    return window.bridge.call('recognize:pixels', { width: side, height: side, data })
  }, [
    '█▀▀▀▀▀█ ▄▀▄▄▀▄█ █ █▀▀▀▀▀█', '█ ███ █ █▄▄▄▀▄ ▄█ █ ███ █', '█ ▀▀▀ █  ▀█   █ ▀ █ ▀▀▀ █', '▀▀▀▀▀▀▀ █▄█ █ ▀ █ ▀▀▀▀▀▀▀',
    '█    ▄▀ ▀▄██▀▀██▀▀▀▄▄███ ', '██▀▀▄█▀ ██ ██ █▀▀██ ▀█ ▀█', '▄▄█ █ ▀ ▄▀▄ ▀ ▄▄█ ▀▄   ▄▀', '█ ▄▄▀▀▀▄▄  █▀▀ ▀ ▄▀█▀█▄▀█',
    '▀ ▀ ▀▀▀ ▄▀▄▀█▀███▀▀▀█ ▀  ', '█▀▀▀▀▀█  ████▀ ▄█ ▀ █  ▄█', '█ ███ █  ▄▀▄ █▄▀▀██▀▀ ▀▄▄', '█ ▀▀▀ █  ▀▀ ▄▀██▄▄ ▄▄▀▀ █',
    '▀▀▀▀▀▀▀ ▀▀ ▀    ▀    ▀  ▀'
  ])
  ok('lee un código QR', code.codes.some(c => c.text === 'https://recortito.test/qr'), code)

  const screen = await page.evaluate(() => window.bridge.call('settings:get').then(() => ({ w: Math.round(window.screen.width * devicePixelRatio), h: Math.round(window.screen.height * devicePixelRatio), more: window.screen.isExtended })))
  await page.evaluate(() => window.bridge.call('capture:start', { intent: 'direct', mode: 'fullscreen' }))
  const name = await until(() => existsSync(folder) && readdirSync(folder).find(f => f.endsWith('.png')))
  ok('captura directa guardada', Boolean(name))
  if (name) {
    const png = readFileSync(join(folder, name)), w = png.readUInt32BE(16), h = png.readUInt32BE(20)
    rmSync(join(folder, name))
    ok('con el tamaño físico', screen.more ? w >= screen.w && h >= screen.h : w === screen.w && h === screen.h, { archivo: [w, h], pantalla: screen })
    ok('la imagen quedó borrada', !existsSync(join(folder, name)))
  }

  await page.evaluate(() => { void window.bridge.call('app:quit') })
  ok('sale limpia', await Promise.race([exited, sleep(10000).then(() => 'colgada')]) === 0)
} finally {
  await browser?.close().catch(() => {})
  if (child.exitCode === null) { child.kill(); await exited }
  rmSync(ud, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 })
}
process.exit(bad ? 1 : 0)
