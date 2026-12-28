<script lang="ts">
  import { Button, SegmentedControl } from '../../common'
  import type { Guide } from '../lib/guides'
  import { openLink } from '../lib/actions.svelte'

  let { guide, open }: { guide: Guide; /** Los pasos se ven de entrada mientras falte algo. */ open: boolean } = $props()

  let shown = $state<boolean | null>(null)
  let index = $state(0)
  const visible = $derived(shown ?? open)
  const ways = $derived(guide.ways ?? [])
  const uid = $props.id()
</script>

<div class="guide">
  <div class="bar">
    {#if ways.length}<Button variant="subtle" icon={visible ? 'chevron-up' : 'chevron-down'} aria-expanded={visible} aria-controls="{uid}-pasos" onclick={() => { shown = !visible }}>{visible ? 'Ocultar el paso a paso' : 'Ver el paso a paso'}</Button>{/if}
    {#each guide.sites as s (s.url)}<Button variant="subtle" icon="external" onclick={() => void openLink(s.url)}>{s.label}</Button>{/each}
  </div>
  {#if ways.length}
    <div id="{uid}-pasos" hidden={!visible}>
      {#if ways.length > 1}<SegmentedControl bind:value={index} label="Empresa" options={ways.map((w, value) => ({ value, label: w.name }))} />{/if}
      <ol>
        {#each ways[index]!.steps as s (s.text)}
          {const link = $derived(s.link)}
          <li><span class="selectable">{s.text}</span>{#if link}<Button icon="external" onclick={() => void openLink(link.url)}>{link.label}</Button>{/if}</li>
        {/each}
      </ol>
    </div>
  {/if}
</div>

<style>
  .guide { max-width: 76ch; }
  .bar { display: flex; flex-wrap: wrap; gap: var(--space-1); margin-inline-start: calc(-1 * var(--control-pad)); }
  [id$='-pasos'] { padding-top: var(--space-3); }
  [hidden] { display: none; }
  ol { display: flex; flex-direction: column; gap: var(--space-3); margin: var(--space-3) 0 0; padding: 0; list-style: none; counter-reset: paso; }
  li { display: grid; grid-template-columns: 24px minmax(0, 1fr); gap: var(--space-2); counter-increment: paso; overflow-wrap: anywhere; }
  li::before { content: counter(paso) '.'; font-weight: 600; font-variant-numeric: tabular-nums; }
  li :global(.btn) { grid-column: 2; justify-self: start; }
</style>
