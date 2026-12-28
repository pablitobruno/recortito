<script lang="ts">
  import { Button, Dialog, NumberBox, SegmentedControl, Select, SettingsCard, SettingsGroup, Slider, Toggle, call, trayPlace } from '../../common'
  import type { ColorFormat } from '../../../shared/settings'
  import type { Format, HotkeyId } from '../../../shared/types'
  import Page from '../shell/Page.svelte'
  import ShortcutField from '../shell/ShortcutField.svelte'
  import About from './About.svelte'
  import DirectActions from './DirectActions.svelte'
  import NameTemplate from './NameTemplate.svelte'
  import Updates from './Updates.svelte'
  import UploadService from '../share/UploadService.svelte'
  import { app } from '../lib/app.svelte'
  import { showFile } from '../lib/actions.svelte'
  import { hotkeyNames } from '../lib/modes'
  import { attempt } from '../lib/notice.svelte'

  const s = $derived(app.settings)
  const windows = $derived(app.info.platform === 'win32')
  const shortcuts = Object.keys(hotkeyNames) as HotkeyId[]
  const formats: { value: Format; label: string; detail: string }[] = [
    { value: 'png', label: 'PNG', detail: 'Sin pérdida, ideal para pantallas' }, { value: 'jpg', label: 'JPG', detail: 'Más liviano, pierde algo de nitidez' },
    { value: 'bmp', label: 'BMP', detail: 'Sin comprimir' }, { value: 'gif', label: 'GIF', detail: 'Hasta 256 colores' },
    { value: 'tiff', label: 'TIFF', detail: 'Para impresión y archivo' }, { value: 'pdf', label: 'PDF', detail: 'Un documento de una página' }
  ]
  const languages = [
    { value: 'es', label: 'Español' }, { value: 'en', label: 'Inglés' }, { value: 'pt', label: 'Portugués' }, { value: 'fr', label: 'Francés' }, { value: 'it', label: 'Italiano' }, { value: 'de', label: 'Alemán' }
  ]
  const colorOptions: { value: ColorFormat; label: string; detail: string }[] = [
    { value: 'hex', label: 'HEX', detail: '#0067C0' }, { value: 'rgb', label: 'RGB', detail: 'rgb(0, 103, 192)' },
    { value: 'hsl', label: 'HSL', detail: 'hsl(208, 100%, 38%)' }, { value: 'cmyk', label: 'CMYK', detail: 'cmyk(100%, 46%, 0%, 25%)' }
  ]
  const known = $derived(languages.some(l => l.value === s.ocr.language) ? languages : [...languages, { value: s.ocr.language, label: s.ocr.language }])

  /** Cambios que borran cosas: se aplican recién cuando se confirman. */
  let fewer = $state(0)
  let dropping = $state(false)
  /** Rearma los controles cuando se cancela. */
  let epoch = $state(0)
  const maxItems = (n: number): void => { if (n < s.history.maxItems) fewer = n; else void app.change({ history: { maxItems: n } }) }

  const pickFolder = (): Promise<void> => attempt(async () => {
    const folder = await call('app:pick-folder')
    if (folder) await app.change({ output: { folder } })
  })
</script>

