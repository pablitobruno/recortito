import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { svelte } from '@sveltejs/vite-plugin-svelte'
import { _electron, type ElectronApplication, type Page } from 'playwright-core'
import { build } from 'vite'
import type { Harness } from './harness/main'

declare global {
  interface Window { h: Harness }
  /** El mismo objeto, para usarlo dentro de page.evaluate. */
  const h: Harness
}

export interface Bench { app: ElectronApplication; page: Page; errors: string[]; close(): Promise<void> }

const here = import.meta.dirname
export const launch = async (dpr = 1): Promise<Bench> => {
  const dir = mkdtempSync(join(tmpdir(), 'recortito-editor-'))
  await build({
    configFile: false, logLevel: 'error', root: join(here, 'harness'), base: './', plugins: [svelte({ configFile: false })],
    build: { outDir: join(dir, 'page'), emptyOutDir: true, target: 'esnext', modulePreload: false, rollupOptions: { input: join(here, 'harness/index.html') } }
  })
  const exe = process.platform === 'darwin' ? 'Electron.app/Contents/MacOS/Electron' : process.platform === 'win32' ? 'electron.exe' : 'electron'
  const app = await _electron.launch({
    executablePath: resolve('node_modules/electron/dist', exe), args: [join(here, 'harness/electron.mjs')],
    env: { ...process.env as Record<string, string>, HARNESS_DATA: join(dir, 'data'), HARNESS_PAGE: join(dir, 'page/index.html'), HARNESS_DPR: String(dpr) }
  })
  const page = await app.firstWindow(), errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  await page.waitForFunction(() => !!window.h)
  return {
    app, page, errors,
    close: async () => { await app.close(); rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) }
  }
}
