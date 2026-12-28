<script lang="ts">
  import type { IconRole } from '../icons'
  import Icon from '../Icon.svelte'
  import { tooltip } from '../tooltip'

  let {
    icon, label, selected = false, compact = false, badge, onclick
  }: { icon: IconRole; label: string; selected?: boolean; /** Solo el ícono, con el texto en el globo de ayuda. */ compact?: boolean; /** Punto de novedad, con el texto que lo explica. */ badge?: string; onclick: () => void } = $props()
</script>

<button
  type="button" class={{ nav: true, selected, compact }} aria-current={selected ? 'page' : undefined} aria-label={compact || badge ? [label, badge].filter(Boolean).join(', ') : undefined}
  {onclick} {@attach tooltip(compact ? { text: label } : null)}
>
  <span class="ic"><Icon name={icon} />{#if badge && compact}<span class="dot"></span>{/if}</span>
  {#if !compact}<span class="text">{label}</span>{#if badge}<span class="dot"></span>{/if}{/if}
</button>

<style>
  .nav {
    position: relative; display: flex; align-items: center; width: calc(100% - 2 * var(--nav-inline, 4px)); height: var(--nav-item-h); margin: 2px var(--nav-inline, 4px); border-radius: var(--nav-radius, var(--radius-control));
    color: var(--text-1); text-align: start; transition: background-color var(--dur-faster);
  }
  .nav:hover { background: var(--subtle-hover); }
  .nav:active { background: var(--subtle-pressed); }
  .selected { background: var(--selected); color: var(--nav-on-text, var(--selected-text, var(--text-1))); font-weight: var(--nav-weight); }
  .selected:hover { background: var(--selected-hover); }
  .selected::before { content: ''; position: absolute; left: 0; top: calc(50% - 8px); width: var(--nav-indicator); height: 16px; border-radius: 2px; background: var(--accent-fill); }
  .ic { position: relative; display: inline-flex; margin: 0 var(--nav-icon-gap, 12px); color: var(--nav-icon, inherit); }
  .text { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding-block: 2px; }
  .dot { width: 6px; height: 6px; margin-inline: 8px 12px; border-radius: 50%; background: var(--accent-fill); }
  .compact { justify-content: center; }
  .compact .ic { margin: 0; }
  .ic .dot { position: absolute; top: -3px; right: -4px; margin: 0; }
  @media (forced-colors: active) { .nav { forced-color-adjust: none; } .nav:hover { outline: 1px solid Highlight; } }
</style>
