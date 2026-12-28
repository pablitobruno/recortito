<script lang="ts">
  import { onDestroy } from 'svelte'
  import { Button, Icon, Kbd, ProgressBar, SettingsCard, SettingsGroup, Toggle, acceleratorText, call, platform, trayPlace, type IconRole } from '../../common'
  import type { HotkeyId } from '../../../shared/types'
  import ShortcutField from '../shell/ShortcutField.svelte'
  import icon from '../assets/icon-large.png'
  import { app } from '../lib/app.svelte'
  import { attempt, fail } from '../lib/notice.svelte'
  import { useBar } from '../lib/chrome.svelte'
  import { ownedByWindows } from '../../../shared/windows-keys'

  useBar(() => ({ title: '', alone: true }))

  const SECONDS = 10
  type Check = 'idle' | 'waiting' | 'ok' | 'missing'
  let check = $state<Check>('idle')
  let left = $state(SECONDS)
  let choosing = $state(false)
  let timer = 0
  let turn = 0

  const lite = $derived(app.hotkey('lite'))
  const keys = $derived(lite?.accelerator ? acceleratorText(lite.accelerator, platform()) : '')
  const windows = $derived(app.info.platform === 'win32')
  const printScreen = $derived(/(^|\+)PrintScreen$/i.test(lite?.accelerator ?? ''))

  /** Es una combinación que usa Windows. */
  const ofWindows = $derived(windows && (printScreen || ownedByWindows(lite?.accelerator)))
  /** Windows se quedó con ella y todavía no se eligió reemplazarla. */
  const canReplace = $derived(ofWindows && !app.settings.replaceWindows)

  const faces: { id: HotkeyId; icon: IconRole; title: string; text: string }[] = $derived([
    { id: 'lite', icon: 'capture', title: 'Lite', text: `Congela la pantalla con una barra ${windows ? 'arriba de todo' : 'abajo'}. Elegís qué capturar, lo marcás y lo copiás, sin salir de lo que estabas haciendo.` },
    { id: 'full', icon: 'edit', title: 'Completa', text: 'Es esta ventana: todas las herramientas de edición, el historial con búsqueda, los enlaces para compartir y la configuración.' }
  ])

  async function test(): Promise<void> {
    const mine = ++turn
    check = 'waiting'
    choosing = false
    left = SECONDS
    clearInterval(timer)
    timer = window.setInterval(() => { left = Math.max(0, left - 1) }, 1000)
    try {
      const arrived = await call('hotkeys:test', 'lite')
      if (mine === turn) check = arrived ? 'ok' : 'missing'
    } catch (e) {
      if (mine === turn) { check = 'idle'; fail(e) }
    } finally { if (mine === turn) clearInterval(timer) }
  }
  async function replace(): Promise<void> {
    const mine = turn
    if (await app.change({ replaceWindows: true }) && mine === turn) await test()
  }
  function changed(): void { turn++; clearInterval(timer); check = 'idle'; choosing = false }
  onDestroy(() => {
    turn++
    clearInterval(timer)
    // Si no, la próxima vez que se apriete el atajo contaría para esta prueba en vez de capturar
    if (check === 'waiting') call('hotkeys:test', null).catch(e => console.error('Main no recibió que se canceló la prueba.', e))
  })
</script>

