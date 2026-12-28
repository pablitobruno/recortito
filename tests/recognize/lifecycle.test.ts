import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import type { ChildProcessWithoutNullStreams } from 'node:child_process'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createHelper, pickLanguage, type OcrHelper } from '../../src/main/recognize/helper'
import type { FromWorker, ToWorker } from '../../src/main/recognize/protocol'
import { createService, type Service, type ServiceProcess } from '../../src/main/recognize/service'
import type { Pixels } from '../../src/shared/types'

vi.mock('electron', () => ({ utilityProcess: { fork: () => { throw new Error('no se usa en estas pruebas') } } }))
const { createRecognizer } = await import('../../src/main/recognize/recognizer')

const px: Pixels = { width: 60, height: 60, data: new Uint8Array(60 * 60 * 4).fill(255) }
const word = { t: 'hola', x: 0, y: 0, w: 40, h: 20 }
type Ask = { id: number; path: string }

/** PowerShell de mentira: `answer` decide qué hacer con cada pedido. */
function fakeShell(answer: (q: Ask, say: (o: unknown) => void, child: EventEmitter) => void, hello: unknown = { ready: true, langs: ['es-MX'] }) {
  const born: { kill: ReturnType<typeof vi.fn> }[] = []
  const spawn = (): ChildProcessWithoutNullStreams => {
    const child = Object.assign(new EventEmitter(), {
      stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), kill: vi.fn(() => true)
    })
    const say = (o: unknown): void => { child.stdout.write((typeof o === 'string' ? o : JSON.stringify(o)) + '\n') }
    child.stdin.on('data', d => { for (const l of String(d).trim().split('\n')) answer(JSON.parse(l) as Ask, say, child) })
    if (hello) say(hello)
    born.push(child)
    return child as unknown as ChildProcessWithoutNullStreams
  }
  return { spawn, born }
}
const ok = (q: Ask, say: (o: unknown) => void): void => say({ id: q.id, lines: [[word]] })
const sleep = (ms: number): Promise<void> => new Promise(r => setTimeout(r, ms))

