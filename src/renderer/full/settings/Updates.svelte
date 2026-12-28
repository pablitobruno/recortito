<script lang="ts">
  import { Button, ProgressBar, SettingsCard, Toggle, call, relativeDate } from '../../common'
  import { app } from '../lib/app.svelte'
  import { attempt } from '../lib/notice.svelte'
  import { updateView } from '../lib/updates'

  const mode = $derived(app.info.updateMode)
  const view = $derived(updateView(app.updates, mode, relativeDate))
  const active = $derived(mode === 'auto' || mode === 'notify')
  const busy = $derived(app.updates.s === 'checking' || app.updates.s === 'downloading')
  const check = (): Promise<void> => attempt(async () => { app.updates = await call('updates:check') })
</script>

{#snippet bar()}<ProgressBar value={view.percent ?? 0} label="Descarga de la actualización" />{/snippet}

<SettingsCard icon={view.problem ? 'warning' : 'refresh'} title="Versión {app.info.version}" description={view.text} {...(view.percent === undefined ? {} : { below: bar })}>
  {#if view.install}<Button variant="accent" onclick={() => attempt(() => call('updates:install'))}>{view.install}</Button>{/if}
  {#if active && app.updates.s !== 'ready'}<Button {busy} onclick={check}>Buscar ahora</Button>{/if}
</SettingsCard>
{#if active}
  <SettingsCard icon="download" title={mode === 'auto' ? 'Actualizar automáticamente' : 'Buscar automáticamente'} description={mode === 'auto' ? 'Busca y descarga sola. Se instala al reiniciar, nunca durante una captura.' : 'Te avisa cuando hay una versión nueva'}>
    <Toggle checked={app.settings.updates.auto} onchange={auto => app.change({ updates: { auto } })} />
  </SettingsCard>
  <SettingsCard icon="play" title="Recibir versiones de prueba" description="Llegan antes, pero pueden tener fallas">
    <Toggle checked={app.settings.updates.beta} onchange={beta => app.change({ updates: { beta } })} />
  </SettingsCard>
{/if}
