<script lang="ts">
  import { tick } from 'svelte'
  import { Button, Dialog, EmptyState, IconButton, InfoBar, Menu, MenuItem, MenuSeparator, ProgressBar, Select, call, dayLabel, type IconRole } from '../../common'
  import type { HistoryItem } from '../../../shared/types'
  import { isTyping } from '../../editor/tools'
  import HistoryCard from './HistoryCard.svelte'
  import TagDialog from './TagDialog.svelte'
  import { app } from '../lib/app.svelte'
  import { copyText, openLink, run, showFile, shoot } from '../lib/actions.svelte'
  import { clock } from '../lib/clock.svelte'
  import { layoutGrid, moveIn, visibleRows } from '../lib/grid'
  import { isMac, useBar } from '../lib/chrome.svelte'
  import { history } from '../lib/history.svelte'
  import Group from '../shell/mac/Group.svelte'
  import { attempt, notify } from '../lib/notice.svelte'
  import { session } from '../lib/session.svelte'

  // En macOS el título, los botones y lo que se hace con las elegidas van en la barra de herramientas, que tapa el borde de arriba
  const mac = isMac(), UNDER = mac ? 52 : 0
  const GAP = 8, MARGIN = 400
  let scroller = $state<HTMLElement>()
  let list = $state<HTMLElement>()
  let width = $state(0)
  let height = $state(0)
  let top = $state(0)
  /** Lugar de la grilla dentro de lo que se desplaza. */
  let offset = $state(0)
  /** Tarjeta que recibe el foco con Tab. */
  let current = $state(0)
  /** Donde empezó la selección, para extenderla con Mayús. */
  let anchor = -1
  let menu = $state.raw<{ item: HistoryItem; at: { x: number; y: number } } | null>(null)
  let tagging = $state.raw<readonly HistoryItem[] | null>(null)
  let removing = $state.raw<readonly string[] | null>(null)
  let clearing = $state(false)

  $effect(() => history.watch('list'))
  const items = $derived(history.items)
  /** El comienzo de hoy: los encabezados cambian una vez por día, no cada minuto. */
  const today = $derived(new Date(clock.now).setHours(0, 0, 0, 0))
  const grid = $derived(layoutGrid(items, at => dayLabel(at, Math.max(at, today)), { width, minCard: 196, gap: GAP, caption: 62, ratio: .62, head: 40 }))
  const shown = $derived(visibleRows(grid.rows, top - offset - MARGIN, top - offset + height + MARGIN))
  const picked = $derived(history.selected)
  const chosen = $derived(items.filter(i => picked.has(i.id)))
  const filtered = $derived(!!history.text.trim() || !!history.tag)

  $effect(() => { if (list && scroller) { void width; void picked.size; void filtered; offset = list.offsetTop } })
  $effect(() => {
    // Falta poco para el final de lo cargado: se pide la página siguiente
    if (width && !history.done && top - offset + height > grid.height - 900) void history.next()
  })
  $effect(() => { if (current >= items.length) current = Math.max(0, items.length - 1) })
  $effect(() => { void history.text; void history.tag; if (scroller) scroller.scrollTop = 0; current = 0; anchor = -1 })

  function press(e: MouseEvent, item: HistoryItem, index: number): void {
    current = index
    if (e.shiftKey && anchor >= 0) history.selectRange(anchor, index)
    else if (e.ctrlKey || e.metaKey || e.shiftKey || picked.size) { history.toggle(item.id); anchor = index }
    else void session.open(item.id)
  }
  function check(item: HistoryItem, index: number, shift: boolean): void {
    if (shift && anchor >= 0) history.selectRange(anchor, index)
    else { history.toggle(item.id); anchor = index }
    current = index
  }

  async function focusCard(index: number): Promise<void> {
    current = index
    const row = grid.rows.find(r => r.kind === 'cards' && index >= r.first && index < r.first + r.items.length)
    if (row && scroller) {
      const from = row.top + offset
      if (from < scroller.scrollTop + UNDER + 8) scroller.scrollTop = from - UNDER - 48
      else if (from + row.height > scroller.scrollTop + height) scroller.scrollTop = from + row.height - height + 8
      top = scroller.scrollTop
    }
    await tick()
    list?.querySelector<HTMLElement>(`[data-index="${index}"]`)?.focus({ preventScroll: true })
  }
  function onkeydown(e: KeyboardEvent): void {
    if (e.defaultPrevented) return
    const ctrl = mac ? e.metaKey : e.ctrlKey || e.metaKey, item = items[current]
    const act = (fn: () => unknown): void => { e.preventDefault(); void fn() }
    if (ctrl && e.key.toLowerCase() === 'a') { act(() => history.selectAll()); return }
    if (e.key === 'Escape' && picked.size) { act(() => history.clearSelection()); return }
    if ((e.key === 'Delete' || mac && e.key === 'Backspace') && (picked.size || item)) { act(() => { removing = picked.size ? [...picked] : [item!.id] }); return }
    // Lo que sigue es de la tarjeta con el foco, no de sus botones.
    if (!(e.target instanceof HTMLElement) || !e.target.dataset.index) return
    if (e.key === ' ' && item) { act(() => check(item, current, e.shiftKey)); return }
    if (ctrl && e.key.toLowerCase() === 'c' && item) { act(() => run(item.id, 'copy')); return }
    if (ctrl || e.altKey) return
    const next = moveIn(grid.rows, current, e.key, items.length)
    if (next >= 0) act(() => focusCard(next))
  }

  async function remove(ids: readonly string[]): Promise<void> {
    await call('history:remove', [...ids])
    session.forget(ids)
    history.drop(ids)
    notify({ kind: 'success', text: ids.length === 1 ? 'Captura eliminada' : `${ids.length} capturas eliminadas` })
  }
  async function clear(): Promise<void> {
    await call('history:clear')
    session.forget('all')
    history.drop('all')
    notify({ kind: 'success', text: 'Se vació el historial' })
  }
  const copyFound = (id: string): Promise<void> => attempt(async () => {
    const text = await call('history:text', id)
    if (text) await copyText(text, 'Texto copiado')
    else notify({ kind: 'info', text: 'Esta captura ya no tiene texto guardado. Abrila y usá «Texto» para leerlo de nuevo.' })
  })
  const count = $derived(picked.size === 1 ? '1 seleccionada' : `${picked.size} seleccionadas`)
  useBar(() => ({ title: 'Historial', ...(picked.size ? { subtitle: count, alone: true } : {}), actions: picked.size ? choice : options }))
  const openMenu = (item: HistoryItem, at: { x: number; y: number }, index: number): void => { current = index; menu = { item, at } }
