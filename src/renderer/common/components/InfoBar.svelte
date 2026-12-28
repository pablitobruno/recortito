<script lang="ts">
  import type { Snippet } from 'svelte'
  import Icon from '../Icon.svelte'
  import IconButton from './IconButton.svelte'

  let {
    kind = 'info', title, message, action, onclose, children
  }: { kind?: 'info' | 'success' | 'warning' | 'error'; title?: string; message?: string; /** Botón al final. */ action?: Snippet; onclose?: () => void; children?: Snippet } = $props()

  const names = { info: 'Información', success: 'Listo', warning: 'Atención', error: 'Error' }
</script>

<div class="info {kind}" role={kind === 'error' ? 'alert' : 'status'}>
  <span class="ic"><Icon name={kind} label={names[kind]} /></span>
  <div class="text">
    {#if title}<span class="t-strong title">{title}</span>{/if}
    {#if message}<span class="msg">{message}</span>{/if}
    {@render children?.()}
  </div>
  {@render action?.()}
  {#if onclose}<IconButton icon="dismiss" label="Cerrar aviso" onclick={onclose} />{/if}
</div>

<style>
  .info {
    display: flex; align-items: center; gap: var(--space-3); min-height: 48px; padding: 7px 8px 7px 16px;
    border: 1px solid var(--card-stroke); border-radius: var(--radius-card); background: var(--info-bg); background-clip: padding-box;
  }
  .ic { display: inline-flex; color: var(--info); }
  .success { background-color: var(--success-bg); } .success .ic { color: var(--success); }
  .warning { background-color: var(--caution-bg); } .warning .ic { color: var(--caution); }
  .error { background-color: var(--critical-bg); } .error .ic { color: var(--critical); }
  .text { flex: 1; min-width: 0; display: flex; flex-wrap: wrap; gap: 0 var(--space-3); padding: 5px 0; }
  .title { flex: none; }
  .msg { min-width: 0; overflow-wrap: anywhere; user-select: text; }
</style>
