<script lang="ts" module>
  import type { HTMLButtonAttributes } from 'svelte/elements'
  import type { IconRole, IconSize } from '../icons'

  export type IconButtonProps = Omit<HTMLButtonAttributes, 'children' | 'aria-label'> & {
    icon: IconRole
    /** Nombre accesible y texto del globo de ayuda. */
    label: string
    shortcut?: string
    size?: IconSize
    /** Botón de dos estados o herramienta elegida. */
    pressed?: boolean
    chevron?: boolean
    el?: HTMLButtonElement
  }
</script>

<script lang="ts">
  import Icon from '../Icon.svelte'
  import { ariaShortcut } from '../format'
  import { platform } from '../look'
  import { tooltip } from '../tooltip'

  let { icon, label, shortcut, size = 16, pressed, chevron = false, type = 'button', class: cls, el = $bindable(), ...rest }: IconButtonProps = $props()
</script>

<button
  bind:this={el} {type} {...rest} class={['ib', cls, { on: pressed, wide: chevron }]} aria-label={label} aria-pressed={pressed}
  aria-keyshortcuts={shortcut ? ariaShortcut(shortcut, platform()) : undefined} {@attach tooltip({ text: label, shortcut })}
>
  <Icon name={icon} {size} />
  {#if chevron}<span class="chev"><Icon name="chevron-down" /></span>{/if}
</button>

<style>
  .ib {
    display: inline-flex; align-items: center; justify-content: center; flex: none; gap: 6px;
    width: var(--tool-size, var(--icon-button)); height: var(--tool-size, var(--icon-button)); border-radius: var(--tool-radius, var(--radius-control));
    color: var(--text-1); transition: background-color var(--dur-faster), color var(--dur-faster);
  }
  .wide { width: auto; padding: 0 var(--space-2); }
  .chev { display: inline-flex; --icon: 12px; }
  .ib:hover { background-color: var(--subtle-hover); }
  .ib:active { background-color: var(--subtle-pressed); color: var(--text-2); }
  .on { background-color: var(--tool-on); color: var(--tool-on-text); }
  .on:hover { background-color: var(--tool-on-hover); }
  .on:active { color: var(--tool-on-text); }
  .ib:disabled { color: var(--text-disabled); background: transparent; }
  @media (forced-colors: active) {
    .ib { forced-color-adjust: none; border: 1px solid transparent; }
    .ib:hover:not(:disabled) { border-color: Highlight; }
  }
</style>
