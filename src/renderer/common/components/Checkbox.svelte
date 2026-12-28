<script lang="ts">
  import type { Snippet } from 'svelte'
  import Icon from '../Icon.svelte'

  let {
    checked = $bindable(false), onchange, label, description, disabled = false, children
  }: { checked?: boolean; onchange?: (on: boolean) => void; label?: string; description?: string; disabled?: boolean; children?: Snippet } = $props()
  const uid = $props.id()
</script>

<label class={{ check: true, off: disabled }}>
  <span class="box">
    <input type="checkbox" bind:checked {disabled} aria-describedby={description ? `${uid}-d` : undefined} onchange={() => onchange?.(checked)} />
    <span class="mark"><Icon name="check" /></span>
  </span>
  <span class="text">
    {#if children}{@render children()}{:else}{label}{/if}
    {#if description}<span class="t-caption desc" id="{uid}-d">{description}</span>{/if}
  </span>
</label>

<style>
  .check { display: inline-flex; align-items: flex-start; gap: var(--space-2); padding: calc((var(--control-h) - var(--check-size)) / 2) 0; }
  .box { position: relative; flex: none; width: var(--check-size); height: var(--check-size); }
  input {
    appearance: none; display: block; width: 100%; height: 100%; border-radius: var(--check-radius);
    border: 1px solid var(--stroke-strong); background: var(--control-alt); transition: background-color var(--dur-faster);
  }
  .check:hover input:enabled { background-color: var(--control-alt-hover); }
  input:checked, .check:hover input:enabled:checked { background-color: var(--accent-fill); border-color: transparent; }
  .check:hover input:enabled:checked { background-color: var(--accent-fill-hover); }
  .check:active input:enabled:checked { background-color: var(--accent-fill-pressed); }
  .mark { position: absolute; inset: 0; display: grid; place-items: center; color: var(--on-accent); opacity: 0; pointer-events: none; --icon: calc(var(--check-size) - 6px); }
  input:checked + .mark { opacity: 1; }
  .text { min-width: 0; padding-top: calc((var(--check-size) - 20px) / 2); }
  .desc { display: block; }
  .off { color: var(--text-disabled); }
  .off .desc { color: inherit; }
  .off input { opacity: .5; }
  @media (forced-colors: active) { input, .mark { forced-color-adjust: none; } .off input { opacity: 1; border-color: GrayText; } }
</style>
