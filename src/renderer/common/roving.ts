import type { Attachment } from 'svelte/attachments'

/** Teclas de un grupo con una sola parada de Tab. Devuelve la posición nueva o -1 si la tecla no es de navegación. */
export function nextIndex(key: string, current: number, count: number, columns = 0): number {
  if (!count) return -1
  switch (key) {
    case 'ArrowRight': return (current + 1) % count
    case 'ArrowLeft': return (current - 1 + count) % count
    // En una grilla, arriba y abajo cambian de fila sin salirse; en una tira hacen lo mismo que los costados.
    case 'ArrowDown': return columns ? (current + columns < count ? current + columns : current) : (current + 1) % count
    case 'ArrowUp': return columns ? (current - columns >= 0 ? current - columns : current) : (current - 1 + count) % count
    case 'Home': return 0
    case 'End': return count - 1
    default: return -1
  }
}

/** Barra de herramientas: Tab entra una vez y las flechas recorren los botones. Los campos, listas y grupos conservan su propia parada. */
export const rovingButtons: Attachment<HTMLElement> = root => {
  let current: HTMLElement | null = null
  const buttons = (): HTMLButtonElement[] => [...root.querySelectorAll<HTMLButtonElement>('button')]
    .filter(b => !b.disabled && !b.closest('[popover], select, [role=radiogroup], [data-own-focus]') && b.checkVisibility())
  const refresh = (): void => {
    const all = buttons()
    if (!current || !all.includes(current as HTMLButtonElement)) current = all.find(b => b.ariaPressed === 'true') ?? all[0] ?? null
    for (const b of all) { const t = b === current ? 0 : -1; if (b.tabIndex !== t) b.tabIndex = t }
  }
  const focusin = (e: FocusEvent): void => { if (buttons().includes(e.target as HTMLButtonElement)) { current = e.target as HTMLElement; refresh() } }
  const keydown = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || e.key === 'ArrowUp' || e.key === 'ArrowDown') return
    const all = buttons()
    const i = all.indexOf(e.target as HTMLButtonElement)
    const to = i < 0 ? -1 : nextIndex(e.key, i, all.length)
    if (to < 0) return
    e.preventDefault()
    e.stopPropagation()
    all[to]!.focus()
  }
  const watch = new MutationObserver(refresh)
  watch.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['disabled', 'hidden', 'class'] })
  root.addEventListener('focusin', focusin)
  root.addEventListener('keydown', keydown)
  refresh()
  return () => { watch.disconnect(); root.removeEventListener('focusin', focusin); root.removeEventListener('keydown', keydown) }
}
