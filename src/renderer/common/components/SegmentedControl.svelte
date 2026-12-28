<script lang="ts" module>
  import type { IconRole } from '../icons'
  export interface Segment<V extends string | number = string> { value: V; label: string; icon?: IconRole; disabled?: boolean }
</script>

<script lang="ts" generics="V extends string | number">
  import Icon from '../Icon.svelte'
  import { nextIndex } from '../roving'
  import { useField } from '../field'
  import { tooltip } from '../tooltip'

  let {
    value = $bindable(), options, label, iconOnly = false, onchange
  }: { value: V; options: readonly Segment<V>[]; label?: string; /** Solo íconos: el texto pasa al globo de ayuda. */ iconOnly?: boolean; onchange?: (value: V) => void } = $props()

  const field = useField()
  const enabled = $derived(options.filter(o => !o.disabled))
  const stop = $derived(enabled.some(o => o.value === value) ? value : enabled[0]?.value)
  const choose = (next: V): void => { if (next !== value) { value = next; onchange?.(next) } }
  function onkeydown(e: KeyboardEvent & { currentTarget: HTMLElement }): void {
    const to = enabled[nextIndex(e.key, enabled.findIndex(o => o.value === stop), enabled.length)]
    if (!to || e.ctrlKey || e.altKey || e.metaKey) return
    e.preventDefault(); e.stopPropagation()
    choose(to.value)
    e.currentTarget.querySelectorAll<HTMLElement>('[role=radio]')[options.indexOf(to)]?.focus()
  }
</script>

<div class="seg" role="radiogroup" tabindex={-1} aria-label={label} aria-labelledby={label ? undefined : field?.labelId} aria-describedby={field?.descriptionId} {onkeydown}>
  {#each options as o (o.value)}
    <button
      type="button" role="radio" aria-checked={o.value === value} aria-label={iconOnly ? o.label : undefined} tabindex={o.value === stop ? 0 : -1} disabled={o.disabled}
      onclick={() => choose(o.value)} {@attach tooltip(iconOnly ? { text: o.label } : null)}
    >
      {#if o.icon}<Icon name={o.icon} />{/if}{#if !iconOnly || !o.icon}{o.label}{/if}
    </button>
  {/each}
</div>

<style>
  .seg { display: inline-flex; flex: none; height: var(--control-h); padding: var(--segment-pad); border: 1px solid var(--segment-stroke); border-radius: var(--segment-radius); background: var(--segment-bg); background-clip: border-box; }
  button {
    position: relative; flex: 1 0 auto; display: inline-flex; align-items: center; justify-content: center; gap: var(--space-2); min-width: 32px; padding: 0 var(--control-pad); height: 100%;
    border-radius: calc(var(--segment-radius) - var(--segment-pad)); color: var(--text-1); white-space: nowrap; transition: background-color var(--dur-faster);
  }
  button:hover:not([aria-checked=true], :disabled) { background: var(--subtle-hover); }
  button:active { color: var(--text-2); }
  button[aria-checked=true] { margin: -1px; height: calc(100% + 2px); background: var(--segment-on); border: 1px solid var(--segment-on-stroke); box-shadow: var(--segment-shadow); color: var(--segment-on-text, var(--text-1)); }
  button[aria-checked=true]::after { content: ''; position: absolute; bottom: 0; left: calc(50% - 8px); width: 16px; height: var(--segment-indicator); border-radius: 2px; background: var(--accent-fill); }
  button:disabled { color: var(--text-disabled); }
  @media (forced-colors: active) { .seg, button { forced-color-adjust: none; } }
</style>
