<script lang="ts">
  import { Button, IconButton, Menu, MenuItem, MenuSeparator, Toolbar, ToolbarSeparator } from '../../common'
  import type { Tool } from '../../../shared/doc'
  import { toolInfo } from '../../editor/tools'
  import { run, running, shoot } from '../lib/actions.svelte'
  import { modeName, modes } from '../lib/modes'
  import { openNew, session } from '../lib/session.svelte'
  import { iconOf, splitTools } from '../lib/tools'
  import { isMac, useBar } from '../lib/chrome.svelte'
  import Group from '../shell/mac/Group.svelte'

  let { width, visible }: { width: number; visible: boolean } = $props()

  // En macOS lo que se hace con la imagen va en la barra de herramientas de la ventana, y acá quedan las de dibujo
  const mac = isMac()
  const meta = $derived(session.full?.meta)
  useBar(() => visible && meta ? { title: meta.title || meta.app || modeName(meta.mode), ...(meta.title && meta.app ? { subtitle: meta.app } : {}), actions: outputs, alone: true } : null)

  const BUTTON = 34
  // Cuánto ocupa cada lado; lo que sobra es para las herramientas.
  const labels = $derived(width >= (mac ? 780 : 900))
  const wide = $derived(width >= (mac ? 660 : 720))
  const right = $derived(labels ? 324 : wide ? 236 : 112)
  const room = $derived.by(() => {
    const free = mac ? width - 60 : width - right - 160
    const all = Math.floor(free / BUTTON)
    // Si no entran todas, una posición es para el botón que abre el resto.
    return all >= 13 ? 13 : all - 1
  })
  const split = $derived(splitTools(room))
  const hidden = $derived(split.rest.find(t => t.id === session.tool))
  const pick = (t: Tool): void => session.stage?.setTool(t)
  const act = (action: Parameters<typeof run>[1]) => (): void => { if (session.id) void run(session.id, action) }
</script>