<section class="all" aria-labelledby="bienvenida">
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div class="page" tabindex="0">
  <div class="inner">
    <header>
      <img src={icon} alt="" width="48" height="48" />
      <div>
        <h1 class="t-title" id="bienvenida">Te damos la bienvenida a {app.info.name}</h1>
        <p class="t-secondary">Tiene dos interfaces. Cada una se abre con su atajo desde cualquier programa.</p>
      </div>
    </header>

    <div class="faces">
      {#each faces as f (f.id)}
        {const h = $derived(app.hotkey(f.id))}
        <article class="card face">
          <span class="ic"><Icon name={f.icon} size={20} /></span>
          <h2 class="t-subtitle">{f.title}</h2>
          <p>{f.text}</p>
          <div class="foot">{#if h?.accelerator}<Kbd shortcut={h.accelerator} />{:else}<span class="t-caption">Sin atajo</span>{/if}</div>
        </article>
      {/each}
    </div>

    <div class={['card', 'check', check]} role="group" aria-labelledby="prueba">
      <span class="mark"><Icon name={check === 'ok' ? 'success' : check === 'missing' || lite?.state !== 'ok' ? 'warning' : 'keyboard'} size={20} /></span>
      <div class="body" aria-live="polite">
        {#if !lite?.accelerator}
          <h2 class="t-strong" id="prueba">Elegí un atajo para capturar</h2>
          <p class="t-secondary">Sin uno, solo podés empezar desde esta ventana o desde {trayPlace()}.</p>
        {:else if check === 'ok'}
          <h2 class="t-strong" id="prueba">{keys} funciona</h2>
          <p class="t-secondary">Usalo cuando quieras: {app.info.name} queda abierta en {trayPlace()}.</p>
        {:else if check === 'waiting'}
          <h2 class="t-strong" id="prueba">Apretá {keys} ahora</h2>
          <p class="t-secondary">Es solo una prueba, no se captura nada. {left > 0 ? `Quedan ${left} s.` : 'Terminando…'}</p>
          <div class="progress"><ProgressBar value={(left / SECONDS) * 100} label="Tiempo para apretar la tecla" /></div>
        {:else if check === 'missing' || lite.state !== 'ok'}
          <h2 class="t-strong" id="prueba">{lite.state === 'ok' ? `${keys} no llegó` : `${windows && ownedByWindows(lite.accelerator) ? 'Windows' : 'Otro programa'} ya usa ${keys}`}</h2>
          {#if canReplace}
            <p class="t-secondary">
              Windows suele usar ese atajo para sus propias capturas. {app.info.name} puede intentar quedarse con él, y con los demás que Windows usa para capturar, mientras está abierta. No cambia la
              configuración de Windows. No funciona en todas las versiones: si no llega, elegí otro atajo.
            </p>
          {:else if windows && printScreen}
            <p class="t-secondary">
              Es posible que Windows use esa tecla para abrir su propia herramienta, Recortes. En la configuración del teclado, desactivá la opción que abre Recortes con la tecla
              Imprimir pantalla y volvé a probar. Si preferís dejarla como está, elegí otro atajo.
            </p>
          {:else if ofWindows}
            <p class="t-secondary">Windows no le entrega esa combinación a {app.info.name}. Elegí otro atajo.</p>
          {:else}
            <p class="t-secondary">Puede que otro programa se quede con esa combinación. Cerralo y volvé a probar, o elegí otro atajo.</p>
          {/if}
        {:else}
          <h2 class="t-strong" id="prueba">Comprobá que {keys} llegue</h2>
          <p class="t-secondary">A veces {windows ? 'Windows' : 'macOS'} u otro programa se quedan con la tecla. Son unos segundos.</p>
        {/if}
        {#if choosing || !lite?.accelerator}<div class="field"><ShortcutField id="lite" onset={changed} /></div>{/if}
        {#if check !== 'waiting'}
          <div class="acts">
            {#if canReplace && (check === 'missing' || lite?.state === 'taken')}<Button variant="accent" onclick={replace}>Reemplazar a Recortes</Button>{/if}
            {#if lite?.state === 'ok'}<Button onclick={test}>{check === 'idle' ? 'Comprobar' : 'Probar de nuevo'}</Button>{/if}
            {#if (check === 'missing' || lite?.state === 'taken') && windows && printScreen && !canReplace}
              <Button icon="external" onclick={() => attempt(() => call('app:open-external', 'ms-settings:easeofaccess-keyboard'))}>Configuración del teclado</Button>
            {/if}
            {#if lite?.accelerator && check !== 'ok' && !choosing}<Button onclick={() => { choosing = true }}>Elegir otro atajo</Button>{/if}
          </div>
        {/if}
      </div>
    </div>

    <SettingsGroup>
      <SettingsCard icon="play" title="Abrir al iniciar sesión" description="Así los atajos están siempre listos. Arranca sin mostrar ninguna ventana.">
        <Toggle checked={app.settings.ui.launchAtLogin} onchange={launchAtLogin => app.change({ ui: { launchAtLogin } })} />
      </SettingsCard>
    </SettingsGroup>
  </div>
</div>
<!-- Siempre a la vista: sin esto, en una ventana baja no se ve cómo seguir. -->
<footer>
  <p class="t-caption">Todo queda en tu computadora. Nada se sube sin que lo pidas. Podés volver a ver esto desde Configuración.</p>
  <Button variant="accent" onclick={() => app.skipWelcome()}>Empezar a capturar</Button>
</footer>
</section>

<style>
  .all { height: 100%; display: flex; flex-direction: column; }
  .page { flex: 1; min-height: 0; overflow: hidden auto; scrollbar-gutter: stable; padding: var(--page-top, 28px) 36px 24px; margin-inline-end: 2px; }
  .page:focus-visible { outline-offset: -4px !important; }
  .inner { max-width: 760px; margin: 0 auto; container-type: inline-size; }
  header { display: flex; align-items: center; gap: var(--space-4); margin-bottom: var(--space-5); }
  img { flex: none; }
  .faces { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .face { display: flex; flex-direction: column; gap: var(--space-1); padding: var(--space-5); }
  .face .ic { display: inline-flex; --icon-l: 28px; color: var(--accent-text); margin-bottom: var(--space-2); }
  .face p { color: var(--text-2); }
  .foot { margin-top: auto; padding-top: var(--space-4); }
  .check { display: flex; gap: var(--space-4); margin: 8px 0; padding: var(--space-5); }
  .mark { display: inline-flex; padding-top: 1px; color: var(--accent-text); }
  .check.ok .mark { color: var(--success); } .check.missing .mark { color: var(--caution); }
  .body { flex: 1; min-width: 0; }
  .progress { margin-top: var(--space-3); }
  .field { display: flex; margin-top: var(--space-3); }
  .acts { display: flex; flex-wrap: wrap; gap: var(--space-2); margin-top: var(--space-4); }
  footer { flex: none; display: flex; align-items: center; justify-content: center; gap: var(--space-5); padding: 12px 36px; border-top: 1px solid var(--divider); }
  footer p { flex: 0 1 600px; }
  footer :global(.btn) { flex: none; }
  @container (width < 520px) { .faces { grid-template-columns: 1fr; } }
</style>
