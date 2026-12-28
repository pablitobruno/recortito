// Mismo trabajo que el hilo real, pero en este. El hilo de verdad se prueba en Electron.
import { EventEmitter } from 'node:events'
import { runJob, type Reply, type Request } from '../../src/main/output/jobs'

export const control = { hold: null as Promise<void> | null, jobs: 0 }
export default function spawn() {
  const w = new EventEmitter()
  return Object.assign(w, {
    unref() {},
    terminate: async () => { w.emit('exit', 0) },
    postMessage({ id, job }: Request) {
      control.jobs++
      void (async () => {
        await control.hold
        let r: Reply
        try { r = { id, ok: true, out: runJob(job) } } catch (e) { r = { id, ok: false, message: (e as Error).message } }
        w.emit('message', r)
      })()
    }
  })
}