{#snippet adder()}
  <Menu label="Nueva captura o cerrar esta">
    {#snippet trigger(props)}<IconButton {...props} icon="plus" label="Nueva captura o cerrar esta" chevron />{/snippet}
    {#each modes as m (m.mode)}<MenuItem icon={m.icon} label={m.label} onclick={() => void shoot(m.mode)} />{/each}
    <MenuSeparator />
    <MenuItem icon="open" label="Abrir imagen" shortcut="CommandOrControl+O" onclick={() => void openNew('file')} />
    <MenuItem icon="clipboard" label="Pegar imagen" shortcut="CommandOrControl+V" onclick={() => void openNew('clipboard')} />
    <MenuSeparator />
    <MenuItem icon="dismiss" label="Cerrar esta captura" detail={session.stored ? 'Queda guardada en el historial' : 'Se pierde: no está en el historial'} onclick={() => void session.close()} />
  </Menu>
{/snippet}
{#snippet steps()}
  <IconButton icon="undo" label="Deshacer" shortcut="CommandOrControl+Z" disabled={!session.steps.canUndo} onclick={() => session.stage?.undo()} />
  <IconButton icon="redo" label="Rehacer" shortcut={mac ? 'Shift+Command+Z' : 'Control+Y'} disabled={!session.steps.canRedo} onclick={() => session.stage?.redo()} />
{/snippet}
{#snippet share()}
  <IconButton icon="link" label="Subir y copiar enlace" shortcut="CommandOrControl+U" disabled={running.now.has('upload')} onclick={act('upload')} />
  <IconButton icon="pin" label="Fijar en la pantalla" onclick={act('pin')} />
{/snippet}
{#snippet more()}
  <Menu label="Más acciones" placement="bottom-end">
    {#snippet trigger(props)}<IconButton {...props} icon="more" label="Más acciones" />{/snippet}
    <MenuItem icon="save-as" label="Guardar como" shortcut="CommandOrControl+Shift+S" onclick={act('save-as')} />
    {#if !wide}
      <MenuItem icon="link" label="Subir y copiar enlace" shortcut="CommandOrControl+U" disabled={running.now.has('upload')} onclick={act('upload')} />
      <MenuItem icon="pin" label="Fijar en la pantalla" onclick={act('pin')} />
    {/if}
  </Menu>
{/snippet}
{#snippet outputs()}
  <Group>{@render steps()}</Group>
  <Group>{#if wide}{@render share()}{/if}{@render more()}</Group>
  <Group>
    {#if labels}<Button variant="subtle" icon="save" shortcut="Command+S" tooltip="Guardar en tu carpeta de capturas" busy={running.now.has('save')} onclick={act('save')}>Guardar</Button>
    {:else}<IconButton icon="save" label="Guardar" shortcut="Command+S" onclick={act('save')} />{/if}
  </Group>
  <span class="main-action">
    {#if wide}<Button variant="accent" icon="copy" shortcut="Command+C" tooltip="Copiar la imagen" busy={running.now.has('copy')} onclick={act('copy')}>Copiar</Button>
    {:else}<Button variant="accent" icon="copy" label="Copiar" shortcut="Command+C" busy={running.now.has('copy')} onclick={act('copy')} />{/if}
  </span>
  <Group>{@render adder()}</Group>
{/snippet}

<Toolbar label="Herramientas" class="commandbar">
  {#if !mac}
    {@render adder()}
    <ToolbarSeparator />
  {/if}

  {#each split.groups as group, i (i)}
    {#if i}<ToolbarSeparator />{/if}
    {#each group as t (t.id)}
      <IconButton icon={iconOf(t.id)} label={t.label} shortcut={t.key.toUpperCase()} pressed={session.tool === t.id} onclick={() => pick(t.id)} />
    {/each}
  {/each}
  {#if split.rest.length}
    <Menu label="Más herramientas">
      {#snippet trigger(props)}<IconButton {...props} icon={hidden ? iconOf(hidden.id) : 'chevron-down'} label={hidden ? `${hidden.label}. Más herramientas` : 'Más herramientas'} pressed={!!hidden} />{/snippet}
      {#each split.rest as t (t.id)}
        <MenuItem icon={iconOf(t.id)} label={toolInfo(t.id).label} shortcut={t.key.toUpperCase()} checked={session.tool === t.id} radio onclick={() => pick(t.id)} />
      {/each}
    </Menu>
  {/if}

  {#if !mac}
    <ToolbarSeparator />
    {@render steps()}

    <span class="gap"></span>

    {#if labels}
      <Button icon="save" shortcut="CommandOrControl+S" tooltip="Guardar en tu carpeta de capturas" busy={running.now.has('save')} onclick={act('save')}>Guardar</Button>
      <Button variant="accent" icon="copy" shortcut="CommandOrControl+C" tooltip="Copiar la imagen" busy={running.now.has('copy')} onclick={act('copy')}>Copiar</Button>
    {:else}
      <IconButton icon="save" label="Guardar" shortcut="CommandOrControl+S" onclick={act('save')} />
      {#if wide}<Button variant="accent" icon="copy" shortcut="CommandOrControl+C" tooltip="Copiar la imagen" busy={running.now.has('copy')} onclick={act('copy')}>Copiar</Button>
      {:else}<Button variant="accent" icon="copy" label="Copiar" shortcut="CommandOrControl+C" busy={running.now.has('copy')} onclick={act('copy')} />{/if}
    {/if}
    {#if wide}{@render share()}{/if}
    {@render more()}
  {/if}
</Toolbar>

<style>
  :global(.commandbar) { flex: none; height: var(--commandbar-h); padding: 0 8px; border-bottom: 1px solid var(--divider); }
  .gap { flex: 1; }
  .main-action { --tool-size: 36px; --tool-radius: 18px; --control-pad: 14px; --popup-gap: 9px; flex: none; display: inline-flex; }
</style>
