import { untrack, type Snippet } from 'svelte'
import { platform } from '../../common'

/**
 * En macOS la ventana tiene otra estructura (barra lateral de alto completo y barra de herramientas con el título), y eso no se resuelve con variables CSS.
 * Lo saben solo las piezas que arman la ventana y las secciones que le pasan sus botones.
 */
export const isMac = (): boolean => platform() === 'darwin'

/** Lo que una sección pone en la barra de herramientas de macOS. */
export interface Bar { title?: string; subtitle?: string; actions?: Snippet | undefined; /** Reemplaza también a Nueva captura y al buscador. */ alone?: boolean }

class Chrome {
  private bars = $state.raw<readonly Bar[]>([])
  bar = $derived<Bar>(this.bars.at(-1) ?? {})
  add(bar: Bar): () => void {
    this.bars = [...this.bars, bar]
    return () => { this.bars = this.bars.filter(b => b !== bar) }
  }
}
export const chrome = new Chrome()

/** Se llama al crear el componente. Con null, o en Windows, no pone nada. */
export function useBar(get: () => Bar | null): void {
  if (!isMac()) return
  $effect(() => {
    const bar = get()
    if (bar) return untrack(() => chrome.add(bar))
  })
}
