// Pruebas de punta a punta: compila en una carpeta temporal y corre cada *.e2e.mjs contra la app de verdad.
// Uso: npm run e2e [-- parte-del-nombre] [--conservar]
// Usan una pantalla inventada, ventanas fuera de la vista y su propia carpeta de datos: no tocan el escritorio ni el portapapeles.
import { spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '../..'), args = process.argv.slice(2)
const keep = args.includes('--conservar'), only = args.find(a => !a.startsWith('--')) ?? ''
// Lo compilado va adentro del proyecto para que encuentre node_modules
const built = join(root, 'node_modules/.cache/recortito-e2e')
const dir = mkdtempSync(join(tmpdir(), 'recortito-e2e-')), core = join(root, 'tests/main-core/harness')
const node = (...a) => spawnSync(process.execPath, a, { cwd: root, stdio: 'inherit' }).status ?? 1
const build = (out, ...more) => { if (node('node_modules/electron-vite/bin/electron-vite.js', 'build', '--logLevel', 'warn', '--outDir', out, ...more)) throw new Error('No compiló.') }

/** `principal` prueba main con páginas mínimas propias; el resto usa la app completa. */
const suites = readdirSync(import.meta.dirname).filter(f => f.endsWith('.e2e.mjs') && f.includes(only)).sort()
if (!suites.length) throw new Error(`No hay pruebas con "${only}" en el nombre.`)
rmSync(built, { recursive: true, force: true })
const failed = []
try {
  if (suites.some(f => !f.startsWith('principal'))) build(join(built, 'out'))
  if (suites.some(f => f.startsWith('principal'))) {
    build(join(built, 'main'), '--config', join(core, 'electron.vite.config.ts'))
    cpSync(join(core, 'pages'), join(built, 'main/renderer'), { recursive: true })
  }
  for (const f of suites) {
    const name = f.replace('.e2e.mjs', '')
    console.log(`\n════ ${name}`)
    if (node(join(import.meta.dirname, f), join(built, name === 'principal' ? 'main' : 'out'), join(dir, name))) failed.push(name)
  }
} finally {
  if (keep) console.log(`\nQuedó todo en ${dir}`)
  else rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
}
console.log(failed.length ? `\nCon fallas: ${failed.join(', ')}` : '\nTodas las pruebas de punta a punta pasaron')
process.exit(failed.length ? 1 : 0)
