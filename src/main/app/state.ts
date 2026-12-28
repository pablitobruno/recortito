import { readFileSync, writeFileSync } from 'node:fs'
import type { Rect } from '../../shared/doc'

/** Lo que la app recuerda sola y no es una preferencia: posición de la ventana, última región, avisos ya vistos. */
export interface AppState { full: (Rect & { maximized: boolean }) | null; lastRegion: Rect | null; trayHint: boolean; /** Ruta registrada para abrir al iniciar sesión. */ loginPath: string | null; /** Última versión nueva que se avisó. */ toldUpdate: string | null }

const isRect = (v: unknown): v is Rect => {
  const r = v as Rect | null
  return typeof r === 'object' && r !== null && [r.x, r.y, r.w, r.h].every(n => Number.isInteger(n) && Math.abs(n) < 1e6) && r.w > 0 && r.h > 0
}

export interface StateStore { get(): AppState; set(patch: Partial<AppState>): void }

export function createState({ file, log }: { file: string; log(e: unknown): void }): StateStore {
  const state: AppState = { full: null, lastRegion: null, trayHint: false, loginPath: null, toldUpdate: null }
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8')) as Partial<AppState>
    if (isRect(raw.full)) state.full = { ...raw.full, maximized: raw.full.maximized === true }
    if (isRect(raw.lastRegion)) state.lastRegion = raw.lastRegion
    state.trayHint = raw.trayHint === true
    if (typeof raw.loginPath === 'string') state.loginPath = raw.loginPath
    if (typeof raw.toldUpdate === 'string') state.toldUpdate = raw.toldUpdate
  } catch (e) {
    // Perder esto no afecta al usuario: se vuelve a aprender solo
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') log(e)
  }
  return {
    get: () => state,
    set(patch) {
      Object.assign(state, patch)
      try { writeFileSync(file, JSON.stringify(state)) } catch (e) { log(e) }
    }
  }
}
