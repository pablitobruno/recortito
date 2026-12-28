// Genera todos los íconos a partir de los SVG de build/icono.
// Uso: node scripts/iconos.mjs [--muestra archivo.png]
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const self = fileURLToPath(import.meta.url)
const root = resolve(dirname(self), '..')
const src = join(root, 'build/icono')

if (!process.versions.electron) {
  const { default: electron } = await import('electron')
  const userData = mkdtempSync(join(tmpdir(), 'iconos-'))
  const r = spawnSync(electron, [self, `--user-data-dir=${userData}`, ...process.argv.slice(2)], { stdio: 'inherit' })
  rmSync(userData, { recursive: true, force: true, maxRetries: 5 })
  process.exit(r.status ?? 1)
}

const inner = file => readFileSync(join(src, file), 'utf8').replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '')
const SMALL = 40

/** pad y radius en unidades del lienzo de 1024. `small` elige el dibujo simplificado. */
function tileBody(small, pad, radius) {
  const art = small ? inner('chico.svg') : ['2-seleccion', '3-tijera'].map(n => inner(`capas/${n}.svg`)).join('')
  const scale = (1024 - pad * 2) / 1024
  return `<clipPath id="placa"><rect width="1024" height="1024" rx="${radius}"/></clipPath>
    <g transform="translate(${pad},${pad}) scale(${scale})" clip-path="url(#placa)">${inner('capas/1-fondo.svg')}${art}</g>`
}
const tile = (size, pad, radius) => svg(size, tileBody(size <= SMALL, pad, radius))
const mono = (size, color) => svg(size, `<g color="${color}">${inner('bandeja.svg')}</g>`)
const svg = (size, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1024 1024">${body}</svg>`

/** 256 va como PNG; los menores como mapa de bits de 32 bits, que es lo que entiende todo Windows. */
function ico(images) {
  const blobs = images.map(i => i.size >= 256 ? i.png : dib(i))
  const head = Buffer.alloc(6 + 16 * images.length)
  head.writeUInt16LE(1, 2)
  head.writeUInt16LE(images.length, 4)
  let offset = head.length
  images.forEach(({ size }, n) => {
    const at = 6 + n * 16
    head[at] = head[at + 1] = size % 256
    head.writeUInt16LE(1, at + 4)
    head.writeUInt16LE(32, at + 6)
    head.writeUInt32LE(blobs[n].length, at + 8)
    head.writeUInt32LE(offset, at + 12)
    offset += blobs[n].length
  })
  return Buffer.concat([head, ...blobs])
}
function dib({ size, rgba }) {
  const maskRow = Math.ceil(size / 32) * 4
  const out = Buffer.alloc(40 + size * size * 4 + maskRow * size)
  out.writeUInt32LE(40, 0)
  out.writeInt32LE(size, 4)
  out.writeInt32LE(size * 2, 8)
  out.writeUInt16LE(1, 12)
  out.writeUInt16LE(32, 14)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const from = ((size - 1 - y) * size + x) * 4
    const to = 40 + (y * size + x) * 4
    out[to] = rgba[from + 2]; out[to + 1] = rgba[from + 1]; out[to + 2] = rgba[from]; out[to + 3] = rgba[from + 3]
    if (rgba[from + 3] === 0) out[40 + size * size * 4 + y * maskRow + (x >> 3)] |= 0x80 >> (x & 7)
  }
  return out
}

const ICNS = { icp4: 16, icp5: 32, icp6: 64, ic07: 128, ic08: 256, ic09: 512, ic10: 1024, ic11: 32, ic12: 64, ic13: 256, ic14: 512 }
function icns(bySize) {
  const parts = Object.entries(ICNS).map(([type, size]) => {
    const png = bySize.get(size)
    const head = Buffer.alloc(8)
    head.write(type, 0, 'ascii')
    head.writeUInt32BE(png.length + 8, 4)
    return Buffer.concat([head, png])
  })
  const body = Buffer.concat(parts)
  const head = Buffer.alloc(8)
  head.write('icns', 0, 'ascii')
  head.writeUInt32BE(body.length + 8, 4)
  return Buffer.concat([head, body])
}

const { app, BrowserWindow } = await import('electron')
// Sin await en el nivel superior: con ES modules, "ready" no llega hasta que el módulo termina de cargar
app.whenReady().then(run).then(() => app.exit(0), e => { console.error(e); app.exit(1) })

