<script lang="ts" module>
  import type { Snippet } from 'svelte'
  import type { HTMLButtonAttributes } from 'svelte/elements'
  import type { IconRole } from '../icons'

  export type ButtonVariant = 'standard' | 'accent' | 'subtle' | 'danger'
  type Common = Omit<HTMLButtonAttributes, 'children' | 'aria-label'> & {
    variant?: ButtonVariant
    /** Flecha hacia abajo al final: el botón abre un menú. */
    chevron?: boolean
    /** Botón de dos estados. */
    pressed?: boolean
    /** Trabajando: muestra un giro y no acepta otro clic. */
    busy?: boolean
    tooltip?: string
    shortcut?: string
    el?: HTMLButtonElement
  }
  // Un botón sin texto visible tiene que traer su nombre.
  export type ButtonProps = Common & ({ children: Snippet; icon?: IconRole; label?: string } | { children?: undefined; icon: IconRole; label: string })
</script>

<script lang="ts">
  import Icon from '../Icon.svelte'
  import { ariaShortcut } from '../format'
  import { platform } from '../look'
  import { tooltip as tip } from '../tooltip'

  let {
    variant = 'standard', icon, label, children, chevron = false, pressed, busy = false, tooltip, shortcut,
    type = 'button', class: cls, onclick, el = $bindable(), ...rest
  }: ButtonProps = $props()

  const iconOnly = $derived(!children)
  const help = $derived(tooltip ?? (iconOnly ? label : undefined))
</script>

<button
  bind:this={el} {type} {...rest} class={['btn', variant, cls, { only: iconOnly, on: pressed }]}
  aria-label={label} aria-pressed={pressed} aria-busy={busy || undefined} aria-disabled={busy || undefined}
  aria-keyshortcuts={shortcut ? ariaShortcut(shortcut, platform()) : undefined}
  onclick={e => { if (!busy) onclick?.(e) }}
  {@attach tip(help ? { text: help, shortcut, describe: !iconOnly && help !== label } : null)}
>
  {#if busy}<span class="spin ui-busy" aria-hidden="true"></span>{:else if icon}<Icon name={icon} />{/if}
  {#if children}<span class="text">{@render children()}</span>{/if}
  {#if chevron}<span class="chev"><Icon name="chevron-down" /></span>{/if}
</button>

<style>
  .btn {
    display: inline-flex; align-items: center; justify-content: center; gap: var(--space-2); flex: none;
    height: var(--tool-size, var(--control-h)); min-width: var(--tool-size, var(--control-h)); padding: 0 var(--control-pad);
    border: 1px solid; border-color: var(--stroke-top) var(--stroke-side, var(--stroke)) var(--stroke-bottom); border-radius: var(--tool-radius, var(--button-radius, var(--radius-control)));
    background: var(--control); background-clip: padding-box; color: var(--text-1); white-space: nowrap;
    transition: background-color var(--dur-faster), color var(--dur-faster);
  }
  .btn:hover { background-color: var(--control-hover); }
  .btn:active { background-color: var(--control-pressed); color: var(--text-2); }

  .accent, .danger { background-clip: border-box; border-color: var(--accent-stroke) var(--accent-stroke) var(--accent-stroke-bottom); }
  .accent { background-color: var(--accent-fill); color: var(--on-accent); }
  .accent:hover { background-color: var(--accent-fill-hover); }
  .accent:active { background-color: var(--accent-fill-pressed); color: var(--on-accent); }
  .danger { background-color: var(--critical-fill); color: var(--on-critical); }
  .danger:hover { background-color: color-mix(in srgb, var(--critical-fill) 90%, transparent); }
  .danger:active { background-color: color-mix(in srgb, var(--critical-fill) 80%, transparent); color: var(--on-critical); }

  .subtle { background: transparent; border-color: transparent; background-clip: border-box; }
  .subtle:hover { background-color: var(--subtle-hover); }
  .subtle:active { background-color: var(--subtle-pressed); }
  .btn.on { background-color: var(--tool-on); color: var(--tool-on-text); border-color: transparent; background-clip: border-box; }
  .btn.on:hover { background-color: var(--tool-on-hover); }

  .only { width: var(--tool-size, var(--control-h)); padding: 0; }
  .text { overflow: hidden; text-overflow: ellipsis; padding-block: 2px; }
  .chev { display: inline-flex; margin-inline-end: -2px; --icon: 12px; }

  .btn:disabled { color: var(--text-disabled); }
  .btn:disabled:not(.subtle) { background-color: var(--control-disabled); border-color: var(--stroke); }
  .btn.subtle:disabled { background: transparent; }

  .spin { width: 14px; height: 14px; border-radius: 50%; border: 2px solid currentColor; border-right-color: transparent; animation: turn .9s linear infinite; }
  @keyframes turn { to { transform: rotate(1turn); } }

  @media (forced-colors: active) {
    .btn { forced-color-adjust: none; }
    .btn.subtle { color: ButtonText; }
    .btn:hover:not(:disabled), .btn.subtle:hover:not(:disabled) { border-color: Highlight; }
    .btn.on { color: HighlightText; }
    .btn:disabled:not(.subtle) { border-color: GrayText; }
    .btn.subtle:disabled { color: GrayText; }
  }
</style>
