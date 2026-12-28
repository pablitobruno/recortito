<script lang="ts">
  import { Button, Icon, TextBox, call } from '../../common'
  import type { UploadHost } from '../../../shared/types'
  import { messageOf } from '../lib/errors'
  import { S3 } from '../lib/hosts'
  import { notify } from '../lib/notice.svelte'

  let { host, has, onchanged }: { host: UploadHost; has: boolean; onchanged: () => void } = $props()

  let value = $state('')
  let replacing = $state(false)
  let busy = $state(false)
  let problem = $state('')
  const name = $derived(host.id === S3 ? 'Clave secreta' : `Clave de ${host.name}`)

  async function save(key: string): Promise<void> {
    if (busy) return
    busy = true
    problem = ''
    try {
      await call('share:set-key', host.id, key)
      value = ''
      replacing = false
      notify({ kind: 'success', text: key ? 'La clave quedó guardada y cifrada' : 'Se borró la clave' })
      onchanged()
    } catch (e) { problem = messageOf(e) } finally { busy = false }
  }
</script>

<div class="key" role="group" aria-label={name}>
  {#if has && !replacing}
    <span class="saved"><Icon name="key" />{name}: guardada y cifrada en esta computadora</span>
    <Button onclick={() => { replacing = true }}>Reemplazar</Button>
    <Button busy={busy} onclick={() => save('')}>Borrar</Button>
  {:else}
    <TextBox bind:value label={name} type="password" icon="key" placeholder={name} autocomplete="off" width={320} error={problem || undefined} onenter={v => { if (v.trim()) void save(v) }} />
    <Button {busy} disabled={!value.trim()} onclick={() => save(value)}>Guardar clave</Button>
    {#if replacing}<Button variant="subtle" onclick={() => { replacing = false; value = '' }}>Cancelar</Button>{/if}
    <p class="t-caption">No se vuelve a mostrar. Si la perdés, creá otra en el servicio.</p>
  {/if}
</div>

<style>
  .key { display: flex; flex-wrap: wrap; align-items: flex-start; gap: var(--space-2); }
  .saved { display: inline-flex; align-items: center; gap: var(--space-2); min-height: var(--control-h); margin-inline-end: var(--space-2); }
  p { flex-basis: 100%; }
</style>
