<script lang="ts">
  import type { HTMLButtonAttributes } from 'svelte/elements'
  import { useField } from '../field'

  let {
    checked = $bindable(false), onchange, label, onText = 'Activado', offText = 'Desactivado', showText = true, ...rest
  }: Omit<HTMLButtonAttributes, 'onchange' | 'onclick' | 'type'> & {
    checked?: boolean; onchange?: (on: boolean) => void
    /** Nombre accesible. Dentro de SettingsCard no hace falta: lo toma del título. */
    label?: string
    onText?: string; offText?: string
    /** Estado escrito al lado (Windows); en macOS nunca se muestra. */
    showText?: boolean
  } = $props()

  const field = useField()
  const flip = (): void => { checked = !checked; onchange?.(checked) }
</script>

<button
  type="button" {...rest} class="row" role="switch" aria-checked={checked} aria-label={label}
  aria-labelledby={label ? undefined : field?.labelId} aria-describedby={field?.descriptionId} onclick={flip}
>
  {#if showText}<span class="state" aria-hidden="true">{checked ? onText : offText}</span>{/if}
  <span class="track"></span>
</button>

<style>
  .row { display: inline-flex; align-items: center; gap: var(--space-3); min-height: var(--control-h); border-radius: var(--radius-control); }
  .state { display: var(--toggle-text); }
  .track {
    --gap: calc((var(--toggle-h) - 2px - var(--toggle-knob)) / 2);
    position: relative; flex: none; width: var(--toggle-w); height: var(--toggle-h); border-radius: calc(var(--toggle-h) / 2);
    border: 1px solid var(--toggle-off-stroke); background: var(--toggle-off); background-clip: border-box; transition: background-color var(--dur-faster);
  }
  .track::after {
    content: ''; position: absolute; top: 50%; left: var(--gap); width: var(--toggle-knob-w, var(--toggle-knob)); height: var(--toggle-knob);
    translate: 0 -50%; border-radius: 99px; background: var(--toggle-dot); box-shadow: var(--toggle-dot-shadow);
    transition: left var(--dur-fast) var(--ease-in), width var(--dur-fast) var(--ease-in), height var(--dur-fast) var(--ease-in);
  }
  .row:hover:not(:disabled) .track::after { width: var(--toggle-knob-w, var(--toggle-knob-hover)); height: var(--toggle-knob-hover); left: calc(var(--gap) - (var(--toggle-knob-hover) - var(--toggle-knob)) / 2); }
  .row:active:not(:disabled) .track::after { width: var(--toggle-knob-press); }
  .row[aria-checked=true] .track { background: var(--accent-fill); border-color: transparent; }
  .row[aria-checked=true] .track::after { background: var(--toggle-dot-on); left: calc(100% - var(--gap) - var(--toggle-knob-w, var(--toggle-knob))); }
  .row[aria-checked=true]:hover:not(:disabled) .track::after { left: calc(100% - var(--gap) - var(--toggle-knob-w, var(--toggle-knob)) - (var(--toggle-knob-hover) - var(--toggle-knob)) / 2); }
  .row[aria-checked=true]:active:not(:disabled) .track::after { left: calc(100% - var(--gap) - var(--toggle-knob-press)); }
  .row:disabled { color: var(--text-disabled); }
  .row:disabled .track { opacity: .5; }
  @media (forced-colors: active) { .track { forced-color-adjust: none; } .row:disabled .track { opacity: 1; border-color: GrayText; } }
</style>
