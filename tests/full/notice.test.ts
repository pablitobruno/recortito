import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Sin compilar Svelte: acá solo importa la lógica, no que la pantalla se entere
const page = vi.hoisted(() => {
  const document = Object.assign(new EventTarget(), { hidden: false })
  Object.assign(globalThis, { $state: Object.assign((v: unknown) => v, { raw: (v: unknown) => v }), window: globalThis, document })
  return document
})
beforeEach(() => { vi.useFakeTimers({ now: 1000 }) })
afterEach(() => { vi.useRealTimers() })
const { notices, notify } = await import('../../src/renderer/full/lib/notice.svelte')

describe('avisos de Completa', () => {
  it('empezar otra cosa cierra solo un error viejo', () => {
    notify({ kind: 'error', text: 'no se pudo' })
    vi.advanceTimersByTime(60_000)
    expect(notices.current?.text).toBe('no se pudo')
    notices.settle()
    expect(notices.current).toBeNull()
    for (const n of [{ kind: 'success', text: 'listo' }, { kind: 'warning', text: 'enlaces', keep: true }, { kind: 'error', text: 'enlaces que no se copiaron', keep: true }] as const) {
      notify(n)
      notices.settle()
      expect(notices.current).toBe(n)
    }
  })
})

describe('reloj', () => {
  it('avanza cada minuto a la vista, y se pone al día al volver', async () => {
    const { clock } = await import('../../src/renderer/full/lib/clock.svelte')
    vi.advanceTimersByTime(60_000)
    expect(clock.now).toBe(61_000)
    page.hidden = true
    vi.advanceTimersByTime(150_000)
    expect(clock.now).toBe(61_000)
    page.hidden = false
    page.dispatchEvent(new Event('visibilitychange'))
    expect(clock.now).toBe(211_000)
  })
})
