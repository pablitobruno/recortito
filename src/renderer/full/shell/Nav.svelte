<script lang="ts">
  import { NavItem } from '../../common'
  import type { FullSection } from '../../../shared/types'
  import NewCapture from '../capture/NewCapture.svelte'
  import { app } from '../lib/app.svelte'
  import { about, work, type SectionInfo } from '../lib/sections'

  let { compact, over, onclose }: { compact: boolean; over: boolean; onclose: () => void } = $props()

  function go(id: FullSection): void { app.skipWelcome(); app.go(id); onclose() }
  function outside(e: PointerEvent): void {
    if (over && e.target instanceof Element && !e.target.closest('.nav-pane, [data-nav-toggle]')) onclose()
  }
</script>

<svelte:window onpointerdowncapture={outside} onblur={() => { if (over) onclose() }} />

{#snippet list(some: readonly SectionInfo[], small: boolean)}
  {#each some as i (i.id)}<NavItem icon={i.icon} label={i.label} compact={small} badge={i.id === 'news' ? app.newsBadge : undefined} selected={app.section === i.id} onclick={() => go(i.id)} />{/each}
{/snippet}
{#snippet items(small: boolean)}
  <NewCapture compact={small} onpick={() => { app.skipWelcome(); onclose() }} />
  {@render list(work, small)}
  <span class="gap"></span>
  {@render list(about, small)}
{/snippet}

<nav class={{ 'nav-pane': true, compact }} aria-label="Secciones" inert={over}>{@render items(compact)}</nav>
{#if over}<nav class="nav-pane over" aria-label="Secciones">{@render items(false)}</nav>{/if}

<style>
  nav { flex: none; display: flex; flex-direction: column; width: var(--nav-w); padding: 2px 0 4px; overflow: hidden auto; }
  .compact { width: var(--nav-compact); }
  .gap { flex: 1; min-height: var(--space-3); }
  .over {
    position: absolute; z-index: 20; inset: 0 auto 0 0; background: var(--surface-solid); border-inline-end: 1px solid var(--surface-stroke);
    border-start-end-radius: var(--radius-overlay); box-shadow: var(--surface-shadow); transition: translate var(--dur-normal) var(--ease-in);
  }
  @starting-style { .over { translate: -100% 0; } }
</style>
