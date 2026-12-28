<script lang="ts">
  import { Button, IconButton, Menu, MenuItem, MenuSeparator } from '../../common'
  import { app } from '../lib/app.svelte'
  import { capture, shoot } from '../lib/actions.svelte'
  import { hotkeyOf, modes } from '../lib/modes'
  import { openNew } from '../lib/session.svelte'
  import { delays, take } from '../lib/take.svelte'

  let { compact, bar = false, onpick }: { compact: boolean; /** Un botón más de la barra de herramientas. */ bar?: boolean; onpick: () => void } = $props()

  const key = (id: Parameters<typeof app.working>[0]): { shortcut?: string } => {
    const shortcut = app.working(id)
    return shortcut ? { shortcut } : {}
  }
  const pick = (run: () => unknown) => (): void => { onpick(); void run() }
</script>

<div class={{ new: !bar, compact: compact && !bar }}>
  <Menu label="Nueva captura" placement={bar ? 'bottom-end' : 'bottom-start'}>
    {#snippet trigger(props)}
      {#if bar}<IconButton {...props} icon="plus" label="Nueva captura" chevron />
      {:else if compact}<Button {...props} variant="accent" icon="plus" label="Nueva captura" />
      {:else}<Button {...props} variant="accent" icon="plus" chevron>Nueva captura</Button>{/if}
    {/snippet}
    {#each modes as m (m.mode)}<MenuItem icon={m.icon} label={m.label} {...key(hotkeyOf(m, take.way))} onclick={pick(() => shoot(m.mode))} />{/each}
    <MenuSeparator />
    <MenuItem icon="text-scan" label="Leer texto" {...key('text')} onclick={pick(() => capture('text', 'region', take.delay))} />
    <MenuItem icon="color" label="Elegir color" {...key('color')} onclick={pick(() => capture('color', 'region', take.delay))} />
    <MenuItem icon="open" label="Abrir imagen" shortcut="CommandOrControl+O" onclick={pick(() => openNew('file'))} />
    <MenuItem icon="clipboard" label="Pegar imagen" onclick={pick(() => openNew('clipboard'))} />
    <MenuSeparator />
    <!-- Quedan abiertas: después de ajustar se elige qué capturar. -->
    {#each delays as s (s)}<MenuItem label={s ? `Esperar ${s} segundos` : 'Sin espera'} checked={take.delay === s} radio keepOpen onclick={() => { take.delay = s }} />{/each}
    <MenuSeparator />
    <MenuItem label="Incluir el puntero" checked={app.settings.capture.includeCursor} keepOpen onclick={() => void app.change({ capture: { includeCursor: !app.settings.capture.includeCursor } })} />
    <MenuItem label="Captura directa, sin editar" checked={take.way === 'direct'} keepOpen onclick={() => take.go(take.way === 'direct' ? 'lite' : 'direct')} />
  </Menu>
</div>

<style>
  .new { flex: none; margin: 2px 8px var(--space-2); }
  .new :global(.btn) { width: 100%; }
  .compact { margin-inline: 4px; }
</style>
