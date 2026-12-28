<script lang="ts">
  import type { Snippet } from 'svelte'
  import type { IconRole } from '../icons'
  import Icon from '../Icon.svelte'

  let { icon, title, text, action }: { icon: IconRole; title: string; text?: string; action?: Snippet } = $props()
</script>

<div class="empty">
  <span class="ic"><Icon name={icon} size={20} /></span>
  <h2 class="t-strong">{title}</h2>
  {#if text}<p class="t-secondary">{text}</p>{/if}
  {#if action}<div class="act">{@render action()}</div>{/if}
</div>

<style>
  .empty { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--space-1); min-height: 240px; padding: var(--space-6); text-align: center; text-wrap: balance; }
  .ic { display: inline-flex; margin-bottom: var(--space-3); color: var(--text-2); --icon-l: 40px; }
  p { max-width: 44ch; }
  .act { display: flex; gap: var(--space-2); margin-top: var(--space-4); }
</style>
