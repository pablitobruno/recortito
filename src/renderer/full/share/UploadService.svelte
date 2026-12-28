<script lang="ts">
  import { Button, SettingsCard, call } from '../../common'
  import type { UploadHost } from '../../../shared/types'
  import { app } from '../lib/app.svelte'
  import { openLink } from '../lib/actions.svelte'
  import { guides, suggested } from '../lib/guides'
  import { factsOf, missingFor } from '../lib/hosts'
  import { attempt } from '../lib/notice.svelte'

  let hosts = $state.raw<readonly UploadHost[]>([])
  const share = $derived(app.settings.share)
  const current = $derived(hosts.find(h => h.id === share.host))
  let missing = $state<string | null>(null)
  $effect(() => {
    const { host, s3 } = app.settings.share
    void attempt(async () => {
      const list = await call('share:hosts'), now = list.find(h => h.id === host)
      missing = now ? missingFor(now, s3, !!now.needsKey && await call('share:has-key', host)) : null
      hosts = list
    })
  })

  /** Mirar los pasos de otro no deja sin usar el que ya anda. */
  function look(id: string): void {
    if (!current) { void choose(id); return }
    app.go('share')
    app.peek = id
  }
  async function choose(host: string): Promise<void> { if (await app.change({ share: { host } })) app.go('share') }
</script>

<SettingsCard icon="cloud" title="Servicio" description={current ? `${current.name}. ${missing ? `Todavía no se puede usar. ${missing}` : factsOf(current, share.s3).life}` : 'Ninguno todavía. La primera vez que subas una captura, la app te va a preguntar.'}>
  <Button onclick={() => app.go('share')}>{!current ? 'Elegir' : missing ? 'Completar' : 'Cambiar'}</Button>
</SettingsCard>
{#each suggested as id (id)}
  {const host = $derived(hosts.find(h => h.id === id))}
  {const guide = guides[id]!}
  {#if host && id !== current?.id}
    <SettingsCard icon={id === 'tmpfiles' ? 'timer' : id === 'basepic' ? 'link' : id === 'imgbb' ? 'image' : 'folder'} title={guide.recommended ? `${host.name} (recomendado)` : host.name} description={guide.best}>
      {#if guide.ways}<Button onclick={() => look(id)}>Ver los pasos</Button>{:else}<Button onclick={() => void choose(id)}>Usar este</Button>{/if}
      {#snippet below()}
        <div class="sites">{#each guide.sites as s (s.url)}<Button variant="subtle" icon="external" onclick={() => void openLink(s.url)}>{s.label}</Button>{/each}</div>
      {/snippet}
    </SettingsCard>
  {/if}
{/each}

<style>
  /* A la altura del texto de la tarjeta. */
  .sites { display: flex; flex-wrap: wrap; gap: var(--space-1); padding-inline-start: calc(var(--icon-l) + 2px + var(--space-5) - var(--control-pad)); }
</style>
