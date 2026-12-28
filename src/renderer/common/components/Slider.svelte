<script lang="ts">
  import { useField } from '../field'

  let {
    value = $bindable(), min = 0, max = 100, step = 1, label, format, showValue = true, disabled = false, width = 160, oninput, onchange
  }: {
    value: number; min?: number; max?: number; step?: number; label?: string
    /** Texto del valor: `v => v + ' px'` */
    format?: (value: number) => string
    showValue?: boolean; disabled?: boolean; width?: number
    /** Mientras se arrastra. */
    oninput?: (value: number) => void
    /** Al soltar. */
    onchange?: (value: number) => void
  } = $props()

  const field = useField()
  const text = $derived(format ? format(value) : String(value))
  const part = $derived(max > min ? (value - min) / (max - min) : 0)
</script>

<span class={{ slider: true, disabled }}>
  <input
    type="range" {min} {max} {step} {disabled} bind:value style:width="{width}px" style:--part={part}
    aria-label={label} aria-labelledby={label ? undefined : field?.labelId} aria-describedby={field?.descriptionId} aria-valuetext={text}
    oninput={() => oninput?.(value)} onchange={() => onchange?.(value)}
  />
  {#if showValue}<span class="value" aria-hidden="true">{text}</span>{/if}
</span>

<style>
  .slider { display: inline-flex; align-items: center; gap: var(--space-3); height: var(--control-h); }
  input { appearance: none; min-width: 0; height: var(--control-h); background: none; border-radius: var(--radius-control); cursor: default; }
  input::-webkit-slider-runnable-track {
    /* El relleno termina en el centro del pulgar, que no llega hasta los bordes. */
    --at: calc(var(--slider-thumb) / 2 + var(--part) * (100% - var(--slider-thumb)));
    height: var(--slider-track); border-radius: 99px; background: linear-gradient(to right, var(--accent-fill) var(--at), var(--slider-rail) var(--at));
  }
  input::-webkit-slider-thumb {
    appearance: none; width: var(--slider-thumb); height: var(--slider-thumb); margin-top: calc((var(--slider-track) - var(--slider-thumb)) / 2);
    border: 5px solid var(--slider-knob); border-radius: 50%; background: linear-gradient(var(--slider-dot) 0 0), var(--slider-knob); box-shadow: 0 0 0 1px var(--slider-knob-stroke), 0 1px 2px rgb(0 0 0 / .12);
    transition: border-width var(--dur-fast) var(--ease-in);
  }
  input:enabled:hover::-webkit-slider-thumb { border-width: 4px; }
  input:enabled:active::-webkit-slider-thumb { border-width: 6px; }
  .value { min-width: 3.2em; color: var(--text-2); font-variant-numeric: tabular-nums; white-space: nowrap; }
  .disabled { --accent-fill: var(--text-disabled); --slider-dot: var(--slider-dot-off); --slider-rail: var(--control-off, var(--control-alt-hover)); }
  .disabled .value { color: var(--text-disabled); }
  @media (forced-colors: active) { input, input::-webkit-slider-runnable-track, input::-webkit-slider-thumb { forced-color-adjust: none; } }
</style>
