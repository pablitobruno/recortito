<script lang="ts">
  import type { Tool } from '../../shared/doc'
  import type { Action } from '../../shared/types'
  import { Button, IconButton, Toolbar, ToolbarSeparator, type IconRole } from '../common'
  import { liteTools } from '../editor/tools'
  import { lite } from './lite.svelte'
  import { placeNear } from './place'
  import StyleFlyout from './StyleFlyout.svelte'

  const outputs: { action: Action; icon: IconRole; label: string; shortcut: string }[] = [
    { action: 'save', icon: 'save', label: 'Guardar', shortcut: 'CommandOrControl+S' },
    { action: 'upload', icon: 'upload', label: 'Subir y copiar enlace', shortcut: 'CommandOrControl+U' },
    { action: 'pin', icon: 'pin', label: 'Fijar en la pantalla', shortcut: 'CommandOrControl+P' }
  ]
  let w = $state(0), h = $state(0)
  let tool = $state<Tool>('select')
  let canUndo = $state(false)
  $effect(() => {
    const { stage } = lite
    if (!stage) return
    tool = stage.tool
    canUndo = stage.canUndo
    const off = [stage.on('tool', t => { tool = t }), stage.on('history', v => { canUndo = v.canUndo })]
    return () => { for (const f of off) f() }
  })
  const label = $derived(lite.onScreen && lite.onScreen.y >= 30 ? 26 : 0)
  const at = $derived(lite.onScreen && w ? placeNear(lite.onScreen, { w, h }, lite.view, { label }) : null)
  // Volver a elegir la misma herramienta la suelta
  const pick = (t: Tool): void => lite.stage?.setTool(t === tool ? 'select' : t)
</script>

<div class="wrap" bind:offsetWidth={w} bind:offsetHeight={h} style:left="{at?.x ?? 0}px" style:top="{at?.y ?? 0}px" style:visibility={at && !lite.adjusting ? 'visible' : 'hidden'}>
  <Toolbar floating label="Edición rápida">
    {#each liteTools as t (t.id)}
      <IconButton icon={t.icon as IconRole} label={t.label} shortcut={t.key.toUpperCase()} pressed={tool === t.id} disabled={!lite.stage || lite.busy !== null} onclick={() => pick(t.id)} />
    {/each}
    <StyleFlyout stage={lite.stage} {tool} />
    <IconButton icon="undo" label="Deshacer" shortcut="CommandOrControl+Z" disabled={!canUndo || lite.busy !== null} onclick={() => lite.stage?.undo()} />
    <ToolbarSeparator />
    <Button variant="accent" icon="copy" shortcut="CommandOrControl+C" tooltip="Copiar la captura" busy={lite.busy === 'copy'} disabled={lite.busy !== null && lite.busy !== 'copy'} onclick={() => lite.copy()}>Copiar</Button>
    {#each outputs as o (o.action)}
      <IconButton icon={o.icon} label={o.label} shortcut={o.shortcut} disabled={lite.busy !== null} onclick={() => void lite.finish([o.action])} />
    {/each}
    <IconButton icon="text-scan" label="Leer texto o QR" disabled={lite.busy !== null} onclick={() => void lite.read()} />
    <IconButton icon="edit" label="Abrir en Completa" shortcut="CommandOrControl+E" disabled={lite.busy !== null} onclick={() => void lite.finish(['edit'])} />
    <ToolbarSeparator />
    <IconButton icon="close" label={lite.keeps ? 'Cerrar y dejar en el historial' : 'Cerrar'} disabled={lite.busy !== null} onclick={() => lite.close()} />
  </Toolbar>
</div>

<style>
  .wrap { position: fixed; }
</style>
