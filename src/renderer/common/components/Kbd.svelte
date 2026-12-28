<script lang="ts">
  import { acceleratorKeys, acceleratorText } from '../format'
  import { platform } from '../look'

  let { shortcut }: { /** Atajo de Electron: «Control+Shift+PrintScreen» */ shortcut: string } = $props()
  const os = platform()
</script>

<span class="keys" role="img" aria-label={acceleratorText(shortcut, os)}>{#each acceleratorKeys(shortcut, os) as key, i (i)}<kbd>{key}</kbd>{/each}</span>

<style>
  .keys { display: inline-flex; gap: var(--key-gap, 4px); vertical-align: middle; }
  kbd {
    display: inline-grid; place-items: center; min-width: var(--key-min, 24px); height: 24px; padding: 0 var(--key-pad, 6px); font: var(--key-font, var(--type-caption)); color: var(--key-text, var(--text-1)); white-space: nowrap;
    background: var(--key-bg, var(--control)); border: 1px solid var(--key-stroke, var(--stroke)); border-bottom-color: var(--key-stroke, var(--stroke-2)); border-radius: var(--radius-control); background-clip: padding-box;
  }
</style>
