<script lang="ts">
  import { Button, Dialog, SettingsCard, call, trayPlace } from '../../common'
  import Prose from './Prose.svelte'
  import { app } from '../lib/app.svelte'
  import { attempt } from '../lib/notice.svelte'

  let doc = $state.raw<{ title: string; text: string } | null>(null)
  // Se cargan solo al pedirlos: las licencias son un archivo largo.
  const show = (title: string, load: () => Promise<{ default: string }>): Promise<void> => attempt(async () => { doc = { title, text: (await load()).default } })
  const licence = (): Promise<{ default: string }> => Promise.all([import('../../../../LICENSE?raw'), import('../../../../THIRD_PARTY_NOTICES.md?raw')])
    .then(([own, others]) => ({ default: `\`\`\`\n${own.default}\n\`\`\`\n\n${others.default}` }))
</script>

<SettingsCard icon="info" title={app.info.name} description="Versión {app.info.version}. Software libre con licencia MIT.">
  <Button onclick={() => app.go('news')}>Novedades</Button>
  {#if app.info.repo}{const url = $derived(`https://github.com/${app.info.repo}`)}<Button icon="external" onclick={() => attempt(() => call('app:open-external', url))}>Página del proyecto</Button>{/if}
</SettingsCard>
<SettingsCard icon="key" title="Privacidad" description="Qué se guarda, dónde, y cuándo la app se conecta a internet" onclick={() => void show('Privacidad', () => import('../../../../PRIVACIDAD.md?raw'))} />
<SettingsCard icon="open" title="Licencias" description="La de la app y las del software de terceros que incluye" onclick={() => void show('Licencias', licence)} />
<SettingsCard icon="close" title="Salir de {app.info.name}" description="Cerrar la ventana la deja en {trayPlace()}. Salir apaga también los atajos.">
  <Button onclick={() => attempt(() => call('app:quit'))}>Salir</Button>
</SettingsCard>

<Dialog open={doc !== null} title={doc?.title ?? ''} cancel="Cerrar" width={548} onclose={() => { doc = null }}>
  {#if doc}<Prose text={doc.text} />{/if}
</Dialog>
