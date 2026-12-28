<script lang="ts">
  import { InfoBar } from '../common'
  import { lite } from './lite.svelte'

  const text = $derived(lite.problem || (lite.armed ? `Se va a perder lo que dibujaste. Repetí para descartarlo${lite.keeps ? ', o cerrá con la X para dejarlo en el historial' : ''}.` : ''))
</script>

{#if text}
  <div class={{ notice: true, surface: true, low: lite.showBar }}>
    <InfoBar kind={lite.problem ? 'error' : 'warning'} message={text} {...(lite.problem ? { onclose: () => { lite.problem = '' } } : {})} />
  </div>
{/if}

<style>
  .notice { position: fixed; top: 12px; left: 50%; translate: -50% 0; max-width: min(560px, 100vw - 32px); }
  .low { top: 72px; }
</style>
