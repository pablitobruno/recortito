<script lang="ts">
  import { NavItem, type IconRole } from '../../common'
  import type { FullSection } from '../../../shared/types'
  import NewCapture from '../capture/NewCapture.svelte'
  import { app } from '../lib/app.svelte'

  let { compact, over, onclose }: { compact: boolean; over: boolean; onclose: () => void } = $props()

  const top: { id: FullSection; icon: IconRole; label: string }[] = [
    { id: 'capture', icon: 'capture', label: 'Captura' }, { id: 'editor', icon: 'edit', label: 'Editor' },
    { id: 'history', icon: 'history', label: 'Historial' }, { id: 'share', icon: 'cloud', label: 'Compartir' }
  ]
  const update = $derived(app.updates.s === 'ready' ? 'actualización lista para instalar' : app.updates.s === 'available' ? 'hay una versión nueva' : undefined)
  const news = $derived(update ?? (app.unseenNews ? 'hay novedades sin leer' : undefined))
  function go(id: FullSection): void { app.skipWelcome(); app.go(id); onclose() }
  function outside(e: PointerEvent): void {
    if (over && e.target instanceof Element && !e.target.closest('.nav-pane, [data-nav-toggle]')) onclose()
  }
</script>

<svelte:window onpointerdowncapture={outside} onblur={() => { if (over) onclose() }} />

{#snippet items(small: boolean)}
  <NewCapture compact={small} onpick={() => { app.skipWelcome(); onclose() }} />
  {#each top as i (i.id)}<NavItem icon={i.icon} label={i.label} compact={small} selected={app.section === i.id} onclick={() => go(i.id)} />{/each}
  <span class="gap"></span>
  <NavItem icon="news" label="Novedades" compact={small} badge={news} selected={app.section === 'news'} onclick={() => go('news')} />
  <NavItem icon="settings" label="Configuración" compact={small} selected={app.section === 'settings'} onclick={() => go('settings')} />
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
