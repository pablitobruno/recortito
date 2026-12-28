<script lang="ts">
  import { Button, ColorSwatches, Flyout, IconButton, Menu, MenuItem, MenuSeparator, SegmentedControl, Select, Slider, Toolbar, ToolbarSeparator, dimensions, type IconRole } from '../../common'
  import type { StampKind } from '../../../shared/doc'
  import { ranges, type Style } from '../../editor/style'
  import { fonts } from '../../editor/text'
  import { objectLabel, redactModes, stampKinds } from '../../editor/tools'
  import Resize from './Resize.svelte'
  import { modeName } from '../lib/modes'
  import { isMac } from '../lib/chrome.svelte'
  import { session } from '../lib/session.svelte'
  import { iconOf, optionsFor } from '../lib/tools'

  let { width }: { width: number } = $props()
  const mac = isMac()

  /** Con menos lugar la barra ocupa siempre dos filas: si creciera sola, la imagen saltaría al cambiar de herramienta. */
  const ONE_ROW = 900
  const WIDE = 1240

  const has = $derived(optionsFor(session.tool, session.selection, session.style))
  const style = $derived(session.style)
  const many = $derived(session.selection.length)
  const one = $derived(new Set(session.selection.map(o => o.t)).size === 1 ? session.selection[0] : undefined)
  const what = $derived(many > 1 ? `${many} ${one ? `objetos: ${objectLabel(one.t).toLowerCase()}` : 'objetos'}` : one ? objectLabel(one.t) : objectLabel(session.tool))
  const set = (patch: Partial<Style>): void => session.stage?.setStyle(patch)
  const px = (v: number): string => `${Math.round(v)} px`
  const within = ([min, max]: readonly [number, number], v: number): number => Math.min(max, Math.max(min, Math.round(v)))
  const full = $derived(session.full)
  const hint = $derived(has.has('redact') ? redactModes.find(m => m.id === style.redact) : undefined)
  const fills: { value: Style['fill']; label: string }[] = [{ value: 'none', label: 'Sin relleno' }, { value: 'tint', label: 'Relleno suave' }, { value: 'solid', label: 'Relleno sólido' }]
  const stampIcons: Partial<Record<StampKind, IconRole>> = { check: 'check', cross: 'close', warning: 'warning', question: 'info', cursor: 'cursor' }
</script>

