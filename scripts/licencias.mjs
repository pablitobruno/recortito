// Arma THIRD_PARTY_NOTICES.md con todo lo que viaja dentro de la app.
// Uso: node scripts/licencias.mjs            escribe el archivo
//      node scripts/licencias.mjs --control  solo comprueba que esté al día (para CI)
// Falla si algo tiene licencia GPL, AGPL, LGPL, desconocida o fuera de la lista permitida.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const target = join(root, 'THIRD_PARTY_NOTICES.md')
const ALLOWED = new Set(['MIT', 'ISC', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0', '0BSD', 'Zlib', 'BlueOak-1.0.0', 'CC0-1.0', 'Unlicense', 'Python-2.0', 'IJG', 'libpng-2.0', 'libtiff'])

/** Son dependencias de desarrollo, pero su código o sus dibujos terminan dentro del paquete. */
const BUNDLED = ['electron', 'svelte', '@fluentui/svg-icons', '@tesseract.js-data/eng', '@tesseract.js-data/spa']

/** Paquetes sin la licencia en su package.json, comprobada a mano en el sitio indicado. */
const REVIEWED = {}

/** Código compilado dentro de otros paquetes, que npm no declara. El último dato es su licencia, copiada en scripts/licencias. */
const EMBEDDED = [
  ['ZXing-C++', 'Apache-2.0', 'https://github.com/zxing-cpp/zxing-cpp', 'dentro de zxing-wasm'],
  ['Tesseract OCR', 'Apache-2.0', 'https://github.com/tesseract-ocr/tesseract', 'dentro de tesseract.js-core'],
  ['Leptonica', 'BSD-2-Clause', 'https://github.com/DanBloomberg/leptonica', 'dentro de tesseract.js-core', 'leptonica.txt'],
  ['libjpeg', 'IJG', 'https://ijg.org', 'dentro de tesseract.js-core'],
  ['libpng', 'libpng-2.0', 'https://github.com/pnggroup/libpng', 'dentro de tesseract.js-core'],
  ['LibTIFF', 'libtiff', 'https://gitlab.com/libtiff/libtiff', 'dentro de tesseract.js-core', 'libtiff.txt'],
  ['libwebp', 'BSD-3-Clause', 'https://chromium.googlesource.com/webm/libwebp', 'dentro de tesseract.js-core', 'libwebp.txt'],
  ['zlib', 'Zlib', 'https://github.com/madler/zlib', 'dentro de tesseract.js-core'],
  ['giflib', 'MIT', 'https://giflib.sourceforge.net', 'dentro de tesseract.js-core', 'giflib.txt'],
  ['OpenLibm', 'MIT AND ISC AND BSD-2-Clause', 'https://github.com/JuliaMath/openlibm', 'dentro de tesseract.js-core', 'openlibm.txt'],
  ['tessdata_best (datos de español e inglés)', 'Apache-2.0', 'https://github.com/tesseract-ocr/tessdata_best', 'dentro de @tesseract.js-data']
]

/** Titular de los paquetes MIT que no traen el archivo de licencia. */
const HOLDERS = { '@fluentui/svg-icons': '2020 Microsoft Corporation' }

const MIT = `Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`

/** Expresión SPDX simple: con OR alcanza una permitida, con AND tienen que serlo todas. */
const allowed = spdx => spdx.replace(/[()]/g, '').split(/\s+OR\s+/i).some(o => o.split(/\s+AND\s+/i).every(l => ALLOWED.has(l.trim())))

const readJson = file => JSON.parse(readFileSync(file, 'utf8'))
const lock = readJson(join(root, 'package-lock.json')).packages
const problems = []
const found = new Map()

for (const [path, entry] of Object.entries(lock)) {
  if (!path.startsWith('node_modules/')) continue
  const name = path.slice(path.lastIndexOf('node_modules/') + 'node_modules/'.length)
  if (entry.dev && !BUNDLED.includes(name)) continue
  // Binarios por sistema (koffi): se controla la licencia de todos y los nombra su paquete principal,
  // para que el archivo salga igual en Windows y en macOS
  if (entry.os || entry.cpu) {
    if (!allowed(entry.license ?? '')) problems.push(`${name}: licencia "${entry.license ?? 'desconocida'}"`)
    continue
  }
  const dir = join(root, path)
  if (!existsSync(join(dir, 'package.json'))) { problems.push(`${name}: no está instalado. Corré "npm ci" y probá de nuevo.`); continue }
  const pkg = readJson(join(dir, 'package.json'))
  const license = REVIEWED[name] ?? (typeof pkg.license === 'string' ? pkg.license : pkg.license?.type ?? pkg.licenses?.map(l => l.type).join(' OR ')) ?? 'desconocida'
  if (!allowed(license)) problems.push(`${name}@${pkg.version}: licencia "${license}"`)
  const file = readdirSync(dir).filter(f => /^(licen[cs]e|copying)(\.|$|-)/i.test(f)).sort()[0]
  const text = file ? readFileSync(join(dir, file), 'utf8').replace(/\r\n/g, '\n').trim() : null
  const repo = typeof pkg.repository === 'string' ? pkg.repository : pkg.repository?.url
  found.set(`${name}@${pkg.version}`, { name, version: pkg.version, license, text, url: link(repo) ?? `https://www.npmjs.com/package/${name}`, author: person(pkg.author) })
}
for (const [name, license] of EMBEDDED) if (!allowed(license)) problems.push(`${name}: licencia "${license}"`)

function link(repo) {
  if (!repo) return null
  const m = /^(?:github:)?([\w.-]+\/[\w.-]+)$/.exec(repo)
  if (m) return `https://github.com/${m[1]}`
  const clean = repo.replace(/^git\+/, '').replace(/^git:\/\//, 'https://').replace(/^(?:ssh:\/\/)?git@github\.com[:/]/, 'https://github.com/').replace(/\.git$/, '')
  return /^https?:\/\//.test(clean) ? clean : null
}
function person(a) {
  return typeof a === 'string' ? a.replace(/\s*[<(].*$/, '') : a?.name ?? null
}

if (problems.length) {
  console.error(`Hay ${problems.length} licencias que no se pueden incluir en la app:\n- ${problems.join('\n- ')}`)
  console.error('Quitá la dependencia o, si comprobaste la licencia a mano, anotala en REVIEWED dentro de scripts/licencias.mjs.')
  process.exit(1)
}

const bareOther = [...found.values()].filter(i => !i.text && i.license !== 'MIT')
if (bareOther.length) {
  console.error(`Falta el texto de la licencia de: ${bareOther.map(i => `${i.name} (${i.license})`).join(', ')}. Agregalo a scripts/licencias.mjs.`)
  process.exit(1)
}

const items = [...found.values()].sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : a.version < b.version ? -1 : 1)
const bare = items.filter(i => !i.text)
// Los textos iguales se escriben una sola vez
const texts = new Map()
for (const i of items) {
  if (!i.text) continue
  if (!texts.has(i.text)) texts.set(i.text, [])
  texts.get(i.text).push(i.name)
}
for (const [name, , , , file] of EMBEDDED) if (file) texts.set(readFileSync(join(root, 'scripts/licencias', file), 'utf8').replace(/\r\n/g, '\n').trim(), [name])
const out = [
  '# Avisos de terceros', '',
  'Recortito incluye el siguiente software y contenido de otras personas. Este archivo lo genera `scripts/licencias.mjs`; no lo edites a mano.', '',
  'El motor Chromium que viene con Electron tiene su propia lista en `LICENSES.chromium.html`, junto al programa instalado.', '',
  '| Componente | Versión | Licencia | Origen |', '|---|---|---|---|',
  ...items.map(i => `| ${i.name} | ${i.version} | ${i.license} | <${i.url}> |`),
  ...EMBEDDED.map(([name, license, url, where]) => `| ${name} (${where}) | - | ${license} | <${url}> |`), '',
  'Los íconos de la interfaz son Fluent UI System Icons, © Microsoft Corporation, licencia MIT. El ícono de Recortito es propio.', '',
  'This software is based in part on the work of the Independent JPEG Group.', '',
  '## Textos', '',
  `### ${bare.map(i => i.name).join(', ')}`, '',
  'Sus paquetes declaran la licencia MIT sin incluir el texto:', '',
  '```text', 'MIT License', '', ...bare.map(i => `Copyright (c) ${HOLDERS[i.name] ?? i.author ?? i.name} (${i.name})`), '', MIT, '```', '',
  ...[...texts].flatMap(([text, names]) => [`### ${names.join(', ')}`, '', '```text', text.replaceAll('```', "'''"), '```', ''])
].join('\n')

if (process.argv.includes('--control')) {
  const now = existsSync(target) ? readFileSync(target, 'utf8').replace(/\r\n/g, '\n') : ''
  if (now !== out) { console.error('THIRD_PARTY_NOTICES.md está desactualizado. Corré "node scripts/licencias.mjs" y guardá el resultado.'); process.exit(1) }
  console.log(`Licencias en orden: ${items.length + EMBEDDED.length} componentes.`)
} else {
  writeFileSync(target, out)
  console.log(`THIRD_PARTY_NOTICES.md: ${items.length + EMBEDDED.length} componentes.`)
}
