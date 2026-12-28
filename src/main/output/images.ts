import type { Worker } from 'node:worker_threads'
import type { Job, JobOut, Reply, Request } from './jobs'
import spawn from './worker?nodeWorker'

type Waiting = { resolve: (v: never) => void; reject: (e: Error) => void }
const IDLE_MS = 60_000

/** Un hilo que nace con el primer pedido. */
class Lane {
  private worker: Worker | null = null
  private waiting = new Map<number, Waiting>()
  private next = 1
  private idle: NodeJS.Timeout | undefined

  constructor(private readonly keep: boolean) {}

  warm(): void { this.worker ??= this.start() }

  run<J extends Job>(job: J): Promise<JobOut<J>> {
    clearTimeout(this.idle)
    const w = this.worker ??= this.start(), id = this.next++
    // Copia propia para poder transferirla: el original sigue en uso
    const own = job.t === 'decode' ? { ...job, png: new Uint8Array(job.png) } : { ...job, px: { ...job.px, data: new Uint8Array(job.px.data) } }
    return new Promise<JobOut<J>>((resolve, reject) => {
      this.waiting.set(id, { resolve, reject })
      const req: Request = { id, job: own }
      w.postMessage(req, [(own.t === 'decode' ? own.png : own.px.data).buffer as ArrayBuffer])
    })
  }

  private start(): Worker {
    const w = spawn({ name: 'imagenes' })
    w.unref()
    w.on('message', (r: Reply) => {
      const wait = this.waiting.get(r.id)
      this.waiting.delete(r.id)
      if (r.ok) wait?.resolve(r.out as never); else wait?.reject(new Error(r.message))
      if (!this.keep && this.waiting.size === 0) this.idle = setTimeout(() => { void this.stop() }, IDLE_MS).unref()
    })
    const lost = (e?: Error): void => {
      if (this.worker !== w) return
      this.worker = null
      this.fail(e?.message ?? 'el proceso se cerró')
    }
    w.on('error', lost)
    w.on('exit', () => lost())
    return w
  }

  private fail(why: string): void {
    const all = [...this.waiting.values()]
    this.waiting.clear()
    for (const x of all) x.reject(new Error(`No se pudo procesar la imagen: ${why}. Probá de nuevo.`))
  }

  async stop(): Promise<void> {
    clearTimeout(this.idle)
    const w = this.worker
    this.worker = null
    this.fail('la app se está cerrando')
    await w?.terminate()
  }
}

// Tres carriles: ni guardar un GIF grande ni escribir el historial demoran un copiar. El rápido queda vivo
// porque arrancarlo suma unos 80 ms a la captura; los otros se apagan tras un minuto sin uso.
const quick = new Lane(true), disk = new Lane(false), slow = new Lane(false)

/** quick: portapapeles, miniaturas y lecturas. disk: lo que se escribe en el historial. slow: archivos que pide el usuario. */
export const images = {
  quick: <J extends Job>(job: J): Promise<JobOut<J>> => quick.run(job),
  disk: <J extends Job>(job: J): Promise<JobOut<J>> => disk.run(job),
  slow: <J extends Job>(job: J): Promise<JobOut<J>> => slow.run(job),
  /** Arranca el carril rápido antes de la primera captura. */
  warm: (): void => quick.warm(),
  stop: async (): Promise<void> => { await Promise.all([quick.stop(), disk.stop(), slow.stop()]) }
}