</script>

<!-- En una ventana angosta los textos no entran en la barra. -->
{#snippet act(icon: IconRole, text: string, onclick: () => void)}
  {#if mac || width < 760}<IconButton {icon} label={text} {onclick} />{:else}<Button variant="subtle" {icon} {onclick}>{text}</Button>{/if}
{/snippet}

{#snippet acts()}
  {#if picked.size === 1}
    {const id = $derived([...picked][0]!)}
    {@render act('edit', 'Abrir', () => { history.clearSelection(); void session.open(id) })}
    {@render act('copy', 'Copiar', () => void run(id, 'copy'))}
    {@render act('save-as', 'Guardar como', () => void run(id, 'save-as'))}
  {/if}
  {@render act('tag', 'Etiquetas', () => { tagging = chosen })}
  {@render act('delete', 'Eliminar', () => { removing = [...picked] })}
{/snippet}
{#snippet drop()}<IconButton icon="dismiss" label="Quitar la selección" shortcut="Escape" onclick={() => history.clearSelection()} />{/snippet}
{#snippet choice()}
  <!-- Está afuera de la grilla, pero sus teclas valen igual. -->
  <div class="choice" role="toolbar" tabindex="-1" aria-label="Capturas seleccionadas" {onkeydown}>
    <Group>{@render acts()}</Group>
    <Group>{@render drop()}</Group>
  </div>
{/snippet}
{#snippet more()}
  <Menu label="Más opciones del historial" placement="bottom-end">
    {#snippet trigger(props)}<IconButton {...props} icon="more" label="Más opciones" />{/snippet}
    <MenuItem icon="check" label="Seleccionar todo" shortcut="CommandOrControl+A" disabled={!items.length} onclick={() => void history.selectAll()} />
    <MenuSeparator />
    <MenuItem icon="delete" label="Vaciar el historial" danger onclick={() => { clearing = true }} />
  </Menu>
{/snippet}
{#snippet options()}
  {#if items.length || filtered}
    <Group>
      {#if history.tags.length}
        <Menu label="Filtrar por etiqueta" placement="bottom-end">
          {#snippet trigger(props)}<IconButton {...props} icon="tag" label={history.tag ? `Filtrar por etiqueta: ${history.tag}` : 'Filtrar por etiqueta'} pressed={!!history.tag} />{/snippet}
          <MenuItem label="Todas las etiquetas" checked={!history.tag} radio onclick={() => history.filter('')} />
          <MenuSeparator />
          {#each history.tags as t (t)}<MenuItem label={t} checked={history.tag === t} radio onclick={() => history.filter(t)} />{/each}
        </Menu>
      {/if}
      {@render more()}
    </Group>
  {/if}
{/snippet}

<!-- Edición > Copiar elegido con el mouse, en macOS. Con ⌘C ya respondió la tarjeta. -->
<svelte:document oncopy={() => {
  if (!mac || isTyping(document.activeElement) || getSelection()?.toString() || document.querySelector('dialog[open]')) return
  const at = document.activeElement instanceof HTMLElement ? document.activeElement.dataset.index : undefined
  const id = at !== undefined ? items[Number(at)]?.id : picked.size === 1 ? [...picked][0] : undefined
  if (id) void run(id, 'copy')
}} />
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<section class="page" aria-label="Historial" bind:this={scroller} bind:clientHeight={height} onscroll={() => { top = scroller?.scrollTop ?? 0 }} {onkeydown}>
  {#if !mac}
    <!-- Se apoya sobre el título y no empuja la grilla al empezar a elegir. -->
    {#if picked.size}
      <div class="selection surface" role="toolbar" aria-label="Capturas seleccionadas">
        <span class="t-strong count">{count}</span>
        {@render acts()}
        {@render drop()}
      </div>
  {/if}
  <div class={{ top: true, under: picked.size > 0 }}>
    <h1 class="t-title">Historial</h1>
    {#if history.tags.length}
      <Select label="Filtrar por etiqueta" value={history.tag} options={[{ value: '', label: 'Todas las etiquetas', icon: 'tag' }, ...history.tags.map(t => ({ value: t, label: t, icon: 'tag' as const }))]} onchange={t => history.filter(t)} />
    {/if}
    {#if items.length || filtered}{@render more()}{/if}
  </div>
  {/if}

  {#if !app.settings.history.enabled}
    <div class="alert">
      <InfoBar title="El historial está apagado" message="Las capturas nuevas no se guardan acá.">
        {#snippet action()}<Button onclick={() => app.change({ history: { enabled: true } })}>Activar</Button>{/snippet}
      </InfoBar>
    </div>
  {/if}
  {#if history.error}
    <div class="alert">
      <InfoBar kind="error" title="No se pudo leer el historial" message={history.error}>
        {#snippet action()}<Button onclick={() => history.retry()}>Reintentar</Button>{/snippet}
      </InfoBar>
    </div>
  {/if}
  {#if filtered && items.length}
    <p class="t-secondary results" role="status">
      {history.done ? (items.length === 1 ? '1 captura' : `${items.length} capturas`) : `Más de ${items.length} capturas`}{history.text.trim() ? ` con «${history.text.trim()}»` : ''}{history.tag ? ` en ${history.tag}` : ''}
    </p>
  {/if}

  <!-- El ancho se mide acá: la barra de desplazamiento puede aparecer después. -->
  <div class="grid" bind:this={list} bind:clientWidth={width} style:height="{grid.height}px" role="grid" aria-label="Capturas" aria-multiselectable="true" aria-rowcount={grid.rows.length} hidden={!items.length}>
    {#each shown as row (row.key)}
      {#if row.kind === 'head'}
        <h2 class="t-strong day" style:top="{row.top}px" style:height="{row.height}px">{row.label}</h2>
      {:else}
        <div class="row" role="row" style:top="{row.top}px" style:height="{row.height - GAP}px" style:--card-w="{grid.card}px">
          {#each row.items as item, i (item.id)}
            {const index = $derived(row.first + i)}
            <HistoryCard
              {item} {index} selected={picked.has(item.id)} selecting={picked.size > 0} focusable={index === current} open={session.id === item.id}
              onpress={e => press(e, item, index)} oncheck={shift => check(item, index, shift)} onmenu={at => openMenu(item, at, index)}
            />
          {/each}
        </div>
      {/if}
    {/each}
  </div>

  {#if !history.ready}
    <div class="wait"><ProgressBar label="Cargando el historial" /></div>
  {:else if !items.length && !history.error}
    {#if filtered}
      <EmptyState icon="search" title="No hay capturas que coincidan" text="La búsqueda mira el título de la ventana, el programa, las etiquetas y el texto leído de cada imagen.">
        {#snippet action()}<Button onclick={() => { history.clearFilters() }}>Quitar el filtro</Button>{/snippet}
      </EmptyState>
    {:else}
      <EmptyState icon="history" title="Todavía no hay capturas" text="Las que hagas quedan acá, listas para volver a editarlas, copiarlas o compartirlas.">
        {#snippet action()}<Button variant="accent" icon="region" onclick={() => shoot('region')}>Nueva captura</Button>{/snippet}
      </EmptyState>
    {/if}
  {/if}
</section>

{#if menu}
  {const { item, at } = $derived(menu)}
  {#key item.id}
    <Menu open label="Acciones de la captura" {at} onclose={() => { if (menu?.item === item) menu = null }}>
      <MenuItem icon="edit" label="Abrir en el editor" onclick={() => void session.open(item.id)} />
      <MenuItem icon="copy" label="Copiar la imagen" onclick={() => void run(item.id, 'copy')} />
      {#if item.hasText}<MenuItem icon="text-scan" label="Copiar el texto" onclick={() => void copyFound(item.id)} />{/if}
      <MenuItem icon="save-as" label="Guardar como" onclick={() => void run(item.id, 'save-as')} />
      {#if item.path}{const path = $derived(item.path)}<MenuItem icon="folder" label={mac ? 'Mostrar en el Finder' : 'Mostrar en carpeta'} onclick={() => void showFile(path)} />{/if}
      <MenuItem icon="pin" label="Fijar en la pantalla" onclick={() => void run(item.id, 'pin')} />
      <MenuSeparator />
      {#if item.url}
        {const url = $derived(item.url)}
        <MenuItem icon="link" label="Copiar el enlace" onclick={() => void copyText(url, 'Enlace copiado')} />
        <MenuItem icon="external" label="Abrir el enlace" onclick={() => void openLink(url)} />
      {:else}
        <MenuItem icon="upload" label="Subir y copiar enlace" onclick={() => void run(item.id, 'upload')} />
      {/if}
      {#each item.removals as r}
        <MenuItem icon="external" label="Abrir el enlace de borrado" detail={item.removals.length > 1 ? `De ${r.url}` : 'Para quitarla del servicio'} onclick={() => void openLink(r.deleteUrl)} />
      {/each}
      <MenuSeparator />
      <MenuItem icon="tag" label="Etiquetas" onclick={() => { tagging = [item] }} />
      <MenuItem icon="delete" label="Eliminar" shortcut={mac ? 'Backspace' : 'Delete'} danger onclick={() => { removing = [item.id] }} />
    </Menu>
  {/key}
{/if}

{#if tagging}<TagDialog items={tagging} onclose={() => { tagging = null }} />{/if}

<Dialog
  open={removing !== null} title={removing?.length === 1 ? '¿Eliminar esta captura?' : `¿Eliminar ${removing?.length ?? 0} capturas?`} onclose={() => { removing = null }}
  primary={{ label: 'Eliminar', danger: true, onclick: () => removing ? remove(removing) : undefined }}
>
  <p>Se borra del historial y no se puede recuperar. Los archivos que hayas guardado en tus carpetas y lo que esté subido a internet no se tocan.</p>
</Dialog>
<Dialog bind:open={clearing} title="¿Vaciar el historial?" primary={{ label: 'Vaciar', danger: true, onclick: clear }}>
  <p>Se borran todas las capturas del historial, con sus etiquetas y sus enlaces de borrado, y no se pueden recuperar. Los archivos que hayas guardado en tus carpetas y lo que esté subido a internet no se tocan.</p>
</Dialog>

<style>
  .choice { display: contents; }
  .page { position: relative; height: 100%; overflow: hidden auto; scrollbar-gutter: stable; padding: var(--page-top, 24px) var(--page-x, 36px) 32px; scroll-padding-block-start: var(--page-under, 0px); margin-inline-end: 2px; }
  .top { display: flex; align-items: center; gap: var(--space-2); min-height: 44px; margin-block: -4px var(--space-4); }
  h1 { flex: 1; }
  .alert { margin-bottom: var(--space-3); }
  .results { margin-bottom: var(--space-1); }
  .selection { position: sticky; z-index: 3; top: 0; display: flex; align-items: center; gap: 2px; height: 44px; padding: 0 6px 0 14px; margin-block: -4px -40px; }
  .under { visibility: hidden; }
  .count { flex: 1; white-space: nowrap; }
  .grid { position: relative; }
  .grid[hidden] { display: none; }
  .day { position: absolute; inset-inline: 0; display: flex; align-items: center; padding-top: 4px; }
  .row { position: absolute; inset-inline: 0; display: flex; gap: 8px; }
  .wait { width: 220px; margin: 80px auto; }
  @media (width < 700px) { .page { padding: var(--page-top, 20px) 20px 28px; } }
</style>
