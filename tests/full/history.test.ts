import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { HistoryItem, HistoryQuery } from '../../src/shared/types'

// Sin compilar Svelte: acá solo importa la lógica, no que la pantalla se entere
vi.hoisted(() => { Object.assign(globalThis, { $state: Object.assign((v: unknown) => v, { raw: (v: unknown) => v }), window: globalThis }) })
const bridge = vi.hoisted(() => ({ call: vi.fn() }))
vi.mock('../../src/renderer/common', () => bridge)
const { history } = await import('../../src/renderer/full/lib/history.svelte')

const all = Array.from({ length: 1300 }, (_, i) => ({ id: `c${i}`, createdAt: 5000 - i, tags: i % 2 ? ['cliente'] : [] }) as unknown as HistoryItem)
let asked: HistoryQuery[] = []
beforeEach(() => {
  asked = []
  bridge.call.mockImplementation(async (name: string, q: HistoryQuery) => {
    if (name === 'history:tags') return ['cliente']
    asked.push(q)
    // Main no entrega más de 500 por pedido
    return all.filter(i => (q.before === undefined || i.createdAt < q.before) && (!q.tag || i.tags.includes(q.tag)) && !q.text).slice(0, Math.min(q.limit ?? 500, 500))
  })
})
const settle = (): Promise<void> => new Promise(r => setTimeout(r, 180))

describe('historial', () => {
  it('selecciona todas, y al actualizarse no pierde las que pasan de una página', async () => {
    const off = history.watch('list')
    await settle()
    expect([history.items.length, history.done]).toEqual([60, false])
    await history.selectAll()
    expect([history.items.length, history.selected.size]).toEqual([1300, 1300])
    history.invalidate()
    await settle()
    expect([history.items.length, history.selected.size, history.done]).toEqual([1300, 1300, true])
    expect(new Set(history.items.map(i => i.id)).size).toBe(1300)
    expect(asked.every(q => (q.limit ?? 0) <= 500)).toBe(true)
    off()
  })
  it('seleccionar todo mientras la lista se actualiza espera y las toma todas', async () => {
    const off = history.watch('list')
    history.filter('')
    await settle()
    const fast = bridge.call.getMockImplementation()!
    bridge.call.mockImplementation(async (...a: unknown[]) => { await new Promise(r => setTimeout(r, 30)); return fast(...a) as unknown })
    history.retry()
    await history.selectAll()
    await settle()
    expect([history.items.length, history.selected.size, history.done]).toEqual([1300, 1300, true])
    off()
  })
  it('seleccionar todo sin resultados termina', async () => {
    const off = history.watch('list')
    history.search('nada')
    await settle()
    expect(history.items).toHaveLength(0)
    // Como queda si otra lista más larga dejó páginas pendientes
    history.done = false
    await history.selectAll()
    expect(history.selected.size).toBe(0)
    off()
  })
  it('quitar los filtros saca la etiqueta y la búsqueda', async () => {
    const off = history.watch('list')
    history.filter('cliente')
    history.search('algo')
    await settle()
    history.clearFilters()
    await settle()
    expect([history.tag, history.text, asked.at(-1)!.tag, asked.at(-1)!.text]).toEqual(['', '', undefined, undefined])
    off()
  })
})
