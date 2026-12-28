<script lang="ts">
  import { Button, Icon, InfoBar, Kbd, SegmentedControl, SettingsCard, SettingsGroup, Toggle, acceleratorText, platform, type IconRole } from '../../common'
  import type { HotkeyId, Intent } from '../../../shared/types'
  import Page from '../shell/Page.svelte'
  import Recent from './Recent.svelte'
  import Welcome from './Welcome.svelte'
  import { app } from '../lib/app.svelte'
  import { capture, shoot } from '../lib/actions.svelte'
  import { hotkeyOf, modes, textOf } from '../lib/modes'
  import { openNew } from '../lib/session.svelte'
  import { delays, take } from '../lib/take.svelte'

  const way = $derived(take.way)
  const lite = $derived(app.hotkey('lite'))
  const extras: { icon: IconRole; label: string; text: string; hotkey?: HotkeyId; run: () => unknown }[] = [
    { icon: 'text-scan', label: 'Leer texto', text: 'Marcá una zona y copiá su texto', hotkey: 'text', run: () => special('text') },
    { icon: 'color', label: 'Elegir color', text: 'De cualquier punto de la pantalla', hotkey: 'color', run: () => special('color') },
    { icon: 'open', label: 'Abrir imagen', text: 'Un archivo PNG o JPG', run: () => openNew('file') },
    { icon: 'clipboard', label: 'Pegar imagen', text: 'La que tengas copiada', run: () => openNew('clipboard') }
  ]
  const special = (intent: Intent): Promise<void> => capture(intent, 'region', take.delay)
</script>

{#snippet tile(icon: IconRole, label: string, text: string, keys: string | null, run: () => unknown, big: boolean)}
  <button type="button" class={{ tile: true, big }} onclick={() => void run()} aria-label={[label, text, keys && `atajo ${acceleratorText(keys, platform())}`].filter(Boolean).join('. ')}>
    <span class="ic"><Icon name={icon} size={20} /></span>
    <span class="words"><span class="t-strong">{label}</span><span class="t-caption">{text}</span></span>
    {#if keys}<span class="keys"><Kbd shortcut={keys} /></span>{/if}
  </button>
{/snippet}

{#if app.welcome}
  <Welcome />
{:else}
  <Page title="Captura">
    {#if lite && lite.state !== 'ok'}
      <div class="alert">
        <InfoBar kind="warning" title="Falta el atajo de captura" message={lite.accelerator ? `${acceleratorText(lite.accelerator, platform())} no se pudo activar: puede que lo use otro programa.` : 'Asigná uno para capturar desde cualquier programa.'}>
          {#snippet action()}<Button onclick={() => app.go('settings')}>Ver atajos</Button>{/snippet}
        </InfoBar>
      </div>
    {/if}

    <div class="way">
      <SegmentedControl
        value={way} label="Qué pasa al capturar" options={[{ value: 'lite', label: 'Capturar y editar', icon: 'pen' }, { value: 'direct', label: 'Captura directa', icon: 'play' }]}
        onchange={w => take.go(w)}
      />
      <p class="t-caption">{way === 'lite' ? 'Vas a poder marcar la imagen antes de copiarla o guardarla.' : 'Al terminar corren solas las acciones automáticas, sin mostrar la barra.'}</p>
    </div>
    <div class="tiles">
      {#each modes as m (m.mode)}{@render tile(m.icon, m.label, textOf(m, way), app.working(hotkeyOf(m, way)), () => shoot(m.mode), true)}{/each}
    </div>

    <div class="options">
      <SettingsGroup>
        <SettingsCard icon="timer" title="Esperar antes de capturar" description="Para abrir un menú o acomodar la pantalla">
          <SegmentedControl value={take.delay} options={delays.map(value => ({ value: value as number, label: value ? `${value} s` : 'No' }))} onchange={s => { take.delay = s }} />
        </SettingsCard>
        <SettingsCard icon="cursor" title="Incluir el puntero" description="Se ve en la imagen, tal como estaba">
          <Toggle checked={app.settings.capture.includeCursor} onchange={includeCursor => app.change({ capture: { includeCursor } })} />
        </SettingsCard>
      </SettingsGroup>
    </div>

    <h2 class="t-strong">Más opciones</h2>
    <div class="tiles small">
      {#each extras as x (x.label)}{@render tile(x.icon, x.label, x.text, app.working(x.hotkey), x.run, false)}{/each}
    </div>

    <Recent />
  </Page>
{/if}

<style>
  .alert { margin-bottom: var(--space-4); }
  .way { display: flex; align-items: center; flex-wrap: wrap; gap: var(--space-2) var(--space-4); margin-bottom: var(--space-3); }
  h2 { margin: var(--space-6) 0 var(--space-2); }
  .tiles { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
  .small { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .options { margin-top: 8px; }
  .tile {
    display: flex; align-items: center; gap: var(--space-3); min-height: 68px; padding: var(--space-3) var(--space-4); text-align: start; color: var(--text-1);
    background: var(--card); background-clip: padding-box; border: 1px solid var(--card-stroke); border-radius: var(--radius-card); transition: background-color var(--dur-faster);
  }
  .tile:hover { background-color: color-mix(in srgb, var(--card), var(--text-1) 4%); }
  .tile:active { background-color: color-mix(in srgb, var(--card), var(--text-1) 2%); color: var(--text-2); }
  .big { position: relative; flex-direction: column; align-items: flex-start; justify-content: space-between; min-height: 132px; padding: var(--space-4); }
  .ic { display: inline-flex; }
  .big .ic { --icon-l: 28px; color: var(--accent-text); }
  .words { display: flex; flex-direction: column; min-width: 0; }
  .big .keys { position: absolute; inset-block-start: var(--space-4); inset-inline-end: var(--space-4); }
  .small .tile { flex-wrap: wrap; align-content: center; }
  .small .words { flex: 1; }
  @container (width < 760px) { .small { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  @container (width < 560px) { .tiles:not(.small) { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  @media (forced-colors: active) { .tile { forced-color-adjust: none; } .tile:hover { border-color: Highlight; } }
</style>
