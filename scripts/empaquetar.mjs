// Arma los paquetes con lo que ya está compilado en out/. Nunca publica.
// Uso: node scripts/empaquetar.mjs --win|--mac [más opciones de electron-builder]
// Si src/shared/repo.ts tiene un repositorio, el paquete lleva de dónde actualizarse; si no, electron-updater no tendría su archivo.
import { spawnSync } from 'node:child_process'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const { REPO } = await import('../src/shared/repo.ts')
const [owner, repo] = REPO?.split('/') ?? []
if (REPO && !(owner && repo)) throw new Error(`REPO tiene que ser 'dueño/repositorio' y dice '${REPO}'.`)
const publish = REPO ? ['-c.publish.provider=github', `-c.publish.owner=${owner}`, `-c.publish.repo=${repo}`] : []
const { status } = spawnSync(process.execPath, [join(root, 'node_modules/electron-builder/cli.js'), ...process.argv.slice(2), '--publish', 'never', ...publish], { cwd: root, stdio: 'inherit' })
process.exit(status ?? 1)
