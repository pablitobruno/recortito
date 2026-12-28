import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import koffi from 'koffi'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type * as Windows from '../../src/main/platform/win32/windows'

// Ventanas propias, de otro proceso y muy lejos de cualquier monitor: no se ven ni toman el foco.
const hung = `
const koffi = require('koffi')
const make = koffi.load('user32.dll').func('void *CreateWindowExW(uint32 ex, str16 c, str16 t, uint32 s, int x, int y, int w, int h, void *p, void *m, void *i, void *l)')
process.stdout.write('<' + koffi.address(make(0x08000080, 'Static', 'colgada', 0x90000000, -20000, -20000, 300, 200, null, null, null, null)) + '>')
setTimeout(() => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0), 50)`

describe.skipIf(process.platform !== 'win32')('ventanas de Windows', () => {
  let w: typeof Windows, open: ChildProcess[] = [], dir = ''
  beforeAll(async () => {
    // Como Electron: sin esto Windows le miente a este proceso sobre las medidas
    koffi.load('user32.dll').func('int SetProcessDpiAwarenessContext(intptr c)')(-4)
    w = await import('../../src/main/platform/win32/windows')
  })
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'recortito-ventana-')) })
  afterEach(async () => {
    // Con la máquina ocupada, Windows tarda en terminar un proceso y en soltar su carpeta: eso no puede hacer fallar la prueba
    await Promise.all(open.map(p => new Promise(ok => {
      if (p.exitCode !== null || p.signalCode !== null) { ok(0); return }
      p.once('exit', ok)
      setTimeout(ok, 10_000)
      // Con sus procesos hijos: si quedan vivos, siguen usando la carpeta y no se puede borrar
      if (p.pid) spawnSync('taskkill', ['/pid', String(p.pid), '/t', '/f'], { stdio: 'ignore' })
      p.kill()
    })))
    open = []
    await rm(dir, { recursive: true, force: true, maxRetries: 6, retryDelay: 200 }).catch(e => console.warn('Quedó una carpeta temporal.', e))
  })
  const start = async (exe: string, args: string[], env: Record<string, string> = {}): Promise<string> => {
    const p = spawn(exe, args, { stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, ...env } })
    open.push(p)
    let said = ''
    const id = await new Promise<string>((ok, no) => {
      p.stdout.on('data', (d: Buffer) => { said += String(d); const m = /<(\d+)>/.exec(said); if (m) ok(m[1]!) })
      p.once('exit', code => no(new Error(`La ventana de prueba se cerró (${code})`)))
    })
    await new Promise(r => setTimeout(r, 200))
    return id
  }

  it('un programa que no responde da null enseguida y no congela la app', async () => {
    const id = await start(process.execPath, ['-e', hung])
    let ticks = 0
    const beat = setInterval(() => { ticks++ }, 10), t = performance.now(), px = await w.grabWindow(id, 0)
    clearInterval(beat)
    expect(px).toBeNull()
    expect(performance.now() - t).toBeLessThan(2000)
    expect(ticks).toBeGreaterThan(5)
  }, 15_000)
  it.each([['adaptado a la escala', {}], ['que Windows estira', { __COMPAT_LAYER: 'DPIUNAWARE' }]])('un programa %s sale entero y a la medida en que se ve', async (_, env) => {
    const id = await start(resolve('node_modules/electron/dist/electron.exe'), [join(import.meta.dirname, 'harness/ajena.cjs'), dir], env as Record<string, string>)
    const seen = w.listWindows(0).find(x => x.id === id)!, px = (await w.grabWindow(id, 0))!
    expect(seen).toMatchObject({ title: 'prueba', root: id })
    expect([px.width, px.height]).toEqual([seen.bounds.w, seen.bounds.h])
    const at = (x: number, y: number): number[] => [...px.data.subarray((y * px.width + x) * 4, (y * px.width + x) * 4 + 3)]
    expect([at(5, 5), at(px.width - 5, px.height >> 1), at(px.width - 5, px.height - 5)]).toEqual([[255, 255, 255], [255, 255, 255], [255, 0, 0]])
  }, 30_000)
})
