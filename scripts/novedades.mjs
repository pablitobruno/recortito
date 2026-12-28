// CHANGELOG.md -> novedades.json, para la pantalla "Novedades".
// Uso: node scripts/novedades.mjs CHANGELOG.md src/shared/novedades.json
//      node scripts/novedades.mjs CHANGELOG.md --notas 0.1.0   (texto para la versión de GitHub)
import { readFileSync, writeFileSync } from 'node:fs'
// Node 22.18 o posterior lee TypeScript sin compilar: hay un solo lector del registro de cambios
import { parseChangelog } from '../src/shared/novedades.ts'

const [input, output, wanted] = process.argv.slice(2)
if (!input || !output) {
  console.error('Uso: node scripts/novedades.mjs CHANGELOG.md <salida.json | --notas versión>')
  process.exit(2)
}

const notes = parseChangelog(readFileSync(input, 'utf8'))
const fail = message => { console.error(message); process.exit(1) }
if (notes.length === 0) fail(`${input} no tiene ninguna versión con el formato "## [1.2.3] (2026-01-31)".`)

const seen = new Set()
for (const n of notes) {
  if (seen.has(n.version)) fail(`${input} tiene dos veces la versión ${n.version}. Dejá una sola.`)
  seen.add(n.version)
  if (!n.secciones.some(s => s.items.length)) fail(`La versión ${n.version} de ${input} no tiene ningún cambio escrito.`)
}

if (output === '--notas') {
  const note = notes.find(n => n.version === wanted)
  if (!note) fail(`${input} no tiene la versión ${wanted}.`)
  process.stdout.write(note.secciones.map(s => `### ${s.titulo}\n\n${s.items.map(i => `* ${i}`).join('\n')}\n`).join('\n'))
} else {
  writeFileSync(output, JSON.stringify(notes, null, 2) + '\n')
  console.log(`${output}: ${notes.length} ${notes.length === 1 ? 'versión' : 'versiones'}`)
}
