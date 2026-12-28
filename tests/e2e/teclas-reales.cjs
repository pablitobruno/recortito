// Prueba a mano del reemplazo de teclas contra el teclado de verdad: aprieta F16, que casi ningún teclado tiene, y espera F15.
// Uso: npx electron tests/e2e/teclas-reales.cjs <carpeta compilada>. No abre ventanas ni toca Impr Pant.
const { app, globalShortcut, utilityProcess } = require('electron')
const { execFileSync } = require('node:child_process')
const { resolve } = require('node:path')
const koffi = require('koffi')

const user = koffi.load('user32.dll')
const SendInput = user.func('uint32 SendInput(uint32 n, void *inputs, int size)')
const F15 = 0x7e, F16 = 0x7f, SHIFT = 0x10
const sleep = ms => new Promise(r => setTimeout(r, ms))
const send = (...keys) => {
  const b = Buffer.alloc(40 * keys.length)
  keys.forEach(([vk, up], i) => { b.writeUInt32LE(1, i * 40); b.writeUInt16LE(vk, i * 40 + 8); b.writeUInt32LE(up ? 2 : 0, i * 40 + 12) })
  SendInput(keys.length, b, 40)
}
let failed = 0
const ok = (name, pass, detail) => { if (!pass) failed++; console.log(pass ? 'ok   ' : 'FALLA', name, detail === undefined ? '' : JSON.stringify(detail)) }
const alive = pid => execFileSync('tasklist', ['/FI', `PID eq ${pid}`, '/NH'], { encoding: 'utf8' }).includes(String(pid))
const hook = (parent, swaps) => utilityProcess.fork(resolve(process.argv.at(-1), 'main/key-hook.js'), [String(parent), JSON.stringify(swaps)], { stdio: 'inherit' })
const ready = p => Promise.race([new Promise(r => p.once('message', m => r(m === 'ready'))), sleep(8000).then(() => false)])

app.whenReady().then(async () => {
  const hits = { F15: 0, 'Shift+F15': 0, F16: 0, 'Shift+F16': 0 }
  let at = 0
  // F16 también queda registrada: si se escapa, se cuenta acá y no le llega a ningún programa
  for (const k of Object.keys(hits)) if (!globalShortcut.register(k, () => { hits[k]++; at = performance.now() })) throw new Error(`${k} está ocupada`)
  const began = performance.now()
  const p = hook(process.pid, [{ vk: F16, mods: 0, to: F15 }])
  // Al grabar un atajo arranca con el clic: tiene que estar listo antes de que la persona llegue a apretar
  ok('avisa que está listo', await ready(p)); const took = performance.now() - began
  ok('arranca rápido', took < 1000, { ms: Math.round(took) }); await sleep(150)

  send([F16], [F16, true]); await sleep(150)
  ok('F16 llega como F15 y no se escapa', hits.F15 === 1 && hits.F16 === 0, hits)
  send([F16], [F16], [F16], [F16, true]); await sleep(150)
  ok('mantenerla apretada cuenta una vez', hits.F15 === 2 && hits.F16 === 0, hits)
  send([SHIFT], [F16], [F16, true], [SHIFT, true]); await sleep(150)
  ok('con otros modificadores no la retiene', hits['Shift+F16'] === 1 && hits.F15 === 2, hits)

  const times = []
  for (let i = 0; i < 100; i++) { const t = performance.now(), n = hits.F15; send([F16], [F16, true]); while (hits.F15 === n && performance.now() - t < 500) await new Promise(setImmediate); times.push(at - t) }
  times.sort((a, b) => a - b)
  ok('tarda poco', times[95] < 30, { mediana: +times[50].toFixed(1), p95: +times[95].toFixed(1) })

  p.kill(); await sleep(400)
  const before = { ...hits }; send([F16], [F16, true]); await sleep(150)
  ok('al cerrarlo, la tecla vuelve a su dueño', hits.F16 === before.F16 + 1 && hits.F15 === before.F15, hits)

  // Un padre que muere: el proceso tiene que irse solo
  const parent = require('node:child_process').spawn('ping', ['-n', '30', '127.0.0.1'], { stdio: 'ignore' })
  const orphan = hook(parent.pid, [{ vk: F16, mods: 0, to: F15 }])
  await ready(orphan); await sleep(200)
  const pid = orphan.pid, was = alive(pid)
  parent.kill(); await sleep(600)
  ok('si la app muere, no queda nada escuchando', was && !alive(pid))
}).catch(e => { failed++; console.error(e) }).finally(() => { globalShortcut.unregisterAll(); app.exit(failed ? 1 : 0) })
setTimeout(() => { console.log('FALLA tardó demasiado'); app.exit(1) }, 50_000)
