import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'

// Solo main y preload: las páginas de estas pruebas son las mínimas de `pages`, no la interfaz real
export default defineConfig({
  main: { build: { rollupOptions: { input: { index: resolve('src/main/index.ts'), recognizer: resolve('src/main/recognize/worker.ts'), native: resolve('tests/main-core/harness/native.ts') } } } },
  preload: { build: { rollupOptions: { input: resolve('src/preload/index.ts'), output: { format: 'cjs', entryFileNames: '[name].cjs' } } } }
})
