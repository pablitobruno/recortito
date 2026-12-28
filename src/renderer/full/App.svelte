<script lang="ts">
  import { Dialog, type DialogAction } from '../common'
  import { isTyping } from '../editor/tools'
  import TitleBar from './shell/TitleBar.svelte'
  import Nav from './shell/Nav.svelte'
  import NoticeHost from './shell/NoticeHost.svelte'
  import CaptureSection from './capture/CaptureSection.svelte'
  import EditorSection from './editor/EditorSection.svelte'
  import HistorySection from './history/HistorySection.svelte'
  import ShareSection from './share/ShareSection.svelte'
  import SettingsSection from './settings/SettingsSection.svelte'
  import NewsSection from './news/NewsSection.svelte'
  import { app } from './lib/app.svelte'
  import { shoot } from './lib/actions.svelte'
  import { openNew, session } from './lib/session.svelte'

  const NARROW = 860, KEY = 'menu.compacto'
  let width = $state(innerWidth)
  let compact = $state(localStorage.getItem(KEY) === '1')
  /** Menú desplegado encima del contenido, cuando no hay lugar al costado. */
  let over = $state(false)
  let search = $state<HTMLInputElement | HTMLTextAreaElement>()

  /** Al salir de la app se ofrece guardar, y perder los cambios pasa al segundo botón. */
  const actions = $derived.by((): { primary: DialogAction; secondary?: DialogAction } => {
    const q = session.leaving, save = q?.save, drop = { label: q?.button ?? '', onclick: () => q?.answer(true) }
    if (!save) return { primary: { ...drop, danger: true } }
    return { primary: { label: 'Guardar y salir', onclick: async () => { await save(); q.answer(true) } }, secondary: drop }
  })
  const narrow = $derived(width < NARROW)
  function toggleNav(): void {
    if (narrow) { over = !over; return }
    compact = !compact
    localStorage.setItem(KEY, compact ? '1' : '0')
  }
  $effect(() => { if (!narrow) over = false })

  function onkeydown(e: KeyboardEvent): void {
    if (e.key === 'Escape' && over) { over = false; return }
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.defaultPrevented) return
    const k = e.key.toLowerCase()
    const act = (fn: () => unknown): void => { e.preventDefault(); void fn() }
    if (k === 'f' && !e.shiftKey) act(() => { app.go('history'); search?.focus(); search?.select() })
    else if (k === 'n' && !e.shiftKey) act(() => shoot('region'))
    else if (k === 'o' && !e.shiftKey) act(() => openNew('file'))
    // En un campo de texto, pegar es pegar texto. El editor ya se quedó con la tecla si tenía objetos copiados.
    else if (k === 'v' && !e.shiftKey && !isTyping(e.target) && (app.section === 'capture' || app.section === 'editor')) act(() => openNew('clipboard'))
  }
</script>

<svelte:window bind:innerWidth={width} {onkeydown} onbeforeunload={() => session.last()} />

<div class={{ app: true, inactive: !app.active }}>
  <TitleBar bind:search ontoggle={toggleNav} expanded={narrow ? over : !compact} />
  <div class="main">
    <Nav compact={narrow || compact} {over} onclose={() => { over = false }} />
    <main class="content">
      <!-- El editor queda armado al cambiar de sección: conserva el zoom, la selección y lo que se puede deshacer. -->
      <div class={{ keep: true, off: app.section !== 'editor' }} inert={app.section !== 'editor'}><EditorSection visible={app.section === 'editor'} /></div>
      {#if app.section === 'capture'}<CaptureSection />
      {:else if app.section === 'history'}<HistorySection />
      {:else if app.section === 'share'}{#key app.epoch}<ShareSection />{/key}
      {:else if app.section === 'settings'}{#key app.epoch}<SettingsSection />{/key}
      {:else if app.section === 'news'}<NewsSection />{/if}
      <NoticeHost />
    </main>
  </div>
</div>

<Dialog
  open={session.leaving !== null} title={session.leaving?.title ?? ''} cancel={session.leaving?.stay ?? 'Seguir editando'} onclose={() => session.leaving?.answer(false)}
  {...actions}
>
  <p>{session.leaving?.message}</p>
</Dialog>

<style>
  .app { height: 100vh; display: flex; flex-direction: column; }
  .main { flex: 1; min-height: 0; display: flex; position: relative; }
  .content {
    position: relative; flex: 1; min-width: 0; overflow: clip; background: var(--layer); background-clip: padding-box;
    border: 1px solid var(--card-stroke); border-width: 1px 0 0 1px; border-start-start-radius: 8px;
  }
  .keep { position: absolute; inset: 0; }
  /* content-visibility guarda el tamaño y apaga los atajos del editor; display: none perdería el zoom. */
  .off { content-visibility: hidden; visibility: hidden; }
</style>
