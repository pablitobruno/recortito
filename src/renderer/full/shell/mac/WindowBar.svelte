<script lang="ts">
  import { IconButton, TextBox } from '../../../common'
  import NewCapture from '../../capture/NewCapture.svelte'
  import { app } from '../../lib/app.svelte'
  import { chrome } from '../../lib/chrome.svelte'
  import { history } from '../../lib/history.svelte'
  import { sectionName } from '../../lib/sections'
  import Group from './Group.svelte'

  let { search = $bindable(), hidden, over, ontoggle }: {
    search?: HTMLInputElement | HTMLTextAreaElement | undefined; /** Sin barra lateral: acá van el botón que la muestra y el lugar de los botones de la ventana. */ hidden: boolean; /** La barra lateral está desplegada encima. */ over: boolean; ontoggle: () => void
  } = $props()

  const bar = $derived(chrome.bar)
  function find(text: string): void {
    history.search(text)
    if (text.trim() && app.section !== 'history') app.go('history')
  }
</script>

<header class={{ bar: true, hidden, lights: hidden && !app.fullscreen }}>
  {#if hidden}<Group><IconButton icon="menu" label={over ? 'Ocultar la barra lateral' : 'Mostrar la barra lateral'} shortcut="Control+Command+S" aria-expanded={over} data-nav-toggle onclick={ontoggle} /></Group>{/if}
  <div class="titles">
    <h1 class="ellipsis">{bar.title ?? sectionName(app.section)}</h1>
    {#if bar.subtitle}<p class="ellipsis" role="status">{bar.subtitle}</p>{/if}
  </div>
  {@render bar.actions?.()}
  {#if !bar.alone}
    <Group><NewCapture bar compact onpick={() => app.skipWelcome()} /></Group>
    <div class="search" role="search">
      <TextBox
        bind:el={search} value={history.text} type="search" icon="search" clearable label="Buscar en el historial" placeholder="Buscar capturas" aria-keyshortcuts="Meta+F"
        oninput={find} onenter={() => app.go('history')}
      />
    </div>
  {/if}
</header>

<style>
  .bar { position: absolute; z-index: 6; inset: 0 0 auto; display: flex; align-items: center; gap: 10px; height: var(--titlebar-h); padding: 0 10px 0 20px; -webkit-app-region: drag; }
  /* Lo que se desplaza se pierde de a poco por debajo de la barra. */
  .bar::before { content: ''; position: absolute; z-index: -1; inset: 0 0 -10px; background: linear-gradient(var(--layer) 72%, transparent); pointer-events: none; }
  .hidden { padding-inline-start: 10px; }
  /* Lugar para los botones de la ventana */
  .lights { padding-inline-start: 92px; }
  .titles { flex: 1; min-width: 0; }
  h1 { font: 700 15px/19px var(--font-text); }
  p { font: var(--type-caption); color: var(--text-2); }
  :global(.inactive) .titles { opacity: .5; }
  .search { --control-h: 36px; --radius-control: 18px; --field: var(--glass); --field-hover: var(--glass); --field-stroke: transparent; --field-bottom: transparent; flex: 0 1 220px; min-width: 120px; }
  .search { border-radius: 18px; box-shadow: var(--glass-shadow); }
</style>
