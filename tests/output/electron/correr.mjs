// node tests/output/electron/correr.mjs [--portapapeles]
// Compila la prueba, la corre suelta y empaquetada en asar, y borra lo que creó.
import { execFileSync, spawn } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createPackage } from '@electron/asar'
import electron from 'electron'

const root = resolve(import.meta.dirname, '../../..'), dir = mkdtempSync(join(tmpdir(), 'recortito-electron-')), appDir = join(dir, 'app')
const cache = 'recortito-prueba-updater'
let code = 0
const run = target => new Promise(done => {
  const data = join(dir, `datos${code}${readdirSync(dir).length}`)
  mkdirSync(data)
  const env = { ...process.env, PRUEBA_DIR: data, ...(process.argv.includes('--portapapeles') && { PRUEBA_PORTAPAPELES: '1' }) }
  const p = spawn(electron, [target], { stdio: 'inherit', env }), timer = setTimeout(() => p.kill(), 120_000)
  p.on('exit', c => { clearTimeout(timer); if (c !== 0) code = 1; done(data) })
})
try {
  execFileSync(process.execPath, [join(root, 'node_modules/electron-vite/bin/electron-vite.js'), 'build', '--config', 'tests/output/electron/vite.config.ts', '--outDir', join(appDir, 'out'), '--logLevel', 'warn'], { cwd: root, stdio: 'inherit' })
  writeFileSync(join(appDir, 'package.json'), JSON.stringify({ name: 'prueba', version: '0.1.0', type: 'module', main: 'out/main/index.js' }))
  writeFileSync(join(appDir, 'dev-app-update.yml'), `provider: generic\nurl: http://127.0.0.1:1\nupdaterCacheDirName: ${cache}\n`)
  // Las dependencias quedan afuera del paquete compilado, igual que en la app
  cpSync(join(root, 'node_modules'), join(appDir, 'node_modules'), { recursive: true, filter: s => !/node_modules[\\/](?!gifenc|electron-updater|builder-util-runtime|fs-extra|js-yaml|lazy-val|lodash|semver|tiny-typed-emitter|graceful-fs|jsonfile|universalify|argparse|debug|ms|sax)[^\\/]/.test(s.slice(root.length)) })
  const data = await run(appDir)
  await createPackage(appDir, join(dir, 'app.asar'))
  await run(join(dir, 'app.asar'))
  if (process.argv.includes('--conservar')) cpSync(join(data, 'salida'), process.argv.at(-1), { recursive: true })
} finally {
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
  rmSync(join(process.env.LOCALAPPDATA ?? join(homedir(), 'Library/Caches'), cache), { recursive: true, force: true })
}
process.exit(code)
