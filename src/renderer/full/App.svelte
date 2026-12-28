<script lang="ts">
  import { tick } from 'svelte'
  import { Dialog, call, on, type DialogAction } from '../common'
  import type { FullCommand } from '../../shared/types'
  import { isTyping } from '../editor/tools'
  import TitleBar from './shell/TitleBar.svelte'
  import Nav from './shell/Nav.svelte'
  import NoticeHost from './shell/NoticeHost.svelte'
  import Sidebar from './shell/mac/Sidebar.svelte'
  import WindowBar from './shell/mac/WindowBar.svelte'
  import CaptureSection from './capture/CaptureSection.svelte'
  import EditorSection from './editor/EditorSection.svelte'
  import HistorySection from './history/HistorySection.svelte'
  import ShareSection from './share/ShareSection.svelte'
  import SettingsSection from './settings/SettingsSection.svelte'
  import NewsSection from './news/NewsSection.svelte'
  import { app } from './lib/app.svelte'
  import { run, shoot } from './lib/actions.svelte'
  import { isMac } from './lib/chrome.svelte'
  import { history } from './lib/history.svelte'
  import { openNew, session } from './lib/session.svelte'

  const NARROW = 860, KEY = 'menu.compacto'
  const mac = isMac()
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
  /** En macOS el botón de la barra lateral cambia de lugar, y el panel se desarma al cerrarse: si tenían el foco, pasa al que quedó a la vista. */
  function moveNav(change: () => void): void {
    const held = mac && !!document.activeElement?.closest('[data-nav-toggle], .over')
    change()
    if (held) void tick().then(() => [...document.querySelectorAll<HTMLElement>('[data-nav-toggle]')].find(b => !b.closest('[inert]') && (!over || b.closest('.over')))?.focus())
  }
  const closeNav = (): void => { if (over) moveNav(() => { over = false }) }
  const toggleNav = (): void => moveNav(() => {
    if (narrow) { over = !over; return }
    compact = !compact
    localStorage.setItem(KEY, compact ? '1' : '0')
  })
  $effect(() => { if (!narrow) over = false })

  async function find(): Promise<void> {
    // En macOS el buscador no está mientras se edita una captura o hay alguna elegida
    if (mac) history.clearSelection()
    app.go('history')
    await tick()
    search?.focus()
    search?.select()
  }
  const commands: Record<FullCommand, () => unknown> = {
    new: () => shoot('region'), open: () => openNew('file'), find, sidebar: toggleNav,
    save: () => session.id && run(session.id, 'save'), 'save-as': () => session.id && run(session.id, 'save-as'),
    // Escribiendo se deshace lo escrito. El navegador no ofrece otra forma de pedirlo
    undo: () => isTyping(document.activeElement) ? document.execCommand('undo') : session.stage?.undo(),
    redo: () => isTyping(document.activeElement) ? document.execCommand('redo') : session.stage?.redo(),
    'select-all': () => {
      if (isTyping(document.activeElement)) document.execCommand('selectAll')
      else if (app.section === 'editor') session.stage?.selectAll()
      else if (app.section === 'history') void history.selectAll()
    }
  }
  $effect(() => on('full:command', c => {
    // Lo que se está escribiendo se corrige siempre, también en una pregunta
    if (!(['undo', 'redo', 'select-all'].includes(c) && isTyping(document.activeElement))) {
      // Con una pregunta abierta, primero se contesta. El editor solo recibe órdenes a la vista
      if (document.querySelector('dialog[open]') || (['save', 'save-as', 'undo', 'redo'].includes(c) && app.section !== 'editor')) return
    }
    void commands[c]()
  }))

  /** Para atenuar en el menú de macOS lo que ahora no se puede. */
  let typing = $state(false)
  const look = (): void => { typing = isTyping(document.activeElement) }
  $effect(() => {
    if (!mac) return
    const here = app.section === 'editor' && !!session.id
    call('app:menu', { save: here, undo: typing || here && session.steps.canUndo, redo: typing || here && session.steps.canRedo }).catch(e => console.error('El menú no se pudo actualizar.', e))
  })
  /** Edición > Copiar, Cortar y Pegar elegidos con el mouse. Las teclas no llegan acá: la página ya las usó. */
  const fromMenu = (fn: () => unknown) => (e: ClipboardEvent): void => {
    if (!mac || e.defaultPrevented || isTyping(document.activeElement) || getSelection()?.toString() || document.querySelector('dialog[open]')) return
    void fn()
  }
  const editing = (): boolean => app.section === 'editor' && !!session.id
  const oncopy = fromMenu(() => { if (editing()) { session.stage?.copy(); return run(session.id!, 'copy') } })
  const oncut = fromMenu(() => editing() && session.stage?.cut())
  const onpaste = fromMenu(() => {
    if (editing() && session.stage?.paste()) return
    if (app.section === 'capture' || app.section === 'editor') return openNew('clipboard')
  })

  function onkeydown(e: KeyboardEvent): void {
    if (e.key === 'Escape' && over) { closeNav(); return }
    // En macOS estas órdenes van solo con ⌘: con ⌃ son del sistema, como ⌃⌘F para la pantalla completa
    if (mac && e.ctrlKey) return
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.defaultPrevented) return
    const k = e.key.toLowerCase()
    const act = (fn: () => unknown): void => { e.preventDefault(); void fn() }
    if (k === 'f' && !e.shiftKey) act(find)
    else if (k === 'n' && !e.shiftKey) act(() => shoot('region'))
    else if (k === 'o' && !e.shiftKey) act(() => openNew('file'))
    // En un campo de texto, pegar es pegar texto. El editor ya se quedó con la tecla si tenía objetos copiados.
    else if (k === 'v' && !e.shiftKey && !isTyping(e.target) && (app.section === 'capture' || app.section === 'editor')) act(() => openNew('clipboard'))
  }
