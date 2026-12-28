<script lang="ts">
  import { NumberBox, TextBox } from '../../common'
  import type { Settings } from '../../../shared/settings'
  import KeyField from './KeyField.svelte'
  import { app } from '../lib/app.svelte'
  import { S3, addressProblem } from '../lib/hosts'

  let { hasKey, onkey }: { hasKey: boolean; onkey: () => void } = $props()
  type Fields = Omit<Settings['share']['s3'], 'linkDays'>

  const s3 = $derived(app.settings.share.s3)
  const fields: { id: keyof Fields; label: string; placeholder: string; help?: string; wide?: boolean; check?: (v: string) => string | undefined }[] = [
    { id: 'endpoint', label: 'Servidor', placeholder: 'https://s3.us-east-1.amazonaws.com', wide: true, check: addressProblem },
    { id: 'region', label: 'Región', placeholder: 'auto', check: v => /^[\w-]*$/.test(v.trim()) ? undefined : 'Solo letras, números y guiones' },
    { id: 'bucket', label: 'Espacio (bucket)', placeholder: 'mis-capturas', check: v => /^[\w.-]*$/.test(v.trim()) ? undefined : 'Solo letras, números, puntos y guiones' },
    { id: 'accessKeyId', label: 'Identificador de la clave', placeholder: 'AKIA…' },
    { id: 'prefix', label: 'Carpeta (opcional)', placeholder: 'capturas' },
    { id: 'publicBase', label: 'Dirección pública (opcional)', placeholder: 'https://img.ejemplo.com', wide: true, check: addressProblem, help: 'Si tu espacio se puede ver desde internet, los enlaces usan esta dirección y no vencen.' }
  ]
  // svelte-ignore state_referenced_locally
  let draft = $state<Fields>({ endpoint: s3.endpoint, region: s3.region, bucket: s3.bucket, prefix: s3.prefix, accessKeyId: s3.accessKeyId, publicBase: s3.publicBase })
  const save = (id: keyof Fields, value: string): void => {
    const f = fields.find(x => x.id === id)
    if (!f?.check?.(value)) void app.change({ share: { s3: { [id]: value.trim() } } })
  }
</script>

<div class="form">
  {#each fields as f (f.id)}
    <div class={{ field: true, wide: f.wide }}>
      <span class="t-caption" aria-hidden="true">{f.label}</span>
      <TextBox bind:value={draft[f.id]} label={f.label} placeholder={f.placeholder} type={f.check === addressProblem ? 'url' : 'text'} error={f.check?.(draft[f.id])} oncommit={v => save(f.id, v)} />
      {#if f.help}<p class="t-caption">{f.help}</p>{/if}
    </div>
  {/each}
  {#if !s3.publicBase}
    <div class="field">
      <span class="t-caption" aria-hidden="true">Duración del enlace</span>
      <NumberBox label="Duración del enlace" value={s3.linkDays} min={1} max={7} unit={s3.linkDays === 1 ? 'día' : 'días'} width={140} onchange={linkDays => app.change({ share: { s3: { linkDays } } })} />
      <p class="t-caption">Hasta 7 días. La imagen queda en tu espacio.</p>
    </div>
  {/if}
</div>
<KeyField host={{ id: S3, name: 'S3', builtin: true, method: 'PUT', url: '', body: 'binary', urlTemplate: '', notice: '' }} has={hasKey} onchanged={onkey} />

<style>
  .form { display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-3) var(--space-4); max-width: 640px; }
  .field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
  .wide { grid-column: 1 / -1; }
  @container (width < 560px) { .form { grid-template-columns: 1fr; } }
</style>