describe('lector de Windows', () => {
  const log = vi.fn()
  beforeEach(() => log.mockClear())
  const helper = (f: ReturnType<typeof fakeShell>, more: object = {}): OcrHelper => createHelper({ script: '', log, spawn: f.spawn, ...more })

  it('arranca recién con el primer pedido y reutiliza el proceso', async () => {
    const f = fakeShell(ok)
    const h = helper(f)
    expect(f.born).toHaveLength(0)
    expect(await h.languages()).toEqual(['es-MX'])
    const [a] = await Promise.all([h.read('a', 'es-MX', 1, 1), h.read('b', 'es-MX', 1, 1)])
    expect(a).toEqual([[{ text: 'hola', box: { x: 0, y: 0, w: 40, h: 20 } }]])
    expect(f.born).toHaveLength(1)
  })

  it('manda un pedido por vez e ignora líneas ajenas al protocolo', async () => {
    let open = 0
    const f = fakeShell((q, say) => { expect(++open).toBe(1); say('ruido'); say({ id: 999, lines: [] }); setTimeout(() => { open--; ok(q, say) }, 5) })
    const h = helper(f)
    expect(await Promise.all([1, 2, 3].map(() => h.read('x', 'es', 1, 1)))).toHaveLength(3)
  })

  it('un error de un pedido no reinicia el proceso', async () => {
    const f = fakeShell((q, say) => q.path === 'mal' ? say({ id: q.id, error: 'no-ocr-language' }) : ok(q, say))
    const h = helper(f)
    await expect(h.read('mal', 'es', 1, 1)).rejects.toThrow('no-ocr-language')
    await h.read('bien', 'es', 1, 1)
    expect(f.born).toHaveLength(1)
  })

  it('si no responde lo mata, espera antes de reintentar y después vuelve', async () => {
    let dead = true
    const f = fakeShell((q, say) => { if (!dead) ok(q, say) })
    const h = helper(f, { requestMs: () => 20, backoffMs: () => 60 })
    await expect(h.read('x', 'es', 1, 1)).rejects.toThrow('no respondió')
    expect(f.born[0].kill).toHaveBeenCalled()
    await expect(h.languages()).rejects.toThrow('hace poco')
    expect(f.born).toHaveLength(1)
    dead = false
    await sleep(70)
    await h.read('x', 'es', 1, 1)
    expect(f.born).toHaveLength(2)
  })

  it('avisa si no arranca o si se cae en medio de un pedido', async () => {
    await expect(helper(fakeShell(ok, null), { startMs: 15 }).languages()).rejects.toThrow('no arrancó')
    await expect(helper(fakeShell((_, __, c) => { c.emit('exit', 5) })).read('x', 'es', 1, 1)).rejects.toThrow('código 5')
    expect(log).toHaveBeenCalledTimes(2)
  })

  it('se cierra por inactividad sin contarlo como falla', async () => {
    const f = fakeShell(ok)
    const h = helper(f, { idleMs: 15 })
    await h.read('x', 'es', 1, 1)
    await sleep(40)
    expect(f.born[0].kill).toHaveBeenCalled()
    await h.read('x', 'es', 1, 1)
    expect(f.born).toHaveLength(2)
    expect(log).not.toHaveBeenCalled()
  })

  it('stop corta lo que está en curso y lo que espera, sin volver a arrancar', async () => {
    const f = fakeShell(() => {})
    const h = helper(f)
    const all = Promise.allSettled([h.read('a', 'es', 1, 1), h.read('b', 'es', 1, 1)])
    await sleep(10)
    h.stop()
    expect((await all).map(r => r.status)).toEqual(['rejected', 'rejected'])
    expect(f.born).toHaveLength(1)
  })

  it('elige el idioma entre los instalados', () => {
    expect(pickLanguage('es', ['en-US', 'es-MX'])).toBe('es-MX')
    expect(pickLanguage('es-AR', ['es-ES', 'es-AR'])).toBe('es-AR')
    expect(pickLanguage('es', ['en-US', 'est-EE'])).toBeNull()
  })
})

describe('proceso de lectura', () => {
  class Fake extends EventEmitter implements ServiceProcess {
    kill = vi.fn(() => true)
    constructor(private answer: (m: Extract<ToWorker, { id: number }>, p: Fake) => void) { super() }
    postMessage(m: ToWorker): void { if (m.kind !== 'init') this.answer(m, this) }
    reply(m: FromWorker): void { setImmediate(() => this.emit('message', m)) }
  }
  const service = (answers: ((m: Extract<ToWorker, { id: number }>, p: Fake) => void)[], more: object = {}): { s: Service; born: Fake[] } => {
    const born: Fake[] = []
    const fork = (): Fake => { const p = new Fake(answers[Math.min(born.length, answers.length - 1)]); born.push(p); return p }
    return { born, s: createService({ fork, tessdata: [], wasm: '', ...more }) }
  }

  it('texto y códigos van a la vez y cada respuesta llega a su pedido', async () => {
    const seen: string[] = []
    const { s, born } = service([(m, p) => { seen.push(m.kind); if (seen.length === 2) { p.reply({ id: 2, ok: true, value: [] }); p.reply({ id: 1, ok: true, value: [[{ text: 'a', box: { x: 0, y: 0, w: 1, h: 1 } }]] }) } }])
    const [text, codes] = await Promise.all([s.ask('text', px), s.ask('codes', px)])
    expect([text.length, codes.length, born.length]).toEqual([1, 0, 1])
    s.stop()
  })

  it('si el proceso se cae, repite una sola vez en uno nuevo', async () => {
    const die = (_: unknown, p: Fake): void => { setImmediate(() => p.emit('exit', 9)) }
    const once = service([die, (m, p) => p.reply({ id: m.id, ok: true, value: [] })])
    expect(await once.s.ask('codes', px)).toEqual([])
    expect(once.born).toHaveLength(2)
    once.s.stop()
    const always = service([die])
    await expect(always.s.ask('codes', px)).rejects.toThrow('código 9')
    expect(always.born).toHaveLength(2)
  })

  it('se cierra por inactividad y con stop', async () => {
    const { s, born } = service([(m, p) => p.reply({ id: m.id, ok: true, value: [] })], { idleMs: 15 })
    await s.ask('codes', px)
    await sleep(40)
    expect(born[0].kill).toHaveBeenCalled()
    const hung = service([() => {}])
    const p = hung.s.ask('text', px)
    await sleep(5)
    hung.s.stop()
    await expect(p).rejects.toThrow('se detuvo')
  })
})