{#snippet field(label: string, value: number, range: readonly [number, number], change: (v: number) => void)}
  <span class="field"><span class="t-caption" aria-hidden="true">{label}</span><Slider {label} value={within(range, value)} min={range[0]} max={range[1]} width={width < 560 ? 64 : 96} format={px} oninput={change} /></span>
{/snippet}

<Toolbar label="Propiedades" class={width < ONE_ROW ? 'propertybar double' : 'propertybar'}>
  {#if session.crop}
    {const c = $derived(session.crop)}
    <span class="name t-strong">Recorte</span>
    <span class="t-secondary num">{dimensions(Math.round(c.w), Math.round(c.h))} px</span>
    <ToolbarSeparator />
    <Button variant="accent" icon="check" shortcut="Return" onclick={() => session.stage?.confirmCrop()}>Aplicar</Button>
    <Button shortcut="Escape" onclick={() => session.stage?.cancelCrop()}>Cancelar</Button>
    <Button variant="subtle" icon="fit" onclick={() => session.stage?.resetCrop()}>Imagen completa</Button>
  {:else}
    {#if many || session.tool !== 'select'}
      <span class="name"><span class="t-strong">{what}</span></span>
      <ToolbarSeparator />
      {#if has.has('redact')}<SegmentedControl label="Forma de ocultar" value={style.redact} options={redactModes.map(m => ({ value: m.id, label: m.label }))} onchange={redact => set({ redact })} />{/if}
      {#if has.has('stamp')}<Select subtle label="Sello" value={style.stamp} options={stampKinds.map(k => ({ value: k.id, label: k.label, icon: stampIcons[k.id] ?? 'stamp' }))} onchange={stamp => set({ stamp })} />{/if}
      {#if has.has('color')}
        {#if width >= WIDE}<ColorSwatches value={style.color} onchange={color => set({ color })} />
        {:else}
          <Flyout label="Color">
            {#snippet trigger(props)}<Button {...props} variant="subtle" chevron tooltip="Color"><span class="color" style:background={style.color}></span>Color</Button>{/snippet}
            <ColorSwatches value={style.color} onchange={color => set({ color })} />
          </Flyout>
        {/if}
      {/if}
      {#if has.has('width')}{@render field('Grosor', style.width, ranges.width, v => set({ width: v }))}{/if}
      {#if has.has('size')}{@render field('Tamaño', style.size, ranges.size, v => set({ size: v }))}{/if}
      {#if has.has('strength')}{@render field('Intensidad', style.strength, ranges.strength, v => set({ strength: v }))}{/if}
      {#if has.has('fill')}
        {#if width >= WIDE}<SegmentedControl label="Relleno" value={style.fill} options={fills} onchange={fill => set({ fill })} />
        {:else}<Select subtle label="Relleno" value={style.fill} options={fills} onchange={fill => set({ fill })} />{/if}
      {/if}
      {#if has.has('font')}<Select subtle label="Letra" value={style.font} options={fonts.map(f => ({ value: f.css, label: f.label }))} onchange={font => set({ font })} />{/if}
      {#if has.has('bold')}<Button variant="subtle" pressed={style.bold} onclick={() => set({ bold: !style.bold })}>Negrita</Button>{/if}
      {#if has.has('background')}<Button variant="subtle" pressed={style.background} onclick={() => set({ background: !style.background })}>Fondo</Button>{/if}
      {#if hint && hint.id !== 'solid'}
        {#if width >= WIDE}<span class="t-caption hint">{hint.hint}</span>
        {:else}
          <Flyout label="Cuánto protege">
            {#snippet trigger(props)}<IconButton {...props} icon="warning" label="Cuánto protege" />{/snippet}
            <p class="hint">{hint.hint}</p>
          </Flyout>
        {/if}
      {/if}
    {:else if mac}
      <!-- El nombre de la captura es el título de la ventana. -->
      <span class="t-secondary ellipsis">Elegí una herramienta, o un objeto para cambiarlo</span>
    {:else if full}
      <span class="title ellipsis">{full.meta.title || full.meta.app || modeName(full.meta.mode)}</span>
    {/if}
    {#if many}
      <ToolbarSeparator />
      <Menu label="Duplicar y ordenar">
        {#snippet trigger(props)}<IconButton {...props} icon="more" label="Duplicar y ordenar" />{/snippet}
        <MenuItem icon="copy" label="Duplicar" shortcut="CommandOrControl+D" onclick={() => session.stage?.duplicate()} />
        <MenuSeparator />
        <MenuItem label="Traer al frente" shortcut="CommandOrControl+PageUp" onclick={() => session.stage?.reorder('front')} />
        <MenuItem label="Subir un lugar" shortcut="PageUp" onclick={() => session.stage?.reorder('forward')} />
        <MenuItem label="Bajar un lugar" shortcut="PageDown" onclick={() => session.stage?.reorder('backward')} />
        <MenuItem label="Enviar al fondo" shortcut="CommandOrControl+PageDown" onclick={() => session.stage?.reorder('back')} />
      </Menu>
      <IconButton icon="delete" label="Eliminar" shortcut={mac ? 'Backspace' : 'Delete'} onclick={() => session.stage?.remove()} />
    {/if}
    <span class="gap"></span>
    <span class="image">
      <IconButton icon="rotate-left" label="Girar a la izquierda" onclick={() => session.stage?.rotate(-1)} />
      <IconButton icon="rotate-right" label="Girar a la derecha" onclick={() => session.stage?.rotate(1)} />
      <Resize />
      {#if width >= 640}<Button variant="subtle" icon="text-scan" pressed={session.panel} onclick={() => { session.panel = !session.panel }}>Texto</Button>
      {:else}<IconButton icon="text-scan" label="Leer el texto" pressed={session.panel} onclick={() => { session.panel = !session.panel }} />{/if}
    </span>
  {/if}
</Toolbar>

<style>
  :global(.propertybar.propertybar) { flex: none; flex-wrap: wrap; min-height: 44px; padding: 5px 8px 5px 14px; gap: 4px 6px; border-bottom: 1px solid var(--divider); }
  :global(.propertybar.double) { min-height: 84px; align-content: center; }
  
  .color { display: inline-block; width: 16px; height: 16px; margin-inline-end: var(--space-2); vertical-align: -3px; border-radius: 50%; box-shadow: inset 0 0 0 1px var(--stroke-strong); }
  .name { white-space: nowrap; }
  .num { font-variant-numeric: tabular-nums; }
  .title { flex: 0 1 auto; min-width: 0; }
  .field { display: inline-flex; align-items: center; gap: var(--space-2); }
  .hint { max-width: 34ch; }
  .gap { flex: 1; }
  .image { display: inline-flex; margin-inline-start: auto; align-items: center; gap: 2px; }
</style>
