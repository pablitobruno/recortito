<script lang="ts">
  import { Button, EmptyState, InfoBar, ProgressBar, call, relativeDate } from '../../common'
  import Page from '../shell/Page.svelte'
  import { app } from '../lib/app.svelte'
  import { attempt } from '../lib/notice.svelte'
  import { updateView } from '../lib/updates'

  const view = $derived(updateView(app.updates, app.info.updateMode, relativeDate))
  const notable = $derived(['available', 'downloading', 'ready', 'error'].includes(app.updates.s))
  const date = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
  const when = (iso: string | null): string => iso ? date.format(new Date(`${iso}T00:00:00Z`)) : ''
</script>

<Page title="Novedades">
  {#if notable}
    <div class="update">
      <InfoBar kind={view.problem ? 'error' : 'info'} title={app.updates.s === 'ready' ? 'Actualización lista' : app.updates.s === 'error' ? 'No se pudo actualizar' : 'Actualización'} message={view.text}>
        {#snippet action()}{#if view.install}<Button onclick={() => attempt(() => call('updates:install'))}>{view.install}</Button>{/if}{/snippet}
      </InfoBar>
      {#if view.percent !== undefined}<ProgressBar value={view.percent} label="Descarga de la actualización" />{/if}
    </div>
  {/if}
  {#each app.news as note (note.version)}
    <article class="card">
      <header>
        <h2 class="t-subtitle">Versión {note.version}</h2>
        {#if note.version === app.info.version}<span class="t-caption tag">La que estás usando</span>{/if}
        {#if note.fecha}<time class="t-caption" datetime={note.fecha}>{when(note.fecha)}</time>{/if}
      </header>
      {#each note.secciones as s (s.titulo)}
        {#if note.secciones.length > 1 || s.titulo !== 'Novedades'}<h3 class="t-strong">{s.titulo}</h3>{/if}
        <ul>{#each s.items as item, i (i)}<li>{item}</li>{/each}</ul>
      {/each}
    </article>
  {:else}
    <EmptyState icon="news" title="Sin novedades por ahora" text="Los cambios de cada versión van a aparecer acá." />
  {/each}
</Page>

<style>
  .update { margin-bottom: var(--space-4); }
  article { padding: var(--space-5); }
  article + article { margin-top: 8px; }
  header { display: flex; align-items: baseline; flex-wrap: wrap; gap: 2px var(--space-3); margin-bottom: var(--space-3); }
  .tag { padding: 1px 8px; border-radius: 10px; border: 1px solid var(--stroke-2); }
  h3 { margin: var(--space-4) 0 var(--space-1); }
  li { position: relative; max-width: 76ch; padding: 3px 0 3px 16px; user-select: text; }
  li::before { content: ''; position: absolute; left: 2px; top: 11px; width: 4px; height: 4px; border-radius: 50%; background: var(--text-2); }
</style>
