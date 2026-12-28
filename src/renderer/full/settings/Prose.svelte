<script lang="ts">
  import { parseProse } from '../lib/prose'
  let { text }: { text: string } = $props()
  const blocks = $derived(parseProse(text))
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div class="prose selectable" tabindex="0" role="document">
  {#each blocks as b, i (i)}
    {#if b.kind === 'h'}<h3 class="t-strong">{b.text}</h3>
    {:else if b.kind === 'p'}<p>{b.text}</p>
    {:else if b.kind === 'li'}<p class="li">{b.text}</p>
    {:else if b.kind === 'pre'}<pre>{b.text}</pre>
    {:else}
      <table><thead><tr>{#each b.head as c, j (j)}<th>{c}</th>{/each}</tr></thead><tbody>{#each b.rows as r, k (k)}<tr>{#each r as c, j (j)}<td>{c}</td>{/each}</tr>{/each}</tbody></table>
    {/if}
  {/each}
</div>

<style>
  .prose { max-height: min(460px, 60vh); overflow: auto; padding-inline-end: var(--space-2); }
  h3 { margin: var(--space-5) 0 var(--space-1); }
  h3:first-child { margin-top: 0; }
  p { margin-bottom: var(--space-2); overflow-wrap: anywhere; }
  .li { padding-inline-start: var(--space-4); text-indent: -12px; }
  .li::before { content: '•'; display: inline-block; width: 12px; text-indent: 0; }
  pre { margin-bottom: var(--space-3); padding: var(--space-3); white-space: pre-wrap; overflow-wrap: anywhere; font: var(--type-caption); font-size: 11px; background: var(--control-alt); border-radius: var(--radius-control); }
  table { width: 100%; margin-bottom: var(--space-3); border-collapse: collapse; font: var(--type-caption); }
  th, td { padding: 6px 8px 6px 0; text-align: start; vertical-align: top; border-bottom: 1px solid var(--divider); overflow-wrap: anywhere; }
  th { font-weight: 600; }
</style>
