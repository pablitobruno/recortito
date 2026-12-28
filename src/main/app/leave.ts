import type { Leaving } from '../../shared/types'
import type { FullWindow } from './full'
import type { WindowKit } from './windows'

export type Leave = ReturnType<typeof createLeave>

/** La página contesta enseguida que recibió la pregunta. Si no lo hace está colgada, y una app colgada se tiene que poder cerrar. */
const ACK_MS = 5000

/** Antes de cerrar la app le pregunta a Completa si se perdería algo. */
export function createLeave({ full, kit, pending, ackMs = ACK_MS }: {
  full: Pick<FullWindow, 'window' | 'open' | 'ready'>
  kit: Pick<WindowKit, 'send'>
  /** Main sabe de algo que se perdería: vale la pena abrir Completa para preguntar aunque su ventana se haya caído. */
  pending(): boolean
  ackMs?: number
}) {
  let running: { answer: Promise<boolean>; reply(what: Leaving): void; asking: boolean } | null = null
  return {
    /** true = se puede cerrar. Pedirlo dos veces no pregunta dos veces. */
    ask(): Promise<boolean> {
      if (running) {
        if (running.asking) full.open()
        return running.answer
      }
      const alive = full.window()
      if (!alive && !pending()) return Promise.resolve(true)
      if (!alive) full.open()
      const w = full.window()
      if (!w || w.isDestroyed()) return Promise.resolve(true)
      const { promise, resolve } = Promise.withResolvers<boolean>()
      const done = (ok: boolean): void => {
        clearTimeout(timer)
        w.off('closed', gone)
        running = null
        resolve(ok)
      }
      const gone = (): void => done(true)
      let timer: NodeJS.Timeout | undefined
      w.once('closed', gone)
      running = {
        answer: promise, asking: false,
        reply(what) {
          clearTimeout(timer)
          if (what === 'go' || what === 'stay') done(what === 'go')
          else if (what === 'asking') { this.asking = true; full.open() }
        }
      }
      const send = (): void => {
        timer = setTimeout(gone, ackMs)
        kit.send(w, 'full:leave', null)
      }
      if (alive) send()
      else full.ready().then(send, gone)
      return promise
    },
    reply(what: Leaving): void { running?.reply(what) }
  }
}
