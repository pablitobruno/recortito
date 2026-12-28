import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'
import type { FullWindow } from '../../src/main/app/full'
import { createHostChoice } from '../../src/main/app/host-choice'
import { createLeave } from '../../src/main/app/leave'
import type { SettingsStore } from '../../src/main/contracts'

function setup(withWindow = true, pending = false) {
  const w = Object.assign(new EventEmitter(), { isDestroyed: () => false }), sent: string[] = [], open = vi.fn()
  const full = { open: () => { open(); withWindow = true }, window: () => withWindow ? w : null, ready: () => Promise.resolve() } as unknown as FullWindow
  return { w, sent, open, leave: createLeave({ full, kit: { send: (_, name) => { sent.push(name) } }, pending: () => pending, ackMs: 60 }) }
}
const wait = (ms: number): Promise<void> => new Promise(r => setTimeout(r, ms))

describe('salir', () => {
  it('sin la ventana de Completa no hay nada que preguntar', async () => { expect(await setup(false).leave.ask()).toBe(true) })
  it('si main sabe de algo que se perdería, abre la ventana para preguntar', async () => {
    const { leave, sent, open } = setup(false, true), answer = leave.ask()
    await wait(5)
    expect([open.mock.calls.length, sent]).toEqual([1, ['full:leave']])
    leave.reply('stay')
    expect(await answer).toBe(false)
  })
  it('cierra si la página dice que sí y se queda si dice que no', async () => {
    const { leave, sent, open, w } = setup()
    for (const ok of [true, false]) {
      const answer = leave.ask()
      leave.reply('checking')
      leave.reply(ok ? 'go' : 'stay')
      expect(await answer).toBe(ok)
    }
    expect(sent).toEqual(['full:leave', 'full:leave'])
    expect(open).not.toHaveBeenCalled()
    expect(w.listenerCount('closed')).toBe(0)
  })
  it('para preguntar muestra la ventana, y pedirlo otra vez la vuelve a mostrar sin otra pregunta', async () => {
    const { leave, sent, open } = setup(), first = leave.ask()
    leave.reply('checking')
    void leave.ask()
    expect(open).not.toHaveBeenCalled()
    leave.reply('asking')
    const second = leave.ask()
    expect(open).toHaveBeenCalledTimes(2)
    await wait(90)
    leave.reply('stay')
    expect(await Promise.all([first, second])).toEqual([false, false])
    expect(sent).toHaveLength(1)
  })
  it('una página colgada o caída no impide cerrar', async () => {
    const hung = setup()
    expect(await hung.leave.ask()).toBe(true)
    const crashed = setup(), answer = crashed.leave.ask()
    crashed.leave.reply('asking')
    crashed.w.emit('closed')
    expect(await answer).toBe(true)
    crashed.leave.reply('stay')
  })
})

describe('elegir servicio', () => {
  it('abre Compartir, junta las que llegan y da permiso recién al aceptar', async () => {
    const told: unknown[] = [], accepted: string[] = [], state = { host: '', problem: 'Falta elegir' as string | null }, open = vi.fn()
    const c = createHostChoice({
      full: { open }, kit: { broadcast: (_, n) => { told.push(n) } }, settings: { get: () => ({ share: { host: state.host } }) } as unknown as SettingsStore,
      uploader: { problem: () => state.problem, accept: id => { accepted.push(id) } }
    })
    expect(c.answer(true, 1)).toBe(0)
    const all = [c.ask(), c.ask()]
    expect([c.waiting(), told, open.mock.calls.length]).toEqual([2, [1, 2], 2])
    expect(() => c.answer(true, 2)).toThrow('Falta elegir')
    expect([c.waiting(), accepted]).toEqual([2, []])
    Object.assign(state, { host: 'uno', problem: null })
    c.answer(true, 2)
    const [one, two] = await Promise.all(all)
    expect([one!.ok, two!.ok, one!.host, one!.together.size, one!.together === two!.together]).toEqual([true, true, 'uno', 2, true])
    expect([accepted, c.waiting(), told.at(-1)]).toEqual([['uno'], 0, 0])
    const other = c.ask()
    c.cancel()
    expect((await other).ok).toBe(false)
    expect(accepted).toEqual(['uno'])
    // La página canceló la que tenía a la vista: la que llegó mientras tanto sigue
    const seen = c.ask(), late = c.ask()
    expect(c.answer(false, 1)).toBe(1)
    expect([(await seen).ok, c.waiting(), told.at(-1)]).toEqual([false, 1, 1])
    c.cancel()
    await late
  })
})
