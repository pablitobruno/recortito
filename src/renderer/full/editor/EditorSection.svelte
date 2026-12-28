<script lang="ts">
  import { Button, EmptyState, InfoBar, ProgressBar } from '../../common'
  import Editor from '../../editor/Editor.svelte'
  import { isTyping } from '../../editor/tools'
  import type { Settings } from '../../../shared/settings'
  import Recent from '../capture/Recent.svelte'
  import CommandBar from './CommandBar.svelte'
  import PropertyBar from './PropertyBar.svelte'
  import StatusBar from './StatusBar.svelte'
  import TextPanel from './TextPanel.svelte'
  import { app } from '../lib/app.svelte'
  import { isMac } from '../lib/chrome.svelte'
  import { run, shoot } from '../lib/actions.svelte'
  import { openNew, session } from '../lib/session.svelte'

  let { visible }: { visible: boolean } = $props()

  let width = $state(0)
  let broken = $state('')
  const full = $derived(session.full)
  const others = $derived(session.waiting.length)
  const accent = (): string => document.documentElement.style.getPropertyValue('--sys-accent-fill') || '#0067c0'
  let color = $state(accent())
  // look.ts escribe el acento en el elemento raíz
  $effect(() => {
    const watch = new MutationObserver(() => { color = accent() })
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] })
    return () => watch.disconnect()
  })
  $effect(() => { void session.id; broken = '' })

  let timer = 0
  /** Color y grosor quedan para la próxima vez. Un deslizador avisa muchas veces por segundo. */
  function remember(editor: Settings['editor']): void {
    clearTimeout(timer)
    timer = window.setTimeout(() => void app.change({ editor }), 500)
  }

  function onkeydown(e: KeyboardEvent): void {
    // ⌃⌘S muestra u oculta la barra lateral
    if (isMac() && e.ctrlKey) return
    const id = session.id
    if (!visible || !id || !(e.ctrlKey || e.metaKey) || e.altKey || e.defaultPrevented) return
    const k = e.key.toLowerCase()
    const act = (fn: () => unknown): void => { e.preventDefault(); void fn() }
    if (k === 's') act(() => run(id, e.shiftKey ? 'save-as' : 'save'))
    else if (k === 'u' && !e.shiftKey) act(() => run(id, 'upload'))
    // Con un texto marcado, copiar es copiar ese texto.
    else if (k === 'c' && !e.shiftKey && !isTyping(e.target) && !getSelection()?.toString()) act(() => run(id, 'copy'))
  }
  /** El campo de texto no deja pasar teclas: guardar y subir valen igual mientras se escribe. */
  function onkeydowncapture(e: KeyboardEvent): void {
    const k = e.key.toLowerCase()
    if (!session.stage?.isEditingText || !isTyping(e.target) || !(e.ctrlKey || e.metaKey) || (k !== 's' && k !== 'u')) return
    onkeydown(e)
    if (e.defaultPrevented) e.stopPropagation()
  }
</script>

<svelte:window {onkeydown} {onkeydowncapture} onpointerupcapture={() => session.press(false)} onpointercancelcapture={() => session.press(false)} />

{#snippet waiting()}
  {#if others}
    <div class="alert">
      <InfoBar message={others === 1 ? 'Quedó otra captura sin abrir.' : `Quedaron ${others} capturas sin abrir.`}>
        {#snippet action()}
          <Button onclick={() => void session.open(session.waiting[0]!)}>{others === 1 ? 'Abrir la otra' : 'Abrir la primera'}</Button>
          <Button variant="subtle" onclick={() => session.dismiss()}>{others === 1 ? 'Descartarla' : 'Descartarlas'}</Button>
        {/snippet}
      </InfoBar>
    </div>
  {/if}
{/snippet}

<section class="editor" aria-label="Editor" bind:clientWidth={width}>
  {#if full}
    <CommandBar {width} {visible} />
    <PropertyBar {width} />
    {#if session.save === 'error'}
      <div class="alert">
        <InfoBar kind="error" title="No se guardaron los últimos cambios" message={session.problem}>
          {#snippet action()}<Button onclick={() => session.retry()}>Reintentar</Button>{/snippet}
        </InfoBar>
      </div>
    {/if}
    {@render waiting()}
    <div class="middle">
      <div class="stage" role="presentation" onpointerdowncapture={() => session.press(true)}>
        {#if broken}
          <EmptyState icon="warning" title="No se pudo abrir la imagen" text={broken} />
        {:else}
          {#key full.id}
            <Editor
              pixels={full.base} doc={full.doc} initialTool={session.tool === 'crop' ? 'select' : session.tool} initialStyle={session.drawStyle} scaleFactor={full.meta.scaleFactor} accent={color}
              label={full.meta.title ? `Imagen de ${full.meta.title}` : 'Imagen de la captura'}
              onready={s => session.ready(s)}
              onchange={d => session.changed(d)} onselection={o => { session.selection = o }} ontool={t => { session.tool = t }} onhistory={h => { session.steps = h }}
              onview={v => { session.view = v }} oncrop={r => session.cropping(r)} onediting={on => session.editing(on)} onstyle={s => { session.style = s }}
              ondefaults={remember} onerror={m => { broken = m }}
            />
          {/key}
        {/if}
      </div>
      {#if session.panel}<TextPanel floating={width < 720} />{/if}
    </div>
    <StatusBar {width} />
  {:else if session.opening}
    <div class="wait" role="status"><ProgressBar label="Abriendo la captura" /><p class="t-secondary">Abriendo la captura…</p></div>
  {:else}
    {@render waiting()}
    <div class="start">
      <EmptyState icon="edit" title="No hay ninguna captura abierta" text="Hacé una captura nueva o traé una imagen para empezar a editar.">
        {#snippet action()}
          <Button variant="accent" icon="region" onclick={() => shoot('region')}>Nueva captura</Button>
          <Button icon="open" onclick={() => openNew('file')}>Abrir imagen</Button>
          <Button icon="clipboard" onclick={() => openNew('clipboard')}>Pegar imagen</Button>
        {/snippet}
      </EmptyState>
      {#if visible}<div class="recent"><Recent quiet /></div>{/if}
    </div>
  {/if}
</section>

<style>
  .editor { height: 100%; display: flex; flex-direction: column; }
  .alert { padding: 8px 12px 0; }
  .middle { position: relative; flex: 1; min-height: 0; display: flex; }
  .stage { flex: 1; min-width: 0; min-height: 0; background: var(--control-alt); }
  .wait { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--space-3); }
  .wait :global(.progress) { width: 220px; }
  .start { flex: 1; min-height: 0; overflow: hidden auto; padding: 24px 36px; }
  .start :global(.act) { flex-wrap: wrap; justify-content: center; }
  .recent { max-width: var(--content-max); }
</style>
