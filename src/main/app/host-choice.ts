import type { Together } from '../../shared/types'
import type { SettingsStore, Uploader } from '../contracts'
import type { FullWindow } from './full'
import type { WindowKit } from './windows'

export type HostChoice = ReturnType<typeof createHostChoice>
/** `host` es el servicio aceptado. Las que hacen cola van a ese, aunque mientras tanto se elija otro. */
export interface Choice { ok: boolean; host: string; together: Together }

/** Una subida sin un servicio listo para usar espera acá, con Compartir abierto, hasta que se elija uno o se cancele. */
export function createHostChoice({ full, kit, settings, uploader }: {
  full: Pick<FullWindow, 'open'>
  kit: Pick<WindowKit, 'broadcast'>
  settings: Pick<SettingsStore, 'get'>
  uploader: Pick<Uploader, 'problem' | 'accept'>
}) {
  const pending: ((c: Choice) => void)[] = []
  const tell = (): void => kit.broadcast('share:waiting', pending.length, ['full'])
  function finish(ok: boolean, count: number): void {
    const some = pending.splice(0, count), together: Together = { size: some.length, links: [], removals: [], failed: [], refused: [], missed: 0, kept: 0, last: Promise.resolve() }
    const { host } = settings.get().share
    tell()
    for (const done of some) done({ ok, host, together })
  }
  return {
    waiting: () => pending.length,
    ask: () => new Promise<Choice>(done => {
      pending.push(done)
      full.open()
      tell()
    }),
    /**
     * Al aceptar, la página ya mostró quién recibe la imagen: eso vale como permiso.
     * `count` son las que la página tenía a la vista: una que llegó mientras tanto sigue esperando. Devuelve cuántas quedan.
     */
    answer(ok: boolean, count: number): number {
      if (!pending.length || !count) return pending.length
      if (ok) {
        const { host } = settings.get().share, problem = uploader.problem(host)
        if (problem) throw new Error(problem)
        uploader.accept(host)
      }
      finish(ok, count)
      return pending.length
    },
    cancel: () => { if (pending.length) finish(false, pending.length) }
  }
}
