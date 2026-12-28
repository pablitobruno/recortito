import { app } from 'electron'

export interface TestEnv { userData: string | null; fakeScreen: string | null; offscreen: boolean; any: boolean }

/** Variables de prueba. Una app instalada las ignora: nadie puede cambiarle la pantalla ni la carpeta desde afuera. */
export function testEnv(): TestEnv {
  const get = (name: string): string | null => app.isPackaged ? null : process.env[name] || null
  const userData = get('RECORTITO_USERDATA'), fake = get('RECORTITO_FAKE_SCREEN'), off = get('RECORTITO_OFFSCREEN')
  const env = { userData, fakeScreen: fake === '0' ? null : fake, offscreen: off !== null && off !== '0' }
  return { ...env, any: env.userData !== null || env.fakeScreen !== null || env.offscreen }
}
