<script lang="ts">
  import type { Snippet } from 'svelte'
  import Popup, { type Placement, type TriggerProps } from './Popup.svelte'
  import { focusables, trapTab } from '../layers'

  let {
    open = $bindable(false), anchor = null, placement = 'bottom', label, trigger, children, padded = true, onclose
  }: {
    open?: boolean
    /** Solo si se abre sin `trigger`. */
    anchor?: Element | null
    placement?: Placement
    /** Nombre accesible del panel. */
    label: string
    trigger?: Snippet<[TriggerProps]>; children: Snippet<[() => void]>; padded?: boolean; onclose?: () => void
  } = $props()

  let from = $state.raw<Element | null>(null)
  const close = (): void => { open = false }
  const triggerProps: TriggerProps = $derived({
    onclick: e => { from = e.currentTarget; open = !open },
    onkeydown: () => {},
    'aria-haspopup': 'dialog', 'aria-expanded': open
  })
</script>

{@render trigger?.(triggerProps)}
<Popup
  bind:open anchor={from ?? anchor} {placement} {onclose} role="dialog" aria-label={label} tabindex={-1} class={padded ? 'flyout-pad' : undefined}
  onopen={el => (focusables(el)[0] ?? el).focus({ preventScroll: true })}
  onkeydown={e => { e.stopPropagation(); trapTab(e, e.currentTarget) }}
>{@render children(close)}</Popup>

<style>
  :global(.flyout-pad) { padding: var(--space-4) !important; }
</style>