<Page title="Configuración">
  <SettingsGroup title="Atajos" description="Funcionan desde cualquier programa mientras la app está abierta, aunque sea solo en {trayPlace()}.">
    {#each shortcuts as id (id)}
      <SettingsCard icon={hotkeyNames[id].icon} title={hotkeyNames[id].title} description={hotkeyNames[id].text}><ShortcutField {id} /></SettingsCard>
    {/each}
    {#if windows}
      <SettingsCard icon="keyboard" title="Reemplazar los atajos de Windows" description="Impr Pant y Win + Mayús + S abren Lite en lugar de Recortes. Win + Impr Pant captura la pantalla completa; Alt + Impr Pant, la ventana activa, y Win + Mayús + T copia texto. Solo mientras la app está abierta. Si Windows sigue abriendo Recortes, usá los atajos de arriba.">
        <Toggle checked={s.replaceWindows} onchange={replaceWindows => app.change({ replaceWindows })} />
      </SettingsCard>
    {/if}
    <SettingsCard icon="check" title="Comprobar el atajo de captura" description="Vuelve a la bienvenida y prueba que la tecla llegue de verdad" onclick={() => { app.welcome = true; app.go('capture') }} />
  </SettingsGroup>

  <SettingsGroup title="Captura">
    <SettingsCard icon="timer" title="Esperar antes de capturar" description="Se aplica también a los atajos">
      <SegmentedControl value={s.capture.delay} options={[{ value: 0, label: 'No' }, { value: 3, label: '3 s' }, { value: 5, label: '5 s' }, { value: 10, label: '10 s' }]} onchange={delay => app.change({ capture: { delay } })} />
    </SettingsCard>
    <SettingsCard icon="cursor" title="Incluir el puntero"><Toggle checked={s.capture.includeCursor} onchange={includeCursor => app.change({ capture: { includeCursor } })} /></SettingsCard>
    <SettingsCard icon="zoom-in" title="Lupa al elegir la zona" description="Amplía los píxeles alrededor del puntero"><Toggle checked={s.capture.magnifier} onchange={magnifier => app.change({ capture: { magnifier } })} /></SettingsCard>
    <SettingsCard icon="plus" title="Líneas de guía" description="Cruzan toda la pantalla en la posición del puntero"><Toggle checked={s.capture.crosshair} onchange={crosshair => app.change({ capture: { crosshair } })} /></SettingsCard>
    <SettingsCard icon="color" title="Formato del color" description="Cómo se copia un color con el selector"><Select value={s.capture.colorFormat} options={colorOptions} onchange={colorFormat => app.change({ capture: { colorFormat } })} /></SettingsCard>
    <SettingsCard icon="save" title="Guardar también al copiar" description="En la interfaz Lite, cada captura que copiás queda además como archivo"><Toggle checked={s.liteAutoSave} onchange={liteAutoSave => app.change({ liteAutoSave })} /></SettingsCard>
  </SettingsGroup>

  <SettingsGroup title="Capturas directas" description="Qué se hace, y en qué orden, cuando capturás con un atajo directo.">
    <DirectActions />
  </SettingsGroup>

  <SettingsGroup title="Archivos">
    <SettingsCard icon="folder" title="Carpeta" description={s.output.folder}>
      <Button variant="subtle" onclick={() => showFile(s.output.folder)}>Mostrar</Button>
      <Button onclick={pickFolder}>Cambiar</Button>
    </SettingsCard>
    <NameTemplate />
    <SettingsCard icon="image" title="Formato" description="Para «Guardar». Con «Guardar como» podés elegir otro.">
      <Select value={s.output.format} options={formats} onchange={format => app.change({ output: { format } })} />
    </SettingsCard>
    {#if s.output.format === 'jpg'}
      <SettingsCard icon="settings" title="Calidad del JPG" description="Más calidad, archivos más pesados">
        <Slider value={s.output.jpgQuality} min={1} max={100} format={v => `${v} %`} onchange={jpgQuality => app.change({ output: { jpgQuality } })} />
      </SettingsCard>
    {/if}
  </SettingsGroup>

  <SettingsGroup title="Subir capturas" description="Para «Subir y copiar enlace». Cualquiera que tenga el enlace puede ver la imagen."><UploadService /></SettingsGroup>

  <SettingsGroup title="Historial y privacidad" description="El historial está solo en esta computadora, sin cifrar.">
    <SettingsCard icon="history" title="Guardar el historial" description="Apagarlo no borra lo que ya está guardado"><Toggle checked={s.history.enabled} onchange={enabled => app.change({ history: { enabled } })} /></SettingsCard>
    <SettingsCard icon="image" title="Cantidad máxima" description="Al superarla se borran las más viejas">
      {#key epoch}<NumberBox value={s.history.maxItems} min={1} max={10000} step={50} unit="capturas" width={176} disabled={!s.history.enabled} onchange={maxItems} />{/key}
    </SettingsCard>
    <SettingsCard icon="text-scan" title="Leer el texto de cada captura" description="Permite buscarlas por lo que dicen. Se lee sin conexión."><Toggle checked={s.history.readText} disabled={!s.history.enabled} onchange={readText => app.change({ history: { readText } })} /></SettingsCard>
    <SettingsCard icon="redact" title="Conservar el original de lo que ocultás" description="Apagado, cuando tapás algo el historial guarda solo la imagen ya tapada. Prendido, podés seguir editándola, pero lo que taparas queda en el disco.">
      {#key epoch}<Toggle checked={s.history.keepOriginal} onchange={on => { if (on) void app.change({ history: { keepOriginal: true } }); else dropping = true }} />{/key}
    </SettingsCard>
    <SettingsCard icon="text" title="Idioma del texto" description={windows ? 'Se usa el lector de Windows. Si le falta ese idioma, se usa el incluido, que sabe español e inglés.' : 'El lector incluido sabe español e inglés.'}>
      {#if windows}<Button variant="subtle" icon="external" onclick={() => attempt(() => call('app:open-external', 'ms-settings:regionlanguage'))}>Idiomas de Windows</Button>{/if}
      <Select value={s.ocr.language} options={known} onchange={language => app.change({ ocr: { language } })} />
    </SettingsCard>
  </SettingsGroup>

  <SettingsGroup title="Aplicación">
    <SettingsCard icon="theme" title="Tema">
      <Select value={s.ui.theme} options={[{ value: 'system', label: 'Usar el del sistema' }, { value: 'light', label: 'Claro' }, { value: 'dark', label: 'Oscuro' }]} onchange={theme => app.change({ ui: { theme } })} />
    </SettingsCard>
    <SettingsCard icon="play" title="Abrir al iniciar sesión" description="Arranca sin mostrar ninguna ventana, con los atajos listos"><Toggle checked={s.ui.launchAtLogin} onchange={launchAtLogin => app.change({ ui: { launchAtLogin } })} /></SettingsCard>
    <SettingsCard icon="info" title="Avisos después de capturar" description="Los errores se muestran siempre"><Toggle checked={s.ui.toast} onchange={toast => app.change({ ui: { toast } })} /></SettingsCard>
  </SettingsGroup>

  <SettingsGroup title="Actualizaciones"><Updates /></SettingsGroup>
  <SettingsGroup title="Acerca de"><About /></SettingsGroup>
</Page>

<Dialog
  open={fewer > 0} title="¿Guardar solo {fewer} {fewer === 1 ? 'captura' : 'capturas'}?" onclose={() => { fewer = 0; epoch++ }}
  primary={{ label: 'Cambiar', danger: true, onclick: () => app.change({ history: { maxItems: fewer } }) }}
>
  <p>Se borran del historial las más viejas que pasen de esa cantidad, con sus etiquetas y sus enlaces de borrado, y no se pueden recuperar. Los archivos que hayas guardado en tus carpetas no se tocan.</p>
</Dialog>
<Dialog
  bind:open={dropping} title="¿Dejar de conservar los originales?" onclose={() => { epoch++ }}
  primary={{ label: 'Apagar y borrar', danger: true, onclick: () => app.change({ history: { keepOriginal: false } }) }}
>
  <p>También se borran los originales de las capturas del historial donde ya tapaste algo. Queda la imagen tapada, sin poder destaparla ni seguir editando lo que dibujaste en ella.</p>
</Dialog>
