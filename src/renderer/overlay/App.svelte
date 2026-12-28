<script lang="ts">
  import ActionBar from './ActionBar.svelte'
  import ColorBar from './ColorBar.svelte'
  import EditView from './EditView.svelte'
  import Handles from './Handles.svelte'
  import HintBar from './HintBar.svelte'
  import Loupe from './Loupe.svelte'
  import ModeBar from './ModeBar.svelte'
  import Notice from './Notice.svelte'
  import SizeLabel from './SizeLabel.svelte'
  import TextPanel from './TextPanel.svelte'
  import WindowLabel from './WindowLabel.svelte'
  import { isTyping } from '../editor/tools'
  import { onKeyCapture, onKeyDown, onKeyUp } from './keys'
  import { lite } from './lite.svelte'

  const point = (e: PointerEvent): { x: number; y: number } => ({ x: Math.floor(e.clientX * lite.k), y: Math.floor(e.clientY * lite.k) })
  const cursor = $derived(lite.busy ? 'progress' : lite.shot ? 'default' : lite.choice.purpose !== 'color' && (lite.choice.mode === 'window' || lite.choice.mode === 'monitor') ? 'pointer' : 'crosshair')

  $effect(() => lite.paint())

  function down(e: PointerEvent & { currentTarget: HTMLElement }): void {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    lite.down(point(e))
  }
  function context(e: MouseEvent): void {
    e.preventDefault()
    // Mientras se escribe, cancelaría con el texto sin terminar
    if (isTyping(e.target)) return
    // Sobre un panel el clic derecho no hace nada: sería fácil cancelar sin querer
    if (!(e.target instanceof Element && e.target.closest('.surface, dialog'))) lite.back()
  }
</script>

<svelte:window onkeydown={onKeyDown} onkeyup={onKeyUp} onkeydowncapture={onKeyCapture} oncontextmenu={context} />

{#if lite.begin}
  <!-- El teclado llega por la ventana: esta capa solo recibe el puntero. -->
  <div
    class="screen" role="presentation" style:cursor onpointerdown={down} onpointermove={e => lite.move(point(e))} onpointerup={e => { if (e.button === 0) lite.up() }}
    onpointercancel={() => { if (lite.drag) lite.back() }} onpointerleave={() => lite.leave()}
  ></div>

  {#if lite.editing}
    {#key lite.shot}<EditView shot={lite.shot!} />{/key}
    {#if lite.reading}
      <!-- Mientras se lee no se dibuja: lo leído dejaría de coincidir con la imagen. -->
      <div class="screen" role="presentation"></div>
      <TextPanel reading={lite.reading} />
    {:else}
      {#if lite.shot?.adjustable && !lite.drawn}<Handles />{/if}
      <ActionBar />
    {/if}
  {:else}
    {#if lite.target && lite.choice.mode === 'window'}<WindowLabel win={lite.target} />{/if}
    {#if lite.showBar}
      {#if lite.choice.purpose === 'color'}<ColorBar />{:else if lite.begin.intent === 'text'}<HintBar />{:else}<ModeBar />{/if}
    {/if}
    {#if lite.showLoupe && lite.at}<Loupe at={lite.at} />{/if}
  {/if}
  <SizeLabel />
  <Notice />
{/if}

<style>
  .screen { position: fixed; inset: 0; touch-action: none; }
</style>
