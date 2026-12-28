<script lang="ts">
  import { Icon, IconButton, Menu, MenuItem, MenuSeparator, Button, Toolbar, dimensions } from '../../common'
  import { session } from '../lib/session.svelte'

  let { width }: { width: number } = $props()

  const size = $derived.by(() => {
    const d = session.doc
    if (!d) return null
    const side = (n: number): number => Math.max(1, Math.round(n * d.scale))
    return d.turns % 2 ? { w: side(d.crop.h), h: side(d.crop.w) } : { w: side(d.crop.w), h: side(d.crop.h) }
  })
  const saved = { saved: 'Guardado', pending: 'Guardando…', saving: 'Guardando…', error: 'Sin guardar' } as const
  const percent = $derived(`${(session.view.zoom * 100).toLocaleString('es-AR', { maximumFractionDigits: session.view.zoom < .1 ? 1 : 0 })} %`)
  const stage = $derived(session.stage)
  const objects = $derived(session.doc?.objs.length ?? 0)
</script>

<div class="status">
  <span class="info t-caption">
    {#if size}<span class="num">{dimensions(size.w, size.h)} px</span>{/if}
    {#if objects && width >= 560}<span>{objects === 1 ? '1 objeto' : `${objects} objetos`}</span>{/if}
    <!-- Fuera del historial vive en memoria: decir «Guardado» haría creer que se puede cerrar. -->
    {#if !session.stored && session.save !== 'error'}<span class="state" role="status"><Icon name="info" />No está en el historial</span>
    {:else if session.late && session.save === 'saved'}<span class="state error" role="status"><Icon name="warning" />No se pudo escribir en el disco</span>
    {:else}<span class={['state', session.save]} role="status"><Icon name={session.save === 'saved' ? 'check' : session.save === 'error' ? 'warning' : 'save'} />{saved[session.save]}</span>{/if}
  </span>
  <Toolbar label="Zoom">
    <IconButton icon="zoom-out" label="Alejar" shortcut="CommandOrControl+-" disabled={!stage} onclick={() => stage?.zoomBy(.8)} />
    <Menu label="Zoom" placement="top-end">
      {#snippet trigger(props)}<Button {...props} variant="subtle" class="percent" tooltip="Elegir el zoom">{percent}</Button>{/snippet}
      <MenuItem label="Ajustar a la ventana" shortcut="CommandOrControl+0" checked={session.view.fit} radio onclick={() => stage?.zoomToFit()} />
      <MenuSeparator />
      {#each [.25, .5, 1, 2, 4, 8] as z (z)}
        <MenuItem label="{z * 100} %" {...(z === 1 ? { shortcut: 'CommandOrControl+1' } : {})} checked={!session.view.fit && Math.abs(session.view.zoom - z) < .001} radio onclick={() => stage?.zoomTo(z)} />
      {/each}
    </Menu>
    <IconButton icon="zoom-in" label="Acercar" shortcut="CommandOrControl+plus" disabled={!stage} onclick={() => stage?.zoomBy(1.25)} />
    <IconButton icon="fit" label="Ajustar a la ventana" shortcut="CommandOrControl+0" disabled={!stage} onclick={() => stage?.zoomToFit()} />
  </Toolbar>
</div>

<style>
  .status { flex: none; display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); height: 40px; padding: 0 8px 0 14px; border-top: 1px solid var(--divider); }
  .info { display: flex; align-items: center; gap: var(--space-4); min-width: 0; white-space: nowrap; }
  .num { font-variant-numeric: tabular-nums; }
  .state { display: inline-flex; align-items: center; gap: 6px; --icon: 12px; }
  .state.error { color: var(--critical); }
  .status :global(.percent) { min-width: 60px; font-variant-numeric: tabular-nums; }
</style>
