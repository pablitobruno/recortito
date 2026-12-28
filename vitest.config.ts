import { defineConfig } from 'vitest/config'

// Las máquinas de GitHub son más lentas que una PC: varias pruebas abren programas de verdad
export default defineConfig({ test: { testTimeout: 30_000, hookTimeout: 40_000 } })
