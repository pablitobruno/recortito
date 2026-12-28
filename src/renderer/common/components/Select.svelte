<script lang="ts" module>
  import type { IconRole } from '../icons'
  export interface Option<V extends string | number = string> { value: V; label: string; icon?: IconRole; /** Segunda línea dentro de la lista. */ detail?: string; disabled?: boolean }
</script>

<script lang="ts" generics="V extends string | number">
  import Icon from '../Icon.svelte'
  import { useField } from '../field'
  import { tooltip as tip } from '../tooltip'

  let {
    value = $bindable(), options, onchange, label, disabled = false, subtle = false, tooltip
  }: {
    value: V; options: readonly Option<V>[]; onchange?: (value: V) => void
    /** Nombre accesible. Dentro de SettingsCard no hace falta. */
    label?: string
    disabled?: boolean
    /** Sin fondo, para barras de herramientas. */
    subtle?: boolean; tooltip?: string
  } = $props()

  const field = useField()
  const current = $derived(options.find(o => o.value === value))
  // Los valores de <option> son texto: se elige por posición para no perder el tipo.
  const pick = (e: Event & { currentTarget: HTMLSelectElement }): void => {
    const option = options[e.currentTarget.selectedIndex]
    if (option) { value = option.value; onchange?.(option.value) }
  }
</script>

<!-- <select> con apariencia propia: teclado, búsqueda al escribir y lectores de pantalla los resuelve Chromium. -->
<select
  class={{ select: true, subtle }} {disabled} aria-label={label} aria-labelledby={label ? undefined : field?.labelId} aria-describedby={field?.descriptionId} onchange={pick}
  onkeydown={e => { if (e.currentTarget.matches(':open')) e.stopPropagation() }} {@attach tip(tooltip ? { text: tooltip } : null)}
>
  <button>
    {#if current?.icon}<Icon name={current.icon} />{/if}
    <span class="value">{current?.label ?? ''}</span>
    <span class="chev"><Icon name="popup" /></span>
  </button>
  {#each options as o (o.value)}
    <option value={String(o.value)} selected={o.value === value} disabled={o.disabled}>
      {#if o.icon}<Icon name={o.icon} />{/if}
      <span class="label">{o.label}{#if o.detail}<span class="t-caption detail">{o.detail}</span>{/if}</span>
    </option>
  {/each}
</select>

<style>
  .select, .select::picker(select) { appearance: base-select; }
  .select {
    height: var(--tool-size, var(--control-h)); min-width: 0; max-width: 100%; padding: 0 var(--control-pad); border: 1px solid; border-color: var(--stroke-top) var(--stroke-side, var(--stroke)) var(--stroke-bottom);
    border-radius: var(--tool-radius, var(--button-radius, var(--radius-control))); background: var(--control); background-clip: padding-box; color: var(--text-1);
    transition: background-color var(--dur-faster); text-align: start;
  }
  .select::picker-icon { display: none; }
  .select > button { display: flex; align-items: center; gap: var(--space-2); width: 100%; height: 100%; }
  .select:hover { background-color: var(--control-hover); }
  .select:active { background-color: var(--control-pressed); }
  .subtle { background: transparent; border-color: transparent; }
  .subtle:hover { background-color: var(--subtle-hover); }
  .subtle:active { background-color: var(--subtle-pressed); }
  .select:disabled { color: var(--text-disabled); background-color: var(--control-disabled); }
  .value { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding-block: 2px; }
  .chev { display: inline-flex; --icon: 12px; margin-inline-start: var(--space-1); }

  .select::picker(select) {
    margin: var(--popup-gap, 4px) 0; padding: 4px 0; min-width: anchor-size(width); max-height: min(420px, 100vh - 16px); overflow-y: auto;
    font: var(--type-body); color: var(--text-1); background: var(--surface); backdrop-filter: var(--surface-blur);
    border: 1px solid var(--surface-stroke); border-radius: var(--radius-overlay); box-shadow: var(--surface-shadow);
  }
  option {
    position: relative; display: flex; align-items: center; gap: var(--space-2); min-height: calc(var(--menu-item-h) - 4px); margin: var(--menu-item-margin); padding: 4px 11px;
    border-radius: var(--radius-item); color: var(--text-1); background: transparent; font-weight: inherit;
  }
  option::checkmark { display: none; }
  option:checked { background: var(--selected); color: var(--selected-text, var(--text-1)); }
  option:checked::before { content: ''; position: absolute; left: 0; top: calc(50% - 8px); width: var(--nav-indicator); height: 16px; border-radius: 2px; background: var(--accent-fill); }
  option:is(:hover, :focus-visible):not(:disabled) { background: var(--menu-hover); color: var(--menu-hover-text); }
  option:focus-visible { outline: var(--menu-ring) solid var(--focus-outer) !important; outline-offset: -2px !important; box-shadow: none !important; }
  option:disabled { color: var(--text-disabled); }
  .label { white-space: nowrap; }
  .detail { display: block; }
  option:is(:hover, :focus-visible) .detail { color: var(--menu-hover-text-2); }
  @media (forced-colors: active) {
    .select, .select::picker(select), option { forced-color-adjust: none; }
    /* Elegida y enfocada no pueden verse iguales. */
    option:checked:not(:hover, :focus-visible) { background: transparent; color: CanvasText; outline: 1px solid CanvasText; outline-offset: -1px; }
  }
</style>
