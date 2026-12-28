// Pantalla completa directa con el motor real, sin mostrar ventanas ni atajos. Solo mide: borra la imagen antes de salir.
// Uso: npm run build && node tests/e2e/pantalla-real.mjs [carpeta out]
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import electronPath from 'electron'
import { _electron } from 'playwright-core'

const root = resolve(import.meta.dirname, '../..'), out = resolve(process.argv[2] ?? join(root, 'out'))
const ud = mkdtempSync(join(tmpdir(), 'recortito-real-')), folder = join(ud, 'capturas')
let app, bad = 0
const ok = (name, cond, extra) => { if (!cond) bad++; console.log(`${cond ? 'ok   ' : 'FALLA'} ${name}${extra === undefined ? '' : `  ${JSON.stringify(extra)}`}`) }
try {
  writeFileSync(join(ud, 'settings.json'), JSON.stringify({ v: 1, welcomed: true, output: { folder }, direct: ['save'], history: { enabled: false, readText: false }, ui: { toast: false } }))
  const env = { ...process.env, RECORTITO_USERDATA: ud, RECORTITO_OFFSCREEN: '1' }
  delete env.RECORTITO_FAKE_SCREEN; delete env.ELECTRON_RUN_AS_NODE
  app = await _electron.launch({ executablePath: electronPath, args: [join(out, 'main/index.js'), '--hidden'], env })
  const until = async (fn, ms = 10000) => { for (const t = Date.now(); ;) { const v = await fn(); if (v || Date.now() - t > ms) return v; await new Promise(r => setTimeout(r, 50)) } }
  await until(() => app.evaluate(() => Boolean(globalThis.__app)))
  ok('usa el motor real', await app.evaluate(() => globalThis.__app.platform.name) !== 'fake', await app.evaluate(() => globalThis.__app.platform.name))
  const want = await app.evaluate(() => { const p = globalThis.__app.platform; return p.displays().map(d => p.physicalBounds(d)) })
  await app.evaluate(() => globalThis.__app.session.start({ intent: 'direct', mode: 'fullscreen' }))
  const name = await until(() => existsSync(folder) && readdirSync(folder).find(f => f.endsWith('.png')))
  ok('queda guardada', Boolean(name))
  if (name) {
    const png = readFileSync(join(folder, name)), size = [png.readUInt32BE(16), png.readUInt32BE(20)]
    const all = [Math.max(...want.map(r => r.x + r.w)) - Math.min(...want.map(r => r.x)), Math.max(...want.map(r => r.y + r.h)) - Math.min(...want.map(r => r.y))]
    const one = want.some(r => r.w === size[0] && r.h === size[1])
    ok('mide los píxeles físicos', one || (size[0] === all[0] && size[1] === all[1]), { archivo: size, monitores: want })
    ok('no salió de un solo color', await app.evaluate(({ nativeImage }, b64) => { const d = nativeImage.createFromBuffer(Buffer.from(b64, 'base64')).toBitmap(), seen = new Set(); for (let i = 0; i < d.length && seen.size < 9; i += 4004) seen.add(d.readUInt32LE(i)); return seen.size > 1 }, png.toString('base64')))
  }
} finally {
  if (app) { const gone = new Promise(r => app.process().once('exit', r)); await app.evaluate(() => { setTimeout(() => globalThis.__app.quit(), 0) }).catch(() => {}); await Promise.race([gone, new Promise(r => setTimeout(r, 9000))]) }
  rmSync(ud, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
}
ok('la imagen quedó borrada', !existsSync(ud))
process.exit(bad ? 1 : 0)
