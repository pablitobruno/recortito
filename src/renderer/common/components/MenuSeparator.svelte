<script lang="ts">
  let { label }: { /** Título de la sección siguiente. */ label?: string } = $props()
</script>

<div class="sep" role="separator"></div>
{#if label}<div class="t-caption head" role="presentation">{label}</div>{/if}

<style>
  .sep { height: 1px; margin: 2px var(--menu-sep-inset); background: var(--divider); }
  .head { padding: 6px 15px 2px; }
</style>
