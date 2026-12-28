<script lang="ts">
  import ColorEditor from './ColorEditor.svelte'
  import Flyout from './Flyout.svelte'
  import Icon from '../Icon.svelte'
  import { palette, parseHex, readableOn } from '../color'
  import { useField } from '../field'
  import { nextIndex } from '../roving'
  import { tooltip } from '../tooltip'

  let {
    value = $bindable(), colors = palette, label, custom = true, columns = 0, onchange
  }: {
    /** #rrggbb */
    value: string
    colors?: readonly { value: string; name: string }[]; label?: string
    /** Permite elegir cualquier otro color. */
    custom?: boolean
    /** Fija el ancho en columnas; 0 = una sola tira. */
    columns?: number
    onchange?: (value: string) => void
  } = $props()

  const field = useField()
  const now = $derived(parseHex(value) ?? value.toLowerCase())
  const index = $derived(colors.findIndex(c => c.value.toLowerCase() === now))
  const other = $derived(index < 0)
  const pick = (color: string): void => { if (color !== now) { value = color; onchange?.(color) } }
  /** Elegir a propósito el color que ya se muestra también cuenta: con varios objetos, puede ser solo el del primero. */
  const click = (color: string): void => { if (color === now) onchange?.(color); else pick(color) }
  function onkeydown(e: KeyboardEvent & { currentTarget: HTMLElement }): void {
    const radios = e.currentTarget.querySelectorAll<HTMLElement>('[role=radio]')
    const at = [...radios].indexOf(document.activeElement as HTMLElement)
    const to = at < 0 || e.ctrlKey || e.altKey || e.metaKey ? -1 : nextIndex(e.key, at, colors.length, columns)
    if (to < 0) return
    e.preventDefault(); e.stopPropagation()
    pick(colors[to]!.value)
    radios[to]?.focus()
  }
</script>

<div class={{ swatches: true, grid: columns > 0 }} style:--cols={columns || undefined}>
  <div class="set" role="radiogroup" tabindex={-1} aria-label={label ?? (field ? undefined : 'Color')} aria-labelledby={label ? undefined : field?.labelId} {onkeydown}>
    {#each colors as c, i (c.value)}
      <button
        type="button" class="sw" role="radio" aria-checked={i === index} aria-label={c.name} tabindex={i === Math.max(index, 0) ? 0 : -1}
        style:--c={c.value} style:--ink={readableOn(c.value)} onclick={() => click(c.value.toLowerCase())} {@attach tooltip({ text: c.name })}
      >{#if i === index}<Icon name="check" />{/if}</button>
    {/each}
  </div>
  {#if custom}
    <span data-own-focus>
      <Flyout label="Otro color">
        {#snippet trigger(props)}
          <button type="button" class={{ sw: true, any: !other }} style:--c={now} style:--ink={readableOn(now)} aria-label={other ? `Otro color, ${now}` : 'Otro color'} {...props} {@attach tooltip({ text: 'Otro color' })}>
            <Icon name={other ? 'check' : 'plus'} />
          </button>
        {/snippet}
        <ColorEditor value={now} onchange={pick} />
      </Flyout>
    </span>
  {/if}
</div>

<style>
  .swatches, .set { display: inline-flex; align-items: center; gap: 6px; }
  .grid { display: inline-grid; grid-template-columns: repeat(var(--cols), 24px); }
  .grid .set { display: contents; }
  .sw {
    display: grid; place-items: center; width: 24px; height: 24px; border-radius: 50%; background: var(--c); color: var(--ink); --icon: 12px;
    /* Dos anillos finos: el color se distingue del fondo aunque sea blanco o negro. */
    box-shadow: inset 0 0 0 1px rgb(0 0 0 / .28), inset 0 0 0 2px rgb(255 255 255 / .28); transition: scale var(--dur-faster); forced-color-adjust: none;
  }
  .sw:hover { scale: 1.12; }
  .sw[aria-checked=true] { outline: 2px solid var(--text-1); outline-offset: 1px; }
  .any { background: var(--control); color: var(--text-1); box-shadow: inset 0 0 0 1px var(--stroke-strong); }
</style>
