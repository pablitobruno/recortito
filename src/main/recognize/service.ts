// Lado de main del utilityProcess: arranque tardío, un pedido de cada tipo por vez, tiempos límite y cierre por inactividad.
import type { Pixels } from '../../shared/types'
import { codesTimeout, textTimeout, type FromWorker, type Job, type Results, type ToWorker } from './protocol'

/** Lo que se usa de Electron.UtilityProcess. */
export interface ServiceProcess {
  postMessage(message: ToWorker): void
  on(event: 'message', fn: (message: FromWorker) => void): unknown
  on(event: 'exit', fn: (code: number) => void): unknown
  kill(): boolean
}

export interface Service {
  ask<K extends Job>(kind: K, px: Pixels): Promise<Results[K]>
  stop(): void
}

interface Options {
  fork: () => ServiceProcess
  tessdata: string[]
  wasm: string
  idleMs?: number
  /** Margen sobre el límite que ya aplica el propio proceso. */
  graceMs?: number
}

/** El proceso cayó por algo ajeno a este pedido: vale la pena repetirlo una vez. */
class Collateral extends Error {}

interface Waiting { resolve: (v: never) => void; reject: (e: Error) => void; timer: NodeJS.Timeout }

export function createService(o: Options): Service {
  const idleMs = o.idleMs ?? 5 * 60_000
  const graceMs = o.graceMs ?? 5_000
  const waiting = new Map<number, Waiting>()
  const tails: Record<Job, Promise<unknown>> = { text: Promise.resolve(), codes: Promise.resolve() }
  let proc: ServiceProcess | null = null
  let nextId = 1
  let queued = 0
  let generation = 0
  let idle: NodeJS.Timeout | undefined

  function drop(error: Error): void {
    const p = proc
    proc = null
    p?.kill()
    for (const w of waiting.values()) { clearTimeout(w.timer); w.reject(error) }
    waiting.clear()
  }

  function start(): ServiceProcess {
    if (proc) return proc
    const p = o.fork()
    proc = p
    p.on('message', m => {
      const w = waiting.get(m.id)
      if (!w || p !== proc) return
      waiting.delete(m.id)
      clearTimeout(w.timer)
      if (m.ok) w.resolve(m.value as never)
      else w.reject(new Error(m.error))
    })
    p.on('exit', code => { if (p === proc) drop(new Collateral(`El proceso de lectura se cerró (código ${code})`)) })
    p.postMessage({ kind: 'init', tessdata: o.tessdata, wasm: o.wasm })
    return p
  }

  const send = <K extends Job>(kind: K, px: Pixels): Promise<Results[K]> => new Promise((resolve, reject) => {
    const p = start()
    const id = nextId++
    const timer = setTimeout(() => {
      waiting.delete(id)
      reject(new Error('La lectura no terminó a tiempo'))
      drop(new Collateral('Se reinició el proceso de lectura'))
    }, (kind === 'text' ? textTimeout : codesTimeout)(px) + graceMs)
    waiting.set(id, { resolve: resolve as (v: never) => void, reject, timer })
    p.postMessage({ kind, id, pixels: px })
  })

  return {
    ask(kind, px) {
      const mine = generation
      queued++
      clearTimeout(idle)
      const live = (): void => { if (mine !== generation) throw new Error('La lectura se detuvo') }
      const result = tails[kind].then(async () => {
        live()
        try { return await send(kind, px) } catch (e) {
          live()
          if (!(e instanceof Collateral)) throw e
          return await send(kind, px)
        }
      }).finally(() => {
        if (--queued || !proc) return
        idle = setTimeout(() => drop(new Error('cierre por inactividad')), idleMs)
        idle.unref()
      })
      tails[kind] = result.catch(() => {})
      return result
    },
    stop() {
      generation++
      clearTimeout(idle)
      drop(new Error('La lectura se detuvo'))
    }
  }
}
