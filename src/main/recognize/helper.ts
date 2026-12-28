// Lector de texto de Windows: un proceso de PowerShell que queda abierto entre pedidos.
import { spawn as nodeSpawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import type { RawLine } from './layout'

export interface OcrHelper {
  /** Idiomas instalados en Windows. Arranca el proceso si hace falta. */
  languages(): Promise<string[]>
  read(png: string, language: string, scale: number, megapixels: number): Promise<RawLine[]>
  stop(): void
}

interface Options {
  script: string
  log: (message: string) => void
  spawn?: () => ChildProcessWithoutNullStreams
  startMs?: number
  requestMs?: (megapixels: number) => number
  idleMs?: number
  backoffMs?: (failures: number) => number
}

interface Reply { id?: number; ready?: boolean; langs?: string[]; error?: string; lines?: { t: string; x: number; y: number; w: number; h: number }[][] }
interface Waiting { id: number; resolve: (r: Reply) => void; reject: (e: Error) => void; timer: NodeJS.Timeout }
interface Running { child: ChildProcessWithoutNullStreams; waiting: Waiting | null; stderr: string; dead: boolean }

const powershell = (script: string): ChildProcessWithoutNullStreams => {
  // Heredar el PSModulePath de PowerShell 7 rompe los módulos básicos de la 5.1.
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => k.toLowerCase() !== 'psmodulepath'))
  return nodeSpawn(
    join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script],
    { windowsHide: true, stdio: 'pipe', env }
  )
}

export function createHelper(o: Options): OcrHelper {
  const spawn = o.spawn ?? (() => powershell(o.script))
  const startMs = o.startMs ?? 15_000
  const requestMs = o.requestMs ?? (mp => 10_000 + mp * 1_000)
  const idleMs = o.idleMs ?? 5 * 60_000
  const backoffMs = o.backoffMs ?? (n => Math.min(10 * 60_000, 5_000 * 4 ** (n - 1)))

  let running: Running | null = null
  let hello: Promise<string[]> | null = null
  let failures = 0
  let retryAt = 0
  let generation = 0
  let nextId = 1
  let queued = 0
  let tail: Promise<unknown> = Promise.resolve()
  let idle: NodeJS.Timeout | undefined

  /** Da por perdido el proceso. Sin `failed`, es un cierre normal. */
  function drop(run: Running, error: Error, failed: boolean): void {
    if (run.dead) return
    run.dead = true
    if (run === running) { running = null; hello = null }
    if (failed) {
      failures++
      retryAt = Date.now() + backoffMs(failures)
      o.log(`Lector de texto de Windows: ${error.message}${run.stderr ? `\n${run.stderr.trim()}` : ''}`)
    }
    run.child.kill()
    const w = run.waiting
    run.waiting = null
    if (w) { clearTimeout(w.timer); w.reject(error) }
  }

  const wait = (run: Running, id: number, ms: number, late: string): Promise<Reply> => new Promise((resolve, reject) => {
    const timer = setTimeout(() => drop(run, new Error(late), true), ms)
    run.waiting = { id, resolve, reject, timer }
  })

  function receive(run: Running, line: string): void {
    let reply: Reply
    try { reply = JSON.parse(line) as Reply } catch { return void (run.stderr = (run.stderr + line + '\n').slice(-2000)) }
    const w = run.waiting
    if (!w || (reply.ready ? 0 : reply.id) !== w.id) return
    run.waiting = null
    clearTimeout(w.timer)
    w.resolve(reply)
  }

  function start(): Promise<string[]> {
    if (hello) return hello
    if (Date.now() < retryAt) return Promise.reject(new Error('El lector de texto de Windows falló hace poco'))
    const child = spawn()
    const run: Running = { child, waiting: null, stderr: '', dead: false }
    running = run
    child.on('error', e => drop(run, e, true))
    child.on('exit', code => drop(run, new Error(`el proceso terminó (código ${code})`), true))
    // Sin este oyente, escribir en un proceso que acaba de morir tira abajo la app.
    child.stdin.on('error', e => drop(run, e, true))
    child.stderr.on('data', d => { run.stderr = (run.stderr + String(d)).slice(-2000) })
    createInterface({ input: child.stdout }).on('line', l => receive(run, l))
    hello = wait(run, 0, startMs, 'no arrancó a tiempo').then(r => r.langs ?? [])
    return hello
  }

  function rest(): void {
    clearTimeout(idle)
    if (queued || !running) return
    idle = setTimeout(() => { if (running && !queued) drop(running, new Error('cierre por inactividad'), false) }, idleMs)
    idle.unref()
  }

  function enqueue<T>(job: () => Promise<T>): Promise<T> {
    const mine = generation
    queued++
    clearTimeout(idle)
    const result = tail.then(() => {
      if (mine !== generation) throw new Error('El lector de texto se detuvo')
      return job()
    }).finally(() => { queued--; rest() })
    tail = result.catch(() => {})
    return result
  }

  return {
    languages: () => enqueue(start),
    read: (path, lang, scale, megapixels) => enqueue(async () => {
      await start()
      const run = running
      if (!run) throw new Error('El lector de texto se detuvo')
      const id = nextId++
      const answer = wait(run, id, requestMs(megapixels), 'no respondió a tiempo')
      run.child.stdin.write(JSON.stringify({ id, path, lang, scale }) + '\n')
      const r = await answer
      if (r.error) throw new Error(r.error)
      failures = 0
      return (r.lines ?? []).map(l => l.map(({ t, x, y, w, h }) => ({ text: t, box: { x, y, w, h } })))
    }),
    stop() {
      generation++
      clearTimeout(idle)
      if (running) drop(running, new Error('El lector de texto se detuvo'), false)
    }
  }
}

/** Coincidencia exacta o, si no, cualquier variante del mismo idioma: "es" sirve con "es-MX" instalado. */
export function pickLanguage(wanted: string, installed: string[]): string | null {
  const low = wanted.toLowerCase()
  const base = low.split('-')[0]
  return installed.find(l => l.toLowerCase() === low) ?? installed.find(l => l.toLowerCase().split('-')[0] === base) ?? null
}
