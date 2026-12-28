<script lang="ts">
  import type { Tool } from '../../shared/doc'
  import { ColorSwatches, Flyout, SegmentedControl, Slider, Toggle, tooltip } from '../common'
  import type { Stage } from '../editor/stage'
  import { defaultStyle, ranges, type Style } from '../editor/style'
  import { redactModes, toolInfo } from '../editor/tools'
  import { lite } from './lite.svelte'

  let { stage, tool }: { stage: Stage | null; tool: Tool } = $props()
  let style = $state.raw<Style>(defaultStyle(lite.settings?.editor))
  let kind = $state<Tool>('select')
  $effect(() => {
    if (!stage) return
    const s = stage, refresh = (): void => { style = s.style; const [one, more] = s.selection; kind = one && !more ? one.t : s.tool }
    refresh()
    const off = [s.on('style', refresh), s.on('selection', refresh), s.on('tool', refresh)]
    return () => { for (const f of off) f() }
  })
  const options = $derived(kind === 'select' ? ['color', 'width'] as const : toolInfo(kind).options)
  const has = (o: keyof Style): boolean => (options as readonly string[]).includes(o)
  const set = (patch: Partial<Style>): void => stage?.setStyle(patch)
  const px = (v: number): string => `${Math.round(v)} px`
  const fills = [{ value: 'none', label: 'Sin relleno' }, { value: 'tint', label: 'Suave' }, { value: 'solid', label: 'Lleno' }] as const
  const modes = redactModes.map(m => ({ value: m.id, label: m.label }))
  const title = $derived(tool === 'redact' || kind === 'redact' ? 'Modo y color' : has('size') ? 'Color y tamaño' : 'Color y grosor')
</script>

<Flyout label={title} placement="bottom">
  {#snippet trigger(props)}
    <button type="button" class="dot" aria-label={title} disabled={!stage || lite.busy !== null} style:--c={style.color} {...props} {@attach tooltip({ text: title })}><span></span></button>
  {/snippet}
  <div class="panel">
    {#if has('redact')}
      <SegmentedControl label="Modo" options={modes} value={style.redact} onchange={redact => set({ redact })} />
      <p class="t-caption">{redactModes.find(m => m.id === style.redact)!.hint}</p>
    {/if}
    {#if has('color') && !(has('redact') && style.redact !== 'solid')}
      <ColorSwatches label="Color" columns={6} value={style.color} onchange={color => set({ color })} />
    {/if}
    {#if has('width')}
      <label class="row"><span>Grosor</span><Slider label="Grosor" min={ranges.width[0]} max={ranges.width[1]} value={style.width} format={px} oninput={width => set({ width })} /></label>
    {/if}
    {#if has('size')}
      <label class="row"><span>Tamaño</span><Slider label="Tamaño" min={ranges.size[0]} max={ranges.size[1]} value={style.size} format={px} oninput={size => set({ size })} /></label>
    {/if}
    {#if has('strength') && style.redact !== 'solid'}
      <label class="row"><span>Intensidad</span><Slider label="Intensidad" min={ranges.strength[0]} max={ranges.strength[1]} value={style.strength} format={v => String(Math.round(v))} oninput={strength => set({ strength })} /></label>
    {/if}
    {#if has('fill')}<SegmentedControl label="Relleno" options={fills} value={style.fill} onchange={fill => set({ fill })} />{/if}
    {#if has('bold')}<div class="row"><span>Negrita</span><Toggle label="Negrita" showText={false} checked={style.bold} onchange={bold => set({ bold })} /></div>{/if}
    {#if has('background')}<div class="row"><span>Fondo</span><Toggle label="Fondo" showText={false} checked={style.background} onchange={background => set({ background })} /></div>{/if}
  </div>
</Flyout>

<style>
  .dot { display: grid; place-items: center; flex: none; width: var(--tool-size); height: var(--tool-size); border-radius: var(--tool-radius); transition: background-color var(--dur-faster); }
  .dot:hover { background: var(--subtle-hover); }
  .dot:active { background: var(--subtle-pressed); }
  .dot span { width: 18px; height: 18px; border-radius: 50%; background: var(--c); box-shadow: inset 0 0 0 1px rgb(0 0 0 / .28), inset 0 0 0 2px rgb(255 255 255 / .28); forced-color-adjust: none; }
  .dot:disabled { opacity: .4; }
  .panel { display: flex; flex-direction: column; gap: var(--space-3); min-width: 232px; }
  .row { display: flex; align-items: center; justify-content: space-between; gap: var(--space-4); min-height: var(--control-h); }
  p { max-width: 260px; }
</style>
