<script lang="ts">
  import type { WindowInfo } from '../../shared/types'
  import { dimensions, Icon } from '../common'
  import { lite } from './lite.svelte'
  import { visiblePart } from './pick'

  let { win }: { win: WindowInfo } = $props()
  const r = $derived(visiblePart(win.bounds, lite.size))
</script>

{#if r}
  <div class="name surface" style:left="{(r.x + r.w / 2) / lite.k}px" style:top="{(r.y + r.h / 2) / lite.k}px" style:max-width="{Math.max(160, r.w / lite.k - 16)}px" role="status">
    <Icon name="window" />
    <span class="t-strong ellipsis">{win.title || win.app || 'Ventana sin título'}</span>
    <span class="t-caption">{dimensions(win.bounds.w, win.bounds.h)}</span>
  </div>
{/if}

<style>
  .name { position: fixed; translate: -50% -50%; display: flex; align-items: center; gap: var(--space-2); height: 36px; padding: 0 var(--space-3); pointer-events: none; white-space: nowrap; }
</style>
