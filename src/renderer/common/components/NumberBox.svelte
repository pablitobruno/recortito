<script lang="ts">
  import type { Attachment } from 'svelte/attachments'
  import Icon from '../Icon.svelte'
  import { useField } from '../field'
  import { parseNumber } from '../number'

  let {
    value = $bindable(), min = -Infinity, max = Infinity, step = 1, unit, label, disabled = false, width = 112, onchange
  }: {
    value: number; min?: number; max?: number; step?: number
    /** «px», «%», «días» */
    unit?: string; label?: string; disabled?: boolean; width?: number
    /** Al confirmar: Enter, flechas, botones o al salir del campo. */
    onchange?: (value: number) => void
  } = $props()

  const field = useField()
  const show = (n: number): string => String(n).replace('.', ',')
  /** Lo que se está escribiendo; null cuando el campo refleja el valor. */
  let draft = $state<string | null>(null)

  function set(next: number): void {
    // Sin esto 0,1 + 0,2 deja una cola de decimales.
    const n = Math.min(max, Math.max(min, Number(next.toFixed(6))))
    draft = null
    if (n !== value) { value = n; onchange?.(n) }
  }
  function commit(): void {
    if (draft === null) return
    const n = parseNumber(draft)
    // Un texto que no es número se descarta y vuelve el valor anterior.
    if (n === null) draft = null
    else set(n)
  }
  const nudge = (by: number): void => { commit(); set(value + by * step) }
  function onkeydown(e: KeyboardEvent): void {
    const by = { ArrowUp: 1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[e.key]
    if (by) { e.preventDefault(); nudge(by) }
    // Sin esto, la misma tecla apretaría el botón que reciba el foco si el cambio abre un diálogo
    else if (e.key === 'Enter') { e.preventDefault(); commit() }
    else if (e.key === 'Escape' && draft !== null) { e.preventDefault(); draft = null }
  }
  const forget: Attachment<HTMLInputElement> = el => {
    const drop = (): void => { draft = null }
    el.addEventListener('layer-escape', drop)
    return () => el.removeEventListener('layer-escape', drop)
  }
</script>

<div class={{ num: true, disabled }} style:width="{width}px">
  <input
    class="no-ring" type="text" inputmode="decimal" role="spinbutton" autocomplete="off" {disabled} value={draft ?? show(value)}
    aria-label={label} aria-labelledby={label ? undefined : field?.labelId} aria-describedby={field?.descriptionId}
    aria-valuenow={value} aria-valuemin={Number.isFinite(min) ? min : undefined} aria-valuemax={Number.isFinite(max) ? max : undefined} aria-valuetext={unit ? `${show(value)} ${unit}` : undefined}
    oninput={e => { draft = e.currentTarget.value }} onblur={commit} {onkeydown} onfocus={e => e.currentTarget.select()} {@attach forget}
  />
  {#if unit}<span class="unit" aria-hidden="true">{unit}</span>{/if}
  <span class="spin">
    <button type="button" tabindex={-1} aria-hidden="true" disabled={disabled || value >= max} onclick={() => nudge(1)}><Icon name="chevron-up" /></button>
    <button type="button" tabindex={-1} aria-hidden="true" disabled={disabled || value <= min} onclick={() => nudge(-1)}><Icon name="chevron-down" /></button>
  </span>
</div>

<style>
  .num {
    display: inline-flex; align-items: center; height: var(--control-h); border: 1px solid var(--field-stroke); border-bottom-color: var(--field-bottom); border-radius: var(--radius-control);
    background: var(--field); background-clip: padding-box; color: var(--text-1); font-variant-numeric: tabular-nums;
  }
  .num:hover { background-color: var(--field-hover); }
  .num:focus-within { background-color: var(--field-active); border-color: var(--field-focus-stroke); border-bottom-color: var(--field-focus-bottom); box-shadow: var(--field-focus-shadow); }
  input { flex: 1; min-width: 0; width: 0; height: 100%; padding: 0 0 0 10px; border: 0; background: none; cursor: text; user-select: text; }
  .unit { color: var(--text-2); padding: 0 4px; }
  .spin { display: flex; height: 100%; padding: 2px; gap: 1px; }
  .spin button { display: grid; place-items: center; width: 22px; height: 100%; border-radius: calc(var(--radius-control) - 1px); color: var(--text-2); --icon: 12px; }
  .spin button:hover { background: var(--subtle-hover); }
  .spin button:active { background: var(--subtle-pressed); }
  .spin button:disabled { color: var(--text-disabled); background: none; }
  .disabled { color: var(--text-disabled); background-color: var(--control-disabled); }
  .disabled .unit { color: inherit; }
  @media (forced-colors: active) { .num { forced-color-adjust: none; } .disabled { border-color: GrayText; } }
</style>
