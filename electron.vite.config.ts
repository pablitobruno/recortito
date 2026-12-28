import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'
import { svelte } from '@sveltejs/vite-plugin-svelte'

const page = (name: string) => resolve(`src/renderer/${name}/index.html`)

export default defineConfig({
  main: {
    build: {
      rollupOptions: {
        input: {
          index: resolve('src/main/index.ts'),
          // Proceso aparte: OCR de respaldo y lectura de códigos
          recognizer: resolve('src/main/recognize/worker.ts'),
          // Proceso aparte: reemplazo de los atajos de Windows
          'key-hook': resolve('src/main/platform/win32/key-hook.ts')
        }
      }
    }
  },
  // Los preload con sandbox tienen que ser CommonJS
  preload: { build: { rollupOptions: { output: { format: 'cjs', entryFileNames: '[name].cjs' } } } },
  renderer: {
    root: 'src/renderer',
    plugins: [svelte()],
    build: {
      rollupOptions: { input: { overlay: page('overlay'), full: page('full'), pin: page('pin'), toast: page('toast') } }
    }
  }
})
