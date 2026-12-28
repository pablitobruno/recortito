<script lang="ts">
  import type { Snippet } from 'svelte'
  let { children }: { children: Snippet } = $props()
</script>

<!-- Botones que van juntos: macOS los agrupa en una cápsula sobre la barra de herramientas. -->
<span class="capsule">{@render children()}</span>

<style>
  .capsule {
    --tool-size: 30px; --tool-radius: 15px; --popup-gap: 9px;
    flex: none; display: inline-flex; align-items: center; height: 36px; padding: 0 3px; border-radius: 18px; background: var(--glass); backdrop-filter: blur(20px) saturate(1.6); box-shadow: var(--glass-shadow);
  }
</style>
