<script lang="ts">
  import type { Snippet } from 'svelte'
  let { title, description, children }: { title?: string; description?: string; children: Snippet } = $props()
  const uid = $props.id()
</script>

<section class="group" aria-labelledby={title ? `${uid}-t` : undefined}>
  {#if title}<h2 class="t-strong" id="{uid}-t">{title}</h2>{/if}
  {#if description}<p class="t-caption">{description}</p>{/if}
  <div class="cards">{@render children()}</div>
</section>

<style>
  .group { max-width: var(--content-max); }
  h2 { margin-bottom: var(--space-1); }
  p { margin-bottom: var(--space-1); }
  .cards {
    display: flex; flex-direction: column; gap: var(--group-gap); margin-top: var(--space-2);
    background: var(--group-bg); border-radius: var(--group-radius); box-shadow: 0 0 0 1px var(--group-stroke); overflow: clip; overflow-clip-margin: 4px;
  }
  :global(.group + .group) { margin-top: var(--space-6); }
</style>
