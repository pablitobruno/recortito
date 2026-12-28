// Hilo aparte para codificar y leer imágenes: en 4K tarda décimas de segundo y congelaría la app.
import { parentPort } from 'node:worker_threads'
import { runJob, type Reply, type Request } from './jobs'

parentPort?.on('message', ({ id, job }: Request) => {
  let reply: Reply
  try { reply = { id, ok: true, out: runJob(job) } } catch (e) { reply = { id, ok: false, message: e instanceof Error ? e.message : String(e) } }
  const data = !reply.ok ? null : reply.out instanceof Uint8Array ? reply.out : reply.out.data
  // Se transfiere sin copiar, salvo que sea un pedazo de un búfer compartido por Node
  const move = data && data.buffer instanceof ArrayBuffer && data.byteLength === data.buffer.byteLength ? [data.buffer] : []
  parentPort!.postMessage(reply, move)
})
