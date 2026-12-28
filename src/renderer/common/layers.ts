// Capas abiertas (menús, paneles y diálogos). Solo la de arriba responde a Escape y a los clics de afuera, y ninguno de
// los dos llega al resto de la página: en Lite, el Escape que cierra un menú no puede cancelar además la captura.
export interface Layer {
  el: HTMLElement
  anchor?: Element | null
  /** Los diálogos no se cierran al hacer clic afuera. */
  modal?: boolean
  dismiss: () => void
}

const stack: Layer[] = []

const onKey = (e: KeyboardEvent): void => {
  if (e.key !== 'Escape' || e.isComposing) return
  // Una lista nativa abierta adentro se cierra sola; recién el Escape siguiente es nuestro.
  if (document.querySelector('select:open')) return
  e.preventDefault()
  e.stopImmediatePropagation()
  // Un campo a medio escribir descarta lo escrito: si no, al perder el foco lo tomaría por confirmado
  document.activeElement?.dispatchEvent(new Event('layer-escape'))
  stack.at(-1)?.dismiss()
}

const swallowClick = (): void => {
  const eat = (e: Event): void => { e.stopImmediatePropagation(); e.preventDefault() }
  addEventListener('click', eat, { capture: true, once: true })
  // Si el gesto termina en arrastre no hay click: se retira para no tragarse el próximo.
  addEventListener('pointerup', () => setTimeout(() => removeEventListener('click', eat, true)), { capture: true, once: true })
}

const onDown = (e: PointerEvent): void => {
  const target = e.target as Element
  const top = stack.at(-1)
  if (!top || top.modal || top.el.contains(target) || top.anchor?.contains(target)) return
  // Se cierran todas las que no contienen el clic, de arriba hacia abajo.
  const closing = []
  for (const layer of [...stack].reverse()) {
    if (layer.modal || layer.el.contains(target)) break
    closing.push(layer)
  }
  for (const layer of closing) layer.dismiss()
  // Como en Windows, el clic que cierra un menú no hace otra cosa, salvo que caiga en la misma barra de herramientas.
  const bar = top.anchor?.closest('[role=toolbar]')
  if (bar?.contains(target)) return
  e.stopImmediatePropagation()
  e.preventDefault()
  swallowClick()
}

export function openLayer(layer: Layer): () => void {
  if (!stack.length) {
    addEventListener('keydown', onKey, true)
    addEventListener('pointerdown', onDown, true)
  }
  stack.push(layer)
  return () => {
    const i = stack.indexOf(layer)
    if (i >= 0) stack.splice(i, 1)
    if (!stack.length) {
      removeEventListener('keydown', onKey, true)
      removeEventListener('pointerdown', onDown, true)
    }
  }
}

/** Durante el desmontaje Svelte entrega los valores viejos del estado: los avisos a quien usa el control salen después. */
export const later = (fn: () => void): void => queueMicrotask(fn)

const focusable = 'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex]'
export const focusables = (root: ParentNode): HTMLElement[] =>
  [...root.querySelectorAll<HTMLElement>(focusable)].filter(el => el.tabIndex >= 0 && el.checkVisibility())

/** Mantiene Tab dentro de una capa. */
export function trapTab(e: KeyboardEvent, root: HTMLElement): void {
  if (e.key !== 'Tab') return
  const all = focusables(root)
  const first = all[0], last = all.at(-1)
  if (!first || !last) { e.preventDefault(); return }
  const active = document.activeElement
  if (e.shiftKey ? active === first || active === root : active === last) {
    e.preventDefault();
    (e.shiftKey ? last : first).focus()
  }
}

/** Devuelve el foco al cerrar, salvo que el usuario ya lo haya llevado a otro lado. */
export function restoreFocus(previous: Element | null, closed: HTMLElement): void {
  const now = document.activeElement
  if (now && now !== document.body && !closed.contains(now)) return
  if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true })
}
