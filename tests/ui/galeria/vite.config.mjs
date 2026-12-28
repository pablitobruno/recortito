import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defineConfig } from 'vite'
import { svelte } from '@sveltejs/vite-plugin-svelte'

export const outDir = join(tmpdir(), 'recortito-galeria')
export default defineConfig({
  root: import.meta.dirname, base: './', plugins: [svelte({ configFile: false })], logLevel: 'warn',
  build: { outDir, emptyOutDir: true, rollupOptions: { input: ['index.html', 'capa.html'].map(f => join(import.meta.dirname, f)) } }
})
