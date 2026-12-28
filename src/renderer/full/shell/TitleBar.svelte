<script lang="ts">
  import { IconButton, TextBox } from '../../common'
  import icon from '../assets/icon.png'
  import { app } from '../lib/app.svelte'
  import { history } from '../lib/history.svelte'

  let { search = $bindable(), ontoggle, expanded }: { search?: HTMLInputElement | HTMLTextAreaElement | undefined; ontoggle: () => void; expanded: boolean } = $props()

  function find(text: string): void {
    history.search(text)
    if (text.trim() && app.section !== 'history') app.go('history')
  }
</script>

<header class="bar">
  <span class="side">
    <IconButton icon="menu" label={expanded ? 'Achicar el menú' : 'Abrir el menú'} aria-expanded={expanded} data-nav-toggle onclick={ontoggle} />
    <img src={icon} alt="" width="16" height="16" />
    <span class="t-caption name ellipsis">{app.info.name}</span>
  </span>
  <div class="search" role="search">
    <TextBox
      bind:el={search} value={history.text} type="search" icon="search" clearable label="Buscar en el historial" placeholder="Buscar capturas" aria-keyshortcuts="Control+F"
      oninput={find} onenter={() => app.go('history')}
    />
  </div>
  <span class="side" aria-hidden="true"></span>
</header>

<style>
  .bar {
    flex: none; display: flex; align-items: center; gap: var(--space-3); height: var(--titlebar-h); -webkit-app-region: drag;
    /* El sistema dice cuánto dejan libre sus botones. */
    width: env(titlebar-area-width, 100%); margin-inline-start: env(titlebar-area-x, 0px); padding-inline: 4px 12px;
  }
  /* Los semáforos de macOS van adentro de la página y no informan su lugar. */
  :global(:root[data-platform=darwin]) .bar { padding-inline-start: 84px; }
  .side { flex: 1 1 0; min-width: 0; display: flex; align-items: center; gap: var(--space-4); --icon-button: 40px; }
  .side :global(.ib) { height: 36px; }
  img { flex: none; margin-inline-start: -4px; }
  .name { color: var(--text-1); }
  :global(.inactive) .name, :global(.inactive) img { opacity: .5; }
  .search { flex: 0 1 360px; min-width: 120px; }
  @media (width < 860px) { .name { display: none; } }
  @media (width < 620px) { .side:last-child { display: none; } .side:first-child { flex: none; } .search { flex: 1 1 0; } }
</style>
