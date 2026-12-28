<script lang="ts">
  import { Button, IconButton, Menu, MenuItem, MenuSeparator, Toolbar, ToolbarSeparator, type IconRole } from '../common'
  import type { PickMode } from './link'
  import { modeKeys } from './keys'
  import { lite } from './lite.svelte'

  const modes: { id: PickMode; label: string; icon: IconRole }[] = [
    { id: 'region', label: 'Rectángulo', icon: 'region' }, { id: 'freehand', label: 'Forma libre', icon: 'freehand' },
    { id: 'window', label: 'Ventana', icon: 'window' }, { id: 'monitor', label: 'Monitor', icon: 'monitor' }
  ]
  const delays = [3, 5, 10]
  const mode = $derived(modes.find(m => m.id === lite.choice.mode)!)
  const reading = $derived(lite.choice.purpose === 'text')
</script>

<Toolbar floating label="Captura" class="lite-bar">
  <Menu label="Qué capturar">
    {#snippet trigger(props)}<Button {...props} variant="subtle" icon={mode.icon} tooltip="Qué capturar" chevron>{mode.label}</Button>{/snippet}
    {#each modes as m (m.id)}<MenuItem icon={m.icon} label={m.label} shortcut={modeKeys[m.id]} checked={m.id === mode.id} radio onclick={() => lite.setMode(m.id)} />{/each}
    {#if lite.begin!.monitors > 1 || lite.hasLast}<MenuSeparator />{/if}
    {#if lite.begin!.monitors > 1}<MenuItem icon="fullscreen" label="Pantalla completa" shortcut={modeKeys.fullscreen} onclick={() => void lite.takeAll()} />{/if}
    {#if lite.hasLast}<MenuItem icon="last-region" label="Última región" shortcut={modeKeys.last} onclick={() => lite.last()} />{/if}
  </Menu>
  <Menu label="Capturar con espera">
    {#snippet trigger(props)}<IconButton {...props} icon="timer" label="Capturar con espera" chevron />{/snippet}
    <MenuItem icon="refresh" label="Volver a capturar ahora" onclick={() => lite.restart(0)} />
    <MenuSeparator />
    {#each delays as s (s)}<MenuItem icon="timer" label="En {s} segundos" onclick={() => lite.restart(s)} />{/each}
  </Menu>
  <IconButton
    icon="cursor" label={lite.begin!.cursor ? 'Incluir el puntero' : 'El puntero estaba oculto'} shortcut={modeKeys.pointer} pressed={lite.choice.pointer && lite.begin!.cursor !== null}
    disabled={!lite.begin!.cursor} onclick={() => lite.setPointer(!lite.choice.pointer)}
  />
  <ToolbarSeparator />
  <IconButton icon="text-scan" label="Leer texto o QR" shortcut={modeKeys.text} pressed={reading} onclick={() => lite.choose({ purpose: reading ? 'capture' : 'text' })} />
  <IconButton icon="color" label="Color" shortcut={modeKeys.color} onclick={() => lite.choose({ purpose: 'color' })} />
  <ToolbarSeparator />
  <IconButton icon="open-app" label="Abrir Completa" shortcut="CommandOrControl+E" onclick={() => lite.openFull()} />
  <IconButton icon="close" label="Cerrar" shortcut="Escape" onclick={() => lite.cancel()} />
</Toolbar>
