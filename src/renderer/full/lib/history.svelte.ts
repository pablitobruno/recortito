import { call } from '../../common'
import type { HistoryItem, HistoryQuery } from '../../../shared/types'
import { messageOf } from './errors'

const PAGE = 60, MAX = 500, SETTLE = 120

/** Lista del historial con búsqueda y páginas, más las últimas para la pantalla de captura. Solo consulta lo que se está mirando. */
class History {
  items = $state.raw<readonly HistoryItem[]>([])
  recent = $state.raw<readonly HistoryItem[]>([])
  tags = $state.raw<readonly string[]>([])
  text = $state('')
  tag = $state('')
  /** Ya se pidió al menos una vez. */
  ready = $state(false)
  recentReady = $state(false)
  done = $state(false)
  error = $state('')
  selected = $state.raw<ReadonlySet<string>>(new Set())

  private watching = { list: 0, recent: 0 }
  private stale = { list: true, recent: true }
  private timer = 0
  private turn = 0
  private more: Promise<void> | null = null
  /** Actualización en curso: reemplaza la lista entera, así que nadie agrega páginas hasta que termine. */
  private fresh: Promise<void> | null = null

  /** Quien muestra una de las dos listas la mantiene al día mientras está a la vista. */
  watch(what: 'list' | 'recent'): () => void {
    this.watching[what]++
    if (this.stale[what]) this.soon(0)
    return () => { this.watching[what]-- }
  }

  invalidate(): void {
    this.stale.list = this.stale.recent = true
    this.soon(SETTLE)
  }
  private soon(ms: number): void {
    clearTimeout(this.timer)
    this.timer = window.setTimeout(() => {
      if (this.watching.list && this.stale.list) void this.refresh()
      if (this.watching.recent && this.stale.recent) void this.refreshRecent()
    }, ms)
  }

  search(text: string): void {
    this.text = text
    this.selected = new Set()
    this.stale.list = true
    this.soon(SETTLE)
  }
  filter(tag: string): void {
    this.tag = tag
    this.selected = new Set()
    void this.refresh()
  }

  clearFilters(): void { this.tag = ''; this.search('') }

  private query(limit: number, before?: number): HistoryQuery {
    return { limit, ...(this.text.trim() ? { text: this.text.trim() } : {}), ...(this.tag ? { tag: this.tag } : {}), ...(before === undefined ? {} : { before }) }
  }

  private refresh(): Promise<void> {
    const job = this.reload().finally(() => { if (this.fresh === job) this.fresh = null })
    return this.fresh = job
  }
  private async reload(): Promise<void> {
    const mine = ++this.turn
    this.stale.list = false
    this.more = null
    try {
      const tags = await call('history:tags')
      if (mine !== this.turn) return
      this.tags = tags
      // Se borró la última captura con esa etiqueta
      if (this.tag && !tags.some(t => t.toLowerCase() === this.tag.toLowerCase())) this.tag = ''
      // Se vuelve a pedir lo que ya estaba cargado, para no perder el lugar en la lista
      const want = Math.max(PAGE, this.items.length + 1)
      let items: readonly HistoryItem[] = [], page: HistoryItem[], limit: number
      do {
        limit = Math.min(MAX, want - items.length)
        page = await call('history:list', this.query(limit, items.at(-1)?.createdAt))
        if (mine !== this.turn) return
        items = [...items, ...page]
      } while (page.length === limit && items.length < want)
      this.items = items
      this.done = page.length < limit
      this.error = ''
      const ids = new Set(items.map(i => i.id))
      if ([...this.selected].some(id => !ids.has(id))) this.selected = new Set([...this.selected].filter(id => ids.has(id)))
    } catch (e) {
      console.error(e)
      if (mine === this.turn) this.error = messageOf(e)
    } finally { if (mine === this.turn) this.ready = true }
  }
  retry(): void { void this.refresh() }

  private async refreshRecent(): Promise<void> {
    this.stale.recent = false
    try { this.recent = await call('history:list', { limit: 12 }); this.recentReady = true } catch (e) { console.error(e); this.error = messageOf(e) }
  }

  /** Página siguiente. Llamarla de más no hace nada. */
  next(limit = PAGE): Promise<void> {
    if (this.fresh) return this.fresh
    const last = this.items.at(-1)
    if (this.done || !last || !this.ready) return Promise.resolve()
    return this.more ??= (async () => {
      const mine = this.turn
      try {
        const page = await call('history:list', this.query(limit, last.createdAt))
        if (mine !== this.turn) return
        this.items = [...this.items, ...page]
        this.done = page.length < limit
      } catch (e) {
        console.error(e)
        if (mine === this.turn) { this.error = messageOf(e); this.done = true }
      } finally { if (mine === this.turn) this.more = null }
    })()
  }

  toggle(id: string): void {
    const next = new Set(this.selected)
    if (!next.delete(id)) next.add(id)
    this.selected = next
  }
  selectRange(from: number, to: number): void {
    const [a, b] = from < to ? [from, to] : [to, from]
    this.selected = new Set([...this.selected, ...this.items.slice(a, b + 1).map(i => i.id)])
  }
  async selectAll(): Promise<void> {
    // Con un filtro sin resultados o recién cambiado no hay nada que pedir, y esperar sería para siempre
    while (!this.done && this.items.length && this.ready) await this.next(MAX)
    this.selected = new Set(this.items.map(i => i.id))
  }
  /** Ya se borraron: salen de la vista sin esperar la consulta. */
  drop(ids: readonly string[] | 'all'): void {
    const keep = (i: HistoryItem): boolean => ids !== 'all' && !ids.includes(i.id)
    this.items = this.items.filter(keep)
    this.recent = this.recent.filter(keep)
    this.clearSelection()
  }
  clearSelection(): void { if (this.selected.size) this.selected = new Set() }
}

export const history = new History()
