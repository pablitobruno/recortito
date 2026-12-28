<script lang="ts">
  import { IconButton, SegmentedControl, Toolbar, ToolbarSeparator } from '../common'
  import { colorFormats } from './color'
  import { lite } from './lite.svelte'
</script>

<Toolbar floating label="Selector de color" class="lite-bar">
  <span class="hint">Hacé clic para copiar el color</span>
  <SegmentedControl label="Formato" value={lite.choice.format} options={colorFormats} onchange={format => lite.choose({ format })} />
  <ToolbarSeparator />
  <IconButton icon="close" label={lite.begin?.intent === 'lite' ? 'Volver' : 'Cerrar'} shortcut="Escape" onclick={() => lite.back()} />
</Toolbar>

<style>
  .hint { padding: 0 var(--space-3); white-space: nowrap; }
</style>
