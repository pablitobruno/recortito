<script lang="ts">
  import type { Snippet } from 'svelte'
  import type { IconRole } from '../icons'
  import Icon from '../Icon.svelte'
  import { acceleratorText, ariaShortcut } from '../format'
  import { platform } from '../look'
  import { useMenu } from './menu'

  let {
    icon, label, detail, shortcut, checked, radio = false, danger = false, disabled = false, keepOpen = false, onclick, children
  }: {
    icon?: IconRole; label: string; detail?: string
    /** Solo se muestra; registrarlo es tarea de quien usa el menú. */
    shortcut?: string
    /** Si está definido, la opción lleva tilde. */
    checked?: boolean
    /** Una entre varias, en lugar de sí o no. */
    radio?: boolean
    danger?: boolean; disabled?: boolean; keepOpen?: boolean; onclick: () => void
    /** Reemplaza al texto visible; `label` sigue siendo el nombre. */
    children?: Snippet
  } = $props()

  const menu = useMenu()
  // Primero se cierra (y vuelve el foco) y después se actúa: la acción puede abrir un diálogo que toma el foco.
  const run = (): void => { if (!keepOpen) menu.close(); onclick() }
</script>

<button
  type="button" class={{ item: true, 'no-ring': true, danger }} role={checked === undefined ? 'menuitem' : radio ? 'menuitemradio' : 'menuitemcheckbox'} aria-checked={checked}
  aria-label={children ? label : undefined} aria-keyshortcuts={shortcut ? ariaShortcut(shortcut, platform()) : undefined}
  tabindex={-1} data-label={label} {disabled} onclick={run} onpointermove={e => { if (document.activeElement !== e.currentTarget) e.currentTarget.focus({ preventScroll: true }) }}
>
  {#if checked !== undefined}<span class="tick">{#if checked}<Icon name="check" />{/if}</span>{/if}
  {#if icon}<Icon name={icon} />{/if}
  <span class="text">{#if children}{@render children()}{:else}{label}{/if}{#if detail}<span class="t-caption sub">{detail}</span>{/if}</span>
  {#if shortcut}<span class="t-caption key" aria-hidden="true">{acceleratorText(shortcut, platform())}</span>{/if}
</button>

<style>
  .item {
    display: flex; align-items: center; gap: var(--space-3); width: calc(100% - 2 * var(--menu-inline, 4px)); min-height: var(--menu-item-h); margin: var(--menu-item-margin); padding: 2px 11px;
    border-radius: var(--radius-item); color: var(--text-1); text-align: start;
  }
  .item:focus { background: var(--menu-hover); color: var(--menu-hover-text); }
  .item:focus-visible { outline: var(--menu-ring) solid var(--focus-outer); outline-offset: -2px; }
  .item:active { background-color: var(--menu-hover); }
  .item:focus :is(.key, .sub) { color: var(--menu-hover-text-2); }
  .text { flex: 1; min-width: 0; white-space: nowrap; }
  .sub { display: block; }
  .key { padding-inline-start: var(--space-6); white-space: nowrap; }
  .tick { display: inline-flex; width: var(--icon); flex: none; }
  .danger { color: var(--critical); }
  .danger:focus { color: var(--menu-danger-hover-text); }
  .item:disabled, .item:disabled :is(.key, .sub) { color: var(--text-disabled); }
  @media (forced-colors: active) { .item { forced-color-adjust: none; } }
</style>