describe('lector completo', () => {
  const paths = { ocrScript: '', tessdata: [], wasm: '', worker: '' }
  const line = [{ text: 'hola', box: { x: 0, y: 0, w: 40, h: 20 } }]
  const code = { format: 'QRCode', text: 'x', points: [] }
  const helper = (o: Partial<OcrHelper> = {}): OcrHelper => ({ languages: async () => ['es-MX'], read: async () => [line], stop: vi.fn(), ...o })
  const service = (text: () => Promise<unknown>, codes: () => Promise<unknown>): Service & { asked: string[] } => {
    const asked: string[] = []
    return { asked, stop: vi.fn(), ask: ((k: string) => { asked.push(k); return k === 'text' ? text() : codes() }) as Service['ask'] }
  }
  const fail = (m: string) => async (): Promise<never> => { throw new Error(m) }
  const log = vi.fn()
  let r: ReturnType<typeof createRecognizer>
  afterEach(() => r.stop())

  it('usa Windows y no molesta a Tesseract', async () => {
    const s = service(async () => [], async () => [code])
    r = createRecognizer(paths, { platform: 'win32', helper: helper(), service: s, log })
    expect(await r.recognize(px, 'es')).toEqual({ text: 'hola', lines: [{ text: 'hola', box: line[0].box }], codes: [code], engine: 'windows' })
    expect(s.asked).toEqual(['codes'])
  })

  it.each([
    ['falta el idioma', helper({ languages: async () => ['en-US'] })],
    ['no arranca', helper({ languages: fail('bloqueado') })],
    ['falla al leer', helper({ read: fail('roto') })]
  ])('pasa a Tesseract si %s', async (_, h) => {
    r = createRecognizer(paths, { platform: 'win32', helper: h, service: service(async () => [line], async () => []), log })
    expect(await r.recognize(px, 'es')).toMatchObject({ text: 'hola', engine: 'tesseract' })
  })

  it('una falla de un lado no pierde el otro', async () => {
    r = createRecognizer(paths, { platform: 'darwin', service: service(async () => [line], fail('zxing')), log })
    expect(await r.recognize(px, 'es')).toMatchObject({ text: 'hola', codes: [] })
    r = createRecognizer(paths, { platform: 'darwin', service: service(fail('tess'), async () => [code]), log })
    expect(await r.recognize(px, 'es')).toMatchObject({ text: '', codes: [code], engine: 'none' })
    r = createRecognizer(paths, { platform: 'darwin', service: service(fail('tess'), async () => []), log })
    await expect(r.recognize(px, 'es')).rejects.toThrow('Probá de nuevo')
  })

  it('descarta las letras que el lector inventa dentro de un código', async () => {
    const qr = { ...code, points: [{ x: 100, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 100 }, { x: 100, y: 100 }] }
    const noise = [{ text: 'a', box: { x: 140, y: 40, w: 10, h: 10 } }]
    r = createRecognizer(paths, { platform: 'darwin', service: service(async () => [line, noise], async () => [qr]), log })
    expect((await r.recognize(px, 'es')).text).toBe('hola')
  })

  it('rechaza una imagen incompleta', async () => {
    r = createRecognizer(paths, { platform: 'darwin', service: service(async () => [], async () => []), log })
    await expect(r.recognize({ width: 10, height: 10, data: new Uint8Array(4) }, 'es')).rejects.toThrow('incompleta')
  })
})
