export type Row<T> =
  | { kind: 'head'; key: string; label: string; top: number; height: number }
  | { kind: 'cards'; key: string; items: readonly T[]; /** Posición del primero en la lista completa. */ first: number; top: number; height: number }

export interface Grid<T> { rows: Row<T>[]; height: number; columns: number; card: number }
export interface GridOptions { width: number; minCard: number; gap: number; /** Alto del texto debajo de la miniatura. */ caption: number; ratio: number; head: number }

/** Posición de cada fila, con un encabezado por día. Solo se dibujan las que se ven. */
export function layoutGrid<T extends { id: string; createdAt: number }>(items: readonly T[], label: (at: number) => string, o: GridOptions): Grid<T> {
  const columns = Math.max(1, Math.floor((o.width + o.gap) / (o.minCard + o.gap)))
  const card = Math.max(0, (o.width - o.gap * (columns - 1)) / columns)
  const height = Math.round(card * o.ratio) + o.caption + o.gap
  const rows: Row<T>[] = []
  let top = 0, day = ''
  for (let i = 0; i < items.length;) {
    const now = label(items[i]!.createdAt)
    if (now !== day) {
      day = now
      rows.push({ kind: 'head', key: `d ${now}`, label: now, top, height: o.head })
      top += o.head
    }
    const row: T[] = [], first = i
    while (i < items.length && row.length < columns && label(items[i]!.createdAt) === day) row.push(items[i++]!)
    rows.push({ kind: 'cards', key: row[0]!.id, items: row, first, top, height })
    top += height
  }
  return { rows, height: top, columns, card }
}

/** Filas que tocan el tramo visible. Búsqueda binaria: la lista puede tener miles. */
export function visibleRows<T>(rows: readonly Row<T>[], from: number, to: number): Row<T>[] {
  let lo = 0, hi = rows.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1, r = rows[mid]!
    if (r.top + r.height <= from) lo = mid + 1
    else hi = mid
  }
  const out: Row<T>[] = []
  for (let i = lo; i < rows.length && rows[i]!.top < to; i++) out.push(rows[i]!)
  return out
}

/** Teclado sobre la grilla: arriba y abajo respetan la columna aunque la fila siguiente tenga menos tarjetas. */
export function moveIn<T>(rows: readonly Row<T>[], index: number, key: string, count: number): number {
  if (!count) return -1
  if (index < 0) return 0
  switch (key) {
    case 'ArrowRight': return Math.min(count - 1, index + 1)
    case 'ArrowLeft': return Math.max(0, index - 1)
    case 'Home': return 0
    case 'End': return count - 1
    case 'ArrowUp': case 'ArrowDown': {
      const cards = rows.filter(r => r.kind === 'cards')
      const at = cards.findIndex(r => index >= r.first && index < r.first + r.items.length)
      const next = cards[at + (key === 'ArrowDown' ? 1 : -1)]
      return at < 0 || !next ? index : next.first + Math.min(index - cards[at]!.first, next.items.length - 1)
    }
    default: return -1
  }
}
