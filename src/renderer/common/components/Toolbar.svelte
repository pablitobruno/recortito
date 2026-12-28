<script lang="ts">
  import type { Snippet } from 'svelte'
  import type { HTMLAttributes } from 'svelte/elements'
  import { rovingButtons } from '../roving'

  let {
    label, floating = false, children, class: cls, el = $bindable(), ...rest
  }: Omit<HTMLAttributes<HTMLDivElement>, 'children'> & {
    label: string
    /** Barra flotante sobre la pantalla congelada: superficie translúcida y botones más grandes. */
    floating?: boolean
    children: Snippet; el?: HTMLDivElement
  } = $props()
</script>

<div bind:this={el} {...rest} class={['bar', cls, { surface: floating, floating }]} role="toolbar" aria-label={label} {@attach rovingButtons}>{@render children()}</div>

<style>
  .bar { display: flex; align-items: center; gap: var(--bar-gap); }
  .floating { --tool-size: var(--bar-item); --tool-radius: var(--bar-item-radius); --popup-gap: calc(var(--bar-pad) + 7px); width: max-content; height: var(--bar-h); padding: 0 var(--bar-pad); border-radius: var(--bar-radius); }
</style>
