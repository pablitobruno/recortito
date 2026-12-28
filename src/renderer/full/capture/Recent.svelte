<script lang="ts">
  import { Button, EmptyState, dimensions, fullDate, relativeDate } from '../../common'
  import { app } from '../lib/app.svelte'
  import { clock } from '../lib/clock.svelte'
  import { history } from '../lib/history.svelte'
  import { modeName } from '../lib/modes'
  import { session } from '../lib/session.svelte'
  import { sentence } from '../lib/text'

  let { quiet = false }: { /** Sin capturas no muestra nada. */ quiet?: boolean } = $props()

  $effect(() => history.watch('recent'))
</script>

{#if history.recent.length}
  <section aria-labelledby="recientes">
    <div class="head">
      <h2 class="t-strong" id="recientes">Capturas recientes</h2>
      <Button variant="subtle" onclick={() => { history.clearFilters(); app.go('history') }}>Ver todas</Button>
    </div>
    <ul>
      {#each history.recent as item (item.id)}
        {const name = $derived(item.title || item.app || modeName(item.mode))}
        <li>
          <button type="button" class="shot" aria-label="Abrir {name}, {fullDate(item.createdAt)}" onclick={() => void session.open(item.id)}>
            <span class="pic">{#if item.thumb}<img src={item.thumb} alt="" loading="lazy" />{/if}</span>
            <span class="ellipsis">{name}</span>
            <span class="t-caption ellipsis">{sentence(relativeDate(item.createdAt, clock.now))} · {dimensions(item.width, item.height)}</span>
          </button>
        </li>
      {/each}
    </ul>
  </section>
{:else if history.recentReady && !quiet}
  <h2 class="t-strong alone">Capturas recientes</h2>
  <div class="card">
    <EmptyState icon="image" title={app.settings.history.enabled ? 'Todavía no hay capturas' : 'El historial está apagado'} text={app.settings.history.enabled ? 'Las que hagas van a aparecer acá y en Historial.' : 'Las capturas no se guardan en la app. Podés activarlo en Configuración.'}>
      {#snippet action()}{#if !app.settings.history.enabled}<Button onclick={() => app.go('settings')}>Ir a Configuración</Button>{/if}{/snippet}
    </EmptyState>
  </div>
{/if}

<style>
  .head { display: flex; align-items: center; justify-content: space-between; margin: var(--space-5) -11px var(--space-1) 0; }
  .alone { margin: var(--space-6) 0 var(--space-2); }
  ul { display: grid; grid-template-columns: repeat(auto-fill, minmax(168px, 1fr)); gap: var(--space-2); }
  .shot { display: flex; flex-direction: column; width: 100%; padding: 6px 6px 8px; border-radius: var(--radius-overlay); text-align: start; transition: background-color var(--dur-faster); }
  .shot:hover { background: var(--subtle-hover); }
  .shot:active { background: var(--subtle-pressed); }
  .shot > .ellipsis { padding-inline: 4px; }
  .pic { display: grid; place-items: center; aspect-ratio: 16 / 10; margin-bottom: 6px; padding: 8px; background: var(--control-alt); border: 1px solid var(--card-stroke); border-radius: var(--radius-card); overflow: hidden; }
  img { max-width: 100%; max-height: 100%; min-height: 0; border-radius: 2px; box-shadow: 0 0 0 1px var(--card-stroke), 0 1px 4px rgb(0 0 0 / .16); }
</style>
