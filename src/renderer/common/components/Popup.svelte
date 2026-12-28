<script lang="ts" module>
  export type Placement = 'bottom-start' | 'bottom' | 'bottom-end' | 'top-start' | 'top' | 'top-end' | 'right' | 'left'
  /** Lo que recibe el snippet `trigger`; se pasa entero al botón: `<Button {...props}>`. */
  export interface TriggerProps {
    onclick: (e: MouseEvent & { currentTarget: HTMLElement }) => void
    onkeydown: (e: KeyboardEvent & { currentTarget: HTMLElement }) => void
    'aria-haspopup': 'menu' | 'dialog'
    'aria-expanded': boolean
  }
</script>

<script lang="ts">
  import { untrack, type Snippet } from 'svelte'
  import type { Attachment } from 'svelte/attachments'
  import type { HTMLAttributes } from 'svelte/elements'
  import { later, openLayer, restoreFocus } from '../layers'
  import { hideTooltip } from '../tooltip'

  // Base de Menu y Flyout. Vive en la capa superior del navegador: no la recorta nadie y su desenfoque toma toda la página,
  // aunque esté declarada dentro de otra superficie translúcida.
  let {
    open = $bindable(), anchor = null, at = null, placement = 'bottom-start', onopen, onclose, class: cls, children, ...rest
  }: Omit<HTMLAttributes<HTMLDivElement>, 'children'> & {
    open: boolean; anchor?: Element | null; at?: { x: number; y: number } | null; placement?: Placement
    onopen?: (el: HTMLDivElement) => void; onclose?: () => void; children: Snippet
  } = $props()

  // untrack: lo que lean los avisos de quien la usa no tiene que volver a abrir la capa.
  const show: Attachment<HTMLDivElement> = el => untrack(() => {
    const previous = document.activeElement
    hideTooltip()
    el.showPopover(anchor instanceof HTMLElement ? { source: anchor } : undefined)
    const closeLayer = openLayer({ el, anchor, dismiss: () => { open = false } })
    onopen?.(el)
    return () => {
      closeLayer()
      restoreFocus(anchor ?? previous, el)
      later(() => onclose?.())
    }
  })
  const place: Attachment<HTMLDivElement> = el => {
    if (!at) return
    const { offsetWidth: w, offsetHeight: h } = el
    el.style.left = `${Math.max(8, Math.min(at.x, innerWidth - w - 8))}px`
    el.style.top = `${Math.max(8, at.y + h + 8 > innerHeight ? at.y - h : at.y)}px`
  }
</script>

{#if open}
  <div popover="manual" {...rest} class={['popup surface', cls, at ? 'free' : placement]} {@attach show} {@attach place}>{@render children()}</div>
{/if}

<style>
  .popup {
    /* La capa no hereda las medidas de la barra que la abrió. */
    --tool-size: initial; --tool-radius: initial;
    position: fixed; inset: auto; margin: var(--popup-gap, 4px) 0; padding: 0; width: max-content; max-width: calc(100vw - 16px); max-height: calc(100vh - 16px);
    font: var(--type-body); text-align: start; cursor: default; overflow: auto; overscroll-behavior: contain;
    position-try-fallbacks: flip-block, flip-inline, flip-block flip-inline;
    transition: opacity var(--dur-fast) var(--ease-in), translate var(--dur-fast) var(--ease-in);
  }
  .popup:focus { outline: none; }
  .bottom-start { position-area: block-end span-inline-end; }
  .bottom { position-area: block-end; }
  .bottom-end { position-area: block-end span-inline-start; }
  .top-start { position-area: block-start span-inline-end; }
  .top { position-area: block-start; }
  .top-end { position-area: block-start span-inline-start; }
  .right { position-area: inline-end span-block-end; margin: 0 var(--popup-gap, 4px); }
  .left { position-area: inline-start span-block-end; margin: 0 var(--popup-gap, 4px); }
  .popup > :global(*) { --popup-gap: 4px; }
  .free { margin: 0; }
  @starting-style { .popup:popover-open { opacity: 0; translate: 0 -6px; } }
</style>
