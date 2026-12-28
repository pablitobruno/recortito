<script lang="ts">
  import { Button, Flyout, IconButton, NumberBox, SegmentedControl } from '../../common'
  import { messageOf } from '../lib/errors'
  import { session } from '../lib/session.svelte'

  const doc = $derived(session.doc)
  /** Medidas del resultado al 100 %, ya recortado y girado. */
  const original = $derived(!doc ? { w: 1, h: 1 } : doc.turns % 2 ? { w: doc.crop.h, h: doc.crop.w } : { w: doc.crop.w, h: doc.crop.h })
  const scale = $derived(doc?.scale ?? 1)
  const side = (n: number): number => Math.max(1, Math.round(n * scale))
  const steps = [.25, .5, .75, 1, 2]
  let problem = $state('')
  /** Rearma los campos cuando el tamaño pedido no se pudo aplicar. */
  let epoch = $state(0)

  function apply(next: number): void {
    problem = ''
    try { session.stage?.setScale(next) } catch (e) { problem = messageOf(e); epoch++ }
  }
</script>

<Flyout label="Cambiar tamaño" placement="bottom-end" onclose={() => { problem = '' }}>
  {#snippet trigger(props)}<IconButton {...props} icon="resize" label="Cambiar tamaño" pressed={scale !== 1} />{/snippet}
  <div class="panel">
    <h2 class="t-strong">Tamaño de la imagen</h2>
    {#key epoch}
      <div class="sizes">
        <label class="t-caption"><span>Ancho</span><NumberBox label="Ancho" unit="px" min={1} max={65535} value={side(original.w)} onchange={w => apply(w / original.w)} /></label>
        <label class="t-caption"><span>Alto</span><NumberBox label="Alto" unit="px" min={1} max={65535} value={side(original.h)} onchange={h => apply(h / original.h)} /></label>
      </div>
    {/key}
    <SegmentedControl label="Escala" bind:value={() => steps.includes(scale) ? scale : 0, apply} options={steps.map(s => ({ value: s, label: `${s * 100} %` }))} />
    {#if problem}<p class="problem" role="alert">{problem}</p>{/if}
    <div class="foot"><span class="t-caption">Las proporciones se mantienen.</span><Button disabled={scale === 1} onclick={() => apply(1)}>Tamaño original</Button></div>
  </div>
</Flyout>

<style>
  .panel { display: flex; flex-direction: column; gap: var(--space-3); width: 320px; }
  .sizes { display: flex; gap: var(--space-3); }
  label { display: flex; flex-direction: column; gap: 4px; flex: 1; }
  .panel :global(.num) { width: 100% !important; color: var(--text-1); font: var(--type-body); }
  .panel :global(.seg button) { padding: 0 9px; flex: 1; }
  .problem { color: var(--critical); }
  .foot { display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); }
</style>
