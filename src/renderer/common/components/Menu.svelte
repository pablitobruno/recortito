<script lang="ts">
  import type { Snippet } from 'svelte'
  import { flushSync } from 'svelte'
  import Popup, { type Placement, type TriggerProps } from './Popup.svelte'
  import { createTypeahead } from '../typeahead'
  import { provideMenu } from './menu'

  let {
    open = $bindable(false), anchor = null, at = null, placement = 'bottom-start', label, trigger, children, onclose
  }: {
    open?: boolean
    /** Solo si se abre sin `trigger`. */
    anchor?: Element | null
    /** Menú contextual: posición del puntero en px CSS. */
    at?: { x: number; y: number } | null
    placement?: Placement; label: string
    trigger?: Snippet<[TriggerProps]>; children: Snippet; onclose?: () => void
  } = $props()

  let from = $state.raw<Element | null>(null)
  let start: 'none' | 'first' | 'last' = 'none'
  const find = createTypeahead()
  provideMenu({ close: () => { open = false; flushSync() } })

  const items = (el: HTMLElement): HTMLElement[] => [...el.querySelectorAll<HTMLElement>('[role^=menuitem]:not(:disabled)')]
  const triggerProps: TriggerProps = $derived({
    // detail 0: el clic lo produjo el teclado, así que el foco va a la primera opción.
    onclick: e => { from = e.currentTarget; start = e.detail === 0 ? 'first' : 'none'; open = !open },
    onkeydown: e => {
      if (open || e.altKey || e.ctrlKey || e.metaKey || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return
      e.preventDefault(); e.stopPropagation()
      from = e.currentTarget; start = e.key === 'ArrowDown' ? 'first' : 'last'; open = true
    },
    'aria-haspopup': 'menu', 'aria-expanded': open
  })

  function onopen(el: HTMLElement): void {
    const all = items(el)
    ;(start === 'first' ? all[0] : start === 'last' ? all.at(-1) : el)?.focus({ preventScroll: true })
    start = 'none'
  }
  function onkeydown(e: KeyboardEvent & { currentTarget: HTMLElement }): void {
    // Ninguna tecla sale de acá: las letras son búsqueda, no atajos de la página.
    e.stopPropagation()
    const all = items(e.currentTarget)
    const i = all.indexOf(document.activeElement as HTMLElement)
    let to = -1
    if (e.key === 'ArrowDown') to = (i + 1) % all.length
    else if (e.key === 'ArrowUp') to = i <= 0 ? all.length - 1 : i - 1
    else if (e.key === 'Home' || e.key === 'PageUp') to = 0
    else if (e.key === 'End' || e.key === 'PageDown') to = all.length - 1
    else if (e.key === 'Tab') { e.preventDefault(); open = false; return }
    else if (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey) to = find(e.key, all.map(a => a.dataset.label ?? ''), i)
    else return
    e.preventDefault()
    all[to]?.focus()
  }
</script>

{@render trigger?.(triggerProps)}
<!-- Un menú nativo se cierra cuando la ventana pierde el foco. -->
<svelte:window onblur={() => { open = false }} />
<Popup bind:open anchor={at ? null : from ?? anchor} {at} {placement} {onclose} {onopen} {onkeydown} role="menu" aria-label={label} tabindex={-1} class="menu">{@render children()}</Popup>

<style>
  :global(.menu) { min-width: 180px; padding: var(--menu-pad) !important; }
</style>
