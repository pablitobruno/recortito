import { messageOf } from './errors'

/** Con `done` el aviso sigue abierto y el botón pasa a decir eso cuando salió bien. */
export interface NoticeAction { label: string; run: () => unknown; done?: string }
export interface Notice { kind: 'success' | 'info' | 'warning' | 'error'; text: string; actions?: readonly NoticeAction[]; /** Queda hasta que se cierra. */ keep?: boolean }

/** Aviso breve al pie de la ventana. Hay uno por vez; los errores quedan hasta que se cierran. */
class Notices {
  current = $state.raw<Notice | null>(null)
  private timer = 0

  show(n: Notice): void {
    this.current = n
    this.hold(false)
  }
  close(): void {
    clearTimeout(this.timer)
    this.current = null
  }
  /** Empieza otra cosa: el error de antes ya no dice nada de lo que se ve. */
  settle(): void { if (this.current?.kind === 'error' && !this.current.keep) this.close() }
  /** Con el puntero o el foco encima no se va. */
  hold(on: boolean): void {
    clearTimeout(this.timer)
    const n = this.current
    if (!on && n && n.kind !== 'error' && !n.keep) this.timer = window.setTimeout(() => { if (this.current === n) this.current = null }, n.actions?.length ? 7000 : 4000)
  }
}

export const notices = new Notices()
export const notify = (n: Notice): void => notices.show(n)
export function fail(e: unknown): void {
  console.error(e)
  notify({ kind: 'error', text: messageOf(e) })
}
/** Para manejadores: el error llega al usuario en lugar de perderse. */
export const attempt = async (job: () => unknown): Promise<void> => { try { await job() } catch (e) { fail(e) } }
