<script lang="ts">
  import { IconButton, NavItem } from '../../../common'
  import type { FullSection } from '../../../../shared/types'
  import { app } from '../../lib/app.svelte'
  import { about, work, type SectionInfo } from '../../lib/sections'

  let { shown, over, onclose, ontoggle }: { shown: boolean; /** Desplegada encima del contenido, cuando no hay lugar al costado. */ over: boolean; onclose: () => void; ontoggle: () => void } = $props()

  function go(id: FullSection): void { app.skipWelcome(); app.go(id); onclose() }
  function outside(e: PointerEvent): void {
    if (over && e.target instanceof Element && !e.target.closest('.over, [data-nav-toggle]')) onclose()
  }
</script>

<svelte:window onpointerdowncapture={outside} onblur={() => { if (over) onclose() }} />

{#snippet items(list: readonly SectionInfo[])}
  {#each list as i (i.id)}<NavItem icon={i.icon} label={i.label} badge={i.id === 'news' ? app.newsBadge : undefined} selected={app.section === i.id} onclick={() => go(i.id)} />{/each}
{/snippet}
{#snippet pane()}
  <div class="head"><IconButton icon="menu" label="Ocultar la barra lateral" shortcut="Control+Command+S" aria-expanded={true} data-nav-toggle onclick={ontoggle} /></div>
  {@render items(work)}
  <span class="gap"></span>
  {@render items(about)}
{/snippet}

<nav class={{ side: true, shown }} aria-label="Secciones" inert={!shown}><div class="pane">{@render pane()}</div></nav>
{#if over}<nav class="over" aria-label="Secciones"><div class="pane">{@render pane()}</div></nav>{/if}

<style>
  .side { position: relative; flex: none; width: calc(var(--nav-w) + var(--pane-gap)); padding: var(--pane-gap) 0 var(--pane-gap) var(--pane-gap); transition: margin-inline-start var(--dur-normal) var(--ease-in), visibility var(--dur-normal); }
  /* Visible desde el primer instante: si no, no acepta el foco. */
  .side.shown { transition: margin-inline-start var(--dur-normal) var(--ease-in), visibility 0s; }
  .side:not(.shown) { margin-inline-start: calc(-1 * (var(--nav-w) + var(--pane-gap))); visibility: hidden; }
  /* Por encima de la barra de herramientas, para que su sombra no se corte. */
  .pane { position: relative; z-index: 7; display: flex; flex-direction: column; height: 100%; padding-bottom: 8px; border-radius: var(--pane-radius); overflow: hidden auto; scrollbar-width: none; }
  /* El fondo de la ventana es la sombra: cubre todo menos el panel, que queda transparente y deja ver el material del sistema. */
  .side::before { content: ''; position: absolute; z-index: 0; inset: var(--pane-gap) 0 var(--pane-gap) var(--pane-gap); border-radius: var(--pane-radius); box-shadow: 0 0 0 100vmax var(--layer); visibility: visible; pointer-events: none; }
  .side .pane { background: var(--pane); box-shadow: var(--pane-edge); }
  .head { flex: none; display: flex; justify-content: flex-end; align-items: center; height: calc(var(--titlebar-h) - 2 * var(--pane-gap)); padding: 0 8px; margin-bottom: 12px; -webkit-app-region: drag; }
  .gap { flex: 1; min-height: var(--space-3); }
  .over { position: absolute; z-index: 20; inset: var(--pane-gap) auto var(--pane-gap) var(--pane-gap); width: var(--nav-w); transition: translate var(--dur-normal) var(--ease-in); }
  .over .pane { background: var(--surface); backdrop-filter: var(--surface-blur); box-shadow: var(--surface-shadow); }
  @starting-style { .over { translate: calc(-100% - 8px) 0; } }
</style>
