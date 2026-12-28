import type { Doc } from '../../../shared/doc'
import type { Pixels } from '../../../shared/types'

export type SaveState = 'saved' | 'pending' | 'saving' | 'error'
export interface Work { doc: Doc; flat: Pixels | null }

export interface SaverIo {
  /** Hay un gesto, un recorte o un texto a medio hacer: guardar ahora lo cortaría. */
  busy(): boolean
  /** Termina lo que esté a medio hacer. */
  settle(): void
  take(): Work
  send(work: Work): Promise<void>
  onState(state: SaveState, error?: unknown): void
}

/** Guarda la edición sola, un rato después del último cambio, y sin que dos envíos se pisen. */
export class Saver {
  private rev = 0
  private stored = 0
  private timer: ReturnType<typeof setTimeout> | undefined
  private running: Promise<void> | null = null
  private closed = false

  constructor(private readonly io: SaverIo, private readonly delay = 800) {}

  get dirty(): boolean { return this.rev !== this.stored }

  /** El documento cambió. */
  touch(): void {
    this.rev++
    this.io.onState('pending')
    this.schedule()
  }

  /** Terminó lo que impedía guardar. */
  poke(): void { if (this.dirty) this.schedule() }

  private schedule(): void {
    clearTimeout(this.timer)
    if (this.closed) return
    this.timer = setTimeout(() => {
      if (!this.dirty || this.io.busy()) return
      // Un guardado en curso lleva una versión vieja: se espera y se manda la última.
      if (this.running) { this.running.catch(() => {}).finally(() => this.schedule()); return }
      // El error ya se informó por onState y el cambio sigue pendiente.
      this.send().catch(() => {})
    }, this.delay)
  }

  /** Sin `work`, lo que haya en ese momento. */
  private send(rev = this.rev, work?: Work): Promise<void> {
    this.io.onState('saving')
    const job = (async () => {
      try {
        await this.io.send(work ?? this.io.take())
        this.stored = rev
      } catch (e) {
        this.io.onState('error', e)
        throw e
      } finally { this.running = null }
      this.io.onState(this.dirty ? 'pending' : 'saved')
    })()
    this.running = job
    return job
  }

  /** Deja guardado lo que se ve ahora, o falla. Lo que se dibuje mientras tanto queda para el guardado automático. */
  async flush(): Promise<void> {
    this.io.settle()
    clearTimeout(this.timer)
    if (!this.dirty) return
    const rev = this.rev
    let work: Work
    try { work = this.io.take() } catch (e) { this.io.onState('error', e); throw e }
    // Un fallo anterior no importa si el próximo intento sale bien.
    while (this.running) await this.running.catch(() => {})
    if (this.stored < rev) await this.send(rev, work)
    if (this.dirty) this.schedule()
  }

  /** Último recurso al salir de la app: manda lo pendiente sin poder esperar la respuesta. */
  last(): void {
    if (this.closed) return
    this.io.settle()
    clearTimeout(this.timer)
    if (this.dirty) void this.io.send(this.io.take()).catch(() => {})
  }

  close(): void {
    this.closed = true
    clearTimeout(this.timer)
  }
}
