<script lang="ts">
  import { untrack } from 'svelte'
  import TextBox from './TextBox.svelte'
  import { hexToRgb, hsvToRgb, parseHex, rgbToHex, rgbToHsv, type Hsv } from '../color'

  // Reemplaza al selector nativo: en Lite abriría una ventana del sistema detrás de la capa.
  let { value = $bindable(), onchange }: { /** #rrggbb */ value: string; onchange?: (value: string) => void } = $props()

  // El tono se guarda aparte: un gris no lo tiene y se perdería al pasar por hexadecimal.
  let hsv = $state.raw<Hsv>(untrack(() => rgbToHsv(hexToRgb(value))))
  let text = $state(untrack(() => value))
  let error = $state('')
  const hex = $derived(rgbToHex(hsvToRgb(hsv)))

  function set(next: Partial<Hsv>): void {
    hsv = { ...hsv, ...next }
    text = hex; error = ''
    if (hex !== value) { value = hex; onchange?.(hex) }
  }
  function typed(t: string): void {
    const parsed = parseHex(t)
    if (!parsed) return
    hsv = rgbToHsv(hexToRgb(parsed)); error = ''
    if (parsed !== value) { value = parsed; onchange?.(parsed) }
  }
  const check = (t: string): void => {
    const parsed = parseHex(t)
    if (parsed) text = parsed
    else error = 'Escribí un color como #1a73e8.'
  }

  const clamp = (n: number): number => Math.min(1, Math.max(0, n))
  function drag(e: PointerEvent & { currentTarget: HTMLElement }): void {
    if (e.type === 'pointerdown') e.currentTarget.setPointerCapture(e.pointerId)
    else if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
    const box = e.currentTarget.getBoundingClientRect()
    set({ s: clamp((e.clientX - box.left) / box.width), v: clamp(1 - (e.clientY - box.top) / box.height) })
  }
  function onkeydown(e: KeyboardEvent): void {
    const by = e.shiftKey ? 0.1 : 0.01
    const d = { ArrowLeft: [-by, 0], ArrowRight: [by, 0], ArrowUp: [0, by], ArrowDown: [0, -by] }[e.key]
    if (!d) return
    e.preventDefault()
    set({ s: clamp(hsv.s + d[0]!), v: clamp(hsv.v + d[1]!) })
  }
  const percent = (n: number): string => `${Math.round(n * 100)} %`
</script>

<div class="editor">
  <div
    class="field" role="slider" tabindex={0} aria-label="Saturación y brillo" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(hsv.s * 100)}
    aria-valuetext="Saturación {percent(hsv.s)}, brillo {percent(hsv.v)}" style:--hue={hsv.h} onpointerdown={drag} onpointermove={drag} {onkeydown}
  ><span class="dot" style:left={percent(hsv.s).replace(' ', '')} style:top={percent(1 - hsv.v).replace(' ', '')} style:background={hex}></span></div>
  <input class="hue" type="range" min={0} max={359} value={Math.round(hsv.h)} aria-label="Tono" oninput={e => set({ h: e.currentTarget.valueAsNumber })} />
  <div class="line"><span class="now" style:background={hex}></span><TextBox label="Color en hexadecimal" bind:value={text} oninput={typed} oncommit={check} {error} mono maxlength={7} /></div>
</div>

<style>
  .editor { display: flex; flex-direction: column; gap: var(--space-3); width: 232px; }
  .field {
    position: relative; height: 148px; border-radius: var(--radius-control); touch-action: none; cursor: crosshair; forced-color-adjust: none;
    background: linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent), hsl(var(--hue) 100% 50%);
  }
  .dot { position: absolute; width: 16px; height: 16px; translate: -50% -50%; border-radius: 50%; border: 2px solid #fff; box-shadow: 0 0 0 1px rgb(0 0 0 / .6); pointer-events: none; }
  .hue { appearance: none; width: 100%; height: 20px; border-radius: 10px; background: none; forced-color-adjust: none; }
  .hue::-webkit-slider-runnable-track { height: 12px; border-radius: 6px; background: linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00); }
  .hue::-webkit-slider-thumb { appearance: none; width: 20px; height: 20px; margin-top: -4px; border-radius: 50%; border: 3px solid #fff; background: transparent; box-shadow: 0 0 0 1px rgb(0 0 0 / .5), inset 0 0 0 1px rgb(0 0 0 / .4); }
  .line { display: flex; align-items: flex-start; gap: var(--space-2); }
  .now { flex: none; width: var(--control-h); height: var(--control-h); border-radius: var(--radius-control); box-shadow: inset 0 0 0 1px var(--stroke-strong); forced-color-adjust: none; }
</style>
