<script lang="ts">
  import { Icon, IconButton, Toolbar, ToolbarSeparator } from '../common'
  import { lite } from './lite.svelte'
</script>

<Toolbar floating label="Leer texto o QR" class="lite-bar">
  <span class="hint"><Icon name="text-scan" />Marcá el texto o el código que querés leer</span>
  <ToolbarSeparator />
  <IconButton icon="close" label="Cerrar" shortcut="Escape" onclick={() => lite.cancel()} />
</Toolbar>

<style>
  .hint { display: inline-flex; align-items: center; gap: var(--space-2); padding: 0 var(--space-3); white-space: nowrap; }
</style>