</script>

<svelte:window bind:innerWidth={width} {onkeydown} onbeforeunload={() => session.last()} onfocusin={look} onfocusout={() => { typing = false }} />
<svelte:document {oncopy} {oncut} {onpaste} />

{#snippet content()}
  <!-- El editor queda armado al cambiar de sección: conserva el zoom, la selección y lo que se puede deshacer. -->
  <div class={{ keep: true, off: app.section !== 'editor' }} inert={app.section !== 'editor'}><EditorSection visible={app.section === 'editor'} /></div>
  {#if app.section === 'capture'}<CaptureSection />
  {:else if app.section === 'history'}<HistorySection />
  {:else if app.section === 'share'}{#key app.epoch}<ShareSection />{/key}
  {:else if app.section === 'settings'}{#key app.epoch}<SettingsSection />{/key}
  {:else if app.section === 'news'}<NewsSection />{/if}
  <NoticeHost />
{/snippet}

{#if mac}
  <div class={{ mac: true, inactive: !app.active }}>
    <Sidebar shown={!narrow && !compact} {over} onclose={closeNav} ontoggle={toggleNav} />
    <main class="content">
      <WindowBar bind:search hidden={narrow || compact} {over} ontoggle={toggleNav} />
      {@render content()}
    </main>
  </div>
{:else}
  <div class={{ app: true, inactive: !app.active }}>
    <TitleBar bind:search ontoggle={toggleNav} expanded={narrow ? over : !compact} />
    <div class="main">
      <Nav compact={narrow || compact} {over} onclose={() => { over = false }} />
      <main class="content">{@render content()}</main>
    </div>
  </div>
{/if}

<Dialog
  open={session.leaving !== null} title={session.leaving?.title ?? ''} cancel={session.leaving?.stay ?? 'Seguir editando'} onclose={() => session.leaving?.answer(false)}
  {...actions}
>
  <p>{session.leaving?.message}</p>
</Dialog>

<style>
  .app { height: 100vh; display: flex; flex-direction: column; }
  .main { flex: 1; min-height: 0; display: flex; position: relative; }
  .mac { height: 100vh; display: flex; position: relative; isolation: isolate; overflow: clip; }
  .content { position: relative; flex: 1; min-width: 0; overflow: clip; }
  .app .content { background: var(--layer); background-clip: padding-box; border: 1px solid var(--card-stroke); border-width: 1px 0 0 1px; border-start-start-radius: 8px; }
  .keep { position: absolute; inset: 0; }
  .mac .keep { inset-block-start: var(--titlebar-h); }
  /* content-visibility guarda el tamaño y apaga los atajos del editor; display: none perdería el zoom. */
  .off { content-visibility: hidden; visibility: hidden; }
</style>
