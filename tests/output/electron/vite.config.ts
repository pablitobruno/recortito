import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'

export default defineConfig({ main: { build: { rollupOptions: { input: { index: resolve('tests/output/electron/main.ts') } } } } })
