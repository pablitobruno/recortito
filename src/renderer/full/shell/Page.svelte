<script lang="ts">
  import type { Snippet } from 'svelte'
  import { isMac, useBar } from '../lib/chrome.svelte'

  let { title, actions, children }: { title: string; /** Botones a la derecha del título. */ actions?: Snippet; children: Snippet } = $props()
  // En macOS el título y sus botones van en la barra de herramientas
  const mac = isMac()
  useBar(() => ({ title, actions }))
</script>

<!-- tabindex: con el teclado se puede desplazar aunque no haya controles a la vista. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<section class="page" aria-label={title} tabindex="0">
  <div class="inner">
    {#if !mac}<div class="top"><h1 class="t-title">{title}</h1>{#if actions}<div class="acts">{@render actions()}</div>{/if}</div>{/if}
    {@render children()}
  </div>
</section>

<style>
  .page { height: 100%; overflow: hidden auto; scrollbar-gutter: stable; padding: var(--page-top, 24px) var(--page-x, 36px) 32px; scroll-padding-block-start: var(--page-under, 0px); margin-inline-end: 2px; }
  .page:focus-visible { outline-offset: -4px !important; }
  .inner { max-width: var(--content-max); container-type: inline-size; transition: opacity var(--dur-fast) var(--ease-in), translate var(--dur-normal) var(--ease-in); }
  @starting-style { .inner { opacity: 0; translate: 0 10px; } }
  .top { display: flex; align-items: center; gap: var(--space-4); margin-bottom: var(--space-4); }
  h1 { flex: 1; min-width: 0; }
  .acts { display: flex; gap: var(--space-2); }
  @media (width < 700px) { .page { padding: var(--page-top, 20px) 20px 28px; } }
</style>