async function run() {
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true } })
  await win.loadURL('data:text/html,<meta charset=utf-8>')
  const draw = async (size, markup) => {
    const out = await win.webContents.executeJavaScript(`(async () => {
      const img = new Image()
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(${JSON.stringify(markup)})
      await img.decode()
      const c = new OffscreenCanvas(${size}, ${size}), g = c.getContext('2d')
      g.drawImage(img, 0, 0, ${size}, ${size})
      const b64 = async blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = no; r.readAsDataURL(blob) })
      return { png: await b64(await c.convertToBlob({ type: 'image/png' })), rgba: await b64(new Blob([g.getImageData(0, 0, ${size}, ${size}).data])) }
    })()`)
    return { size, png: Buffer.from(out.png, 'base64'), rgba: Buffer.from(out.rgba, 'base64') }
  }
  const all = async (sizes, make) => { const r = []; for (const s of sizes) r.push(await draw(s, make(s))); return r }
  const save = (file, data) => { mkdirSync(dirname(join(root, file)), { recursive: true }); writeFileSync(join(root, file), data); console.log(`${file}  ${data.length} bytes`) }

  const app256 = await all([16, 20, 24, 32, 40, 48, 64, 128, 256], s => tile(s, 0, 216))
  save('build/icon.ico', ico(app256))
  const mac = await all([16, 32, 64, 128, 256, 512, 1024], s => tile(s, s <= SMALL ? 40 : 100, 230))
  save('build/icon.icns', icns(new Map(mac.map(i => [i.size, i.png]))))
  save('resources/icons/icon.png', (await draw(512, tile(512, 0, 216))).png)
  // Barra de título y bienvenida de Completa
  save('src/renderer/full/assets/icon.png', (await draw(48, svg(48, tileBody(true, 0, 216)))).png)
  save('src/renderer/full/assets/icon-large.png', (await draw(96, svg(96, tileBody(false, 0, 216)))).png)

  const tray = [16, 20, 24, 32, 40, 48]
  save('resources/icons/tray.ico', ico(await all(tray, s => tile(s, 0, 216))))
  // El nombre dice sobre qué tema de barra de tareas va, no el color del dibujo
  save('resources/icons/tray-dark.ico', ico(await all(tray, s => mono(s, '#ffffff'))))
  save('resources/icons/tray-light.ico', ico(await all(tray, s => mono(s, '#1b1b1b'))))
  save('resources/icons/trayTemplate.png', (await draw(18, mono(18, '#000000'))).png)
  save('resources/icons/trayTemplate@2x.png', (await draw(36, mono(36, '#000000'))).png)

  const at = process.argv.indexOf('--muestra')
  if (at > 0) await sheet(win, resolve(process.argv[at + 1]), save, { app256, mac, dark: await all(tray, s => mono(s, '#ffffff')), light: await all(tray, s => mono(s, '#1b1b1b')) })
}

/** Lámina para revisar a ojo: cada tamaño real y, al lado, ampliado sin suavizar. */
async function sheet(win, file, _save, groups) {
  const rows = [['#f3f3f3', groups.app256], ['#202020', groups.app256], ['#202020', groups.dark], ['#e8e8e8', groups.light], ['#8fa3b8', groups.mac.slice(0, 5)]]
  const spec = rows.map(([bg, list]) => ({ bg, list: list.filter(i => i.size <= 256).map(i => ({ size: i.size, src: `data:image/png;base64,${i.png.toString('base64')}` })) }))
  const b64 = await win.webContents.executeJavaScript(`(async () => {
    const spec = ${JSON.stringify(spec)}, W = 1500, H = 280
    const c = new OffscreenCanvas(W, H * spec.length), g = c.getContext('2d')
    g.imageSmoothingEnabled = false
    for (let r = 0; r < spec.length; r++) {
      g.fillStyle = spec[r].bg; g.fillRect(0, r * H, W, H)
      let x = 12
      for (const i of spec[r].list) {
        const img = new Image(); img.src = i.src; await img.decode()
        const k = i.size <= 32 ? 6 : 1
        g.drawImage(img, x, r * H + 12); x += i.size + 8
        if (k > 1) { g.drawImage(img, x, r * H + 12, i.size * k, i.size * k); x += i.size * k + 12 }
      }
    }
    const blob = await c.convertToBlob()
    return new Promise(ok => { const f = new FileReader(); f.onload = () => ok(f.result.split(',')[1]); f.readAsDataURL(blob) })
  })()`)
  writeFileSync(file, Buffer.from(b64, 'base64'))
}
