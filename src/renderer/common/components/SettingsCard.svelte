<script lang="ts">
  import type { Snippet } from 'svelte'
  import type { IconRole } from '../icons'
  import Icon from '../Icon.svelte'
  import { provideField } from '../field'

  let {
    title, description, icon, children, below, onclick
  }: {
    title: string; description?: string; icon?: IconRole
    /** Control a la derecha; pasa abajo cuando no entra. */
    children?: Snippet
    /** Contenido a todo el ancho debajo de la fila. */
    below?: Snippet
    /** Toda la tarjeta es un botón que lleva a otra parte. */
    onclick?: () => void
  } = $props()

  const uid = $props.id()
  provideField({ get labelId() { return `${uid}-t` }, get descriptionId() { return description ? `${uid}-d` : undefined } })
</script>

{#snippet row()}
  {#if icon}<span class="ic"><Icon name={icon} size={20} /></span>{/if}
  <span class="text"><span id="{uid}-t">{title}</span>{#if description}<span class="t-caption" id="{uid}-d">{description}</span>{/if}</span>
  {#if children}<span class="control">{@render children()}</span>{/if}
{/snippet}

<div class="setting">
  {#if onclick}
    <button type="button" class="row link" {onclick}>{@render row()}<Icon name="chevron-right" /></button>
  {:else}
    <div class="row">{@render row()}</div>
  {/if}
  {#if below}<div class="below">{@render below()}</div>{/if}
</div>

<style>
  .setting { position: relative; container-type: inline-size; background: var(--setting-bg); background-clip: padding-box; border: 1px solid var(--setting-stroke); border-radius: var(--setting-radius); }
  .setting + :global(.setting) { border-top-color: var(--setting-between); }
  /* En macOS, una línea fina que no llega al borde del grupo. */
  .setting + :global(.setting)::before { content: ''; position: absolute; inset: -1px 16px auto; height: 1px; background: var(--setting-line, transparent); }
  .row { display: flex; align-items: center; gap: var(--space-2) var(--space-5); width: 100%; min-height: calc(var(--setting-min-h) - 2px); padding: var(--setting-pad) 16px; text-align: start; border-radius: inherit; }
  .link { transition: background-color var(--dur-faster); }
  .link:hover { background-color: var(--subtle-hover); }
  .link:active { background-color: var(--subtle-pressed); }
  .ic { display: var(--setting-icon, inline-flex); margin-inline-start: 2px; }
  .text { flex: 1; min-width: 0; display: flex; flex-direction: column; overflow-wrap: anywhere; }
  .control { display: flex; align-items: center; justify-content: flex-end; gap: var(--space-2); min-width: 0; }
  .below { padding: 0 16px var(--space-4); }
  @container (width < 476px) {
    .row:has(> .control) { flex-wrap: wrap; }
    .row:has(> .control) .control { flex: 1 0 100%; justify-content: flex-start; }
    .row:has(> .ic) .control { padding-inline-start: var(--setting-inset, calc(var(--icon-l) + 2px + var(--space-5))); }
  }
</style>
