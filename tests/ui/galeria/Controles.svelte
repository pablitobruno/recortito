<script lang="ts">
  import { Button, IconButton, Toggle, Checkbox, Select, Menu, MenuItem, MenuSeparator, Dialog, InfoBar, SettingsCard, SettingsGroup, TextBox, NumberBox, Slider, ColorSwatches, SegmentedControl, NavItem, Toolbar, ToolbarSeparator, ProgressBar, EmptyState, Kbd, HotkeyRecorder, Icon } from '../../../src/renderer/common'
  import { icons, type IconRole } from '../../../src/renderer/common/icons'
  let page = $state(new URLSearchParams(location.search).get('page') ?? 'settings')
  const compact = new URLSearchParams(location.search).has('compact')
  let on = $state(true), off = $state(false), chk = $state(true), theme = $state('system'), delay = $state(0), n = $state(4), vol = $state(92), col = $state('#e81123'), seg = $state('png'), text = $state(''), dlg = $state(false), del = $state(false), hk = $state<string | null>('Control+Shift+PrintScreen'), tool = $state('rect'), info = $state(true), cur = $state(true)
  const note = (s: string): void => { window.notes.push(s) }
</script>
<svelte:window onkeydown={e => note('win:' + e.key)} />
<div class="tb"><IconButton icon="menu" label="Mostrar u ocultar el panel" /><span class="ico"><Icon name="capture" /></span><span class="t-caption name">Recortito</span><div class="srch"><TextBox type="search" label="Buscar" placeholder="Buscar" icon="search" clearable bind:value={text} /></div><div class="room"></div></div>
<div class="m">
  <nav class={{ compact }}>
    <NavItem {compact} icon="capture" label="Captura" selected={page === 'capture'} onclick={() => (page = 'capture')} />
    <NavItem {compact} icon="edit" label="Editor" selected={page === 'editor'} onclick={() => (page = 'editor')} />
    <NavItem {compact} icon="history" label="Historial" selected={page === 'history'} onclick={() => (page = 'history')} />
    <NavItem {compact} icon="cloud" label="Compartir" selected={page === 'icons'} onclick={() => (page = 'icons')} />
    <div class="grow"></div>
    <NavItem {compact} icon="news" label="Novedades" badge="hay novedades" selected={page === 'news'} onclick={() => (page = 'news')} />
    <NavItem {compact} icon="settings" label="Configuración" selected={page === 'settings'} onclick={() => (page = 'settings')} />
  </nav>
  <main>
  {#if page === 'settings'}
    <h1 class="t-title">Configuración</h1>
    {#if info}<InfoBar title="Actualización lista" message="La versión 1.2.0 se instala al reiniciar." onclose={() => (info = false)}>{#snippet action()}<Button>Reiniciar ahora</Button>{/snippet}</InfoBar>{/if}
    <SettingsGroup title="General">
      <SettingsCard icon="keyboard" title="Atajo de la interfaz Completa" description="Abre la ventana con todas las opciones"><HotkeyRecorder label="Interfaz Completa" bind:value={hk} onchange={v => note('hk:' + v)} onrecording={r => note('rec:' + r)} /></SettingsCard>
      <SettingsCard icon="folder" title="Guardar capturas automáticamente" description="Imágenes\Capturas"><Toggle bind:checked={on} /></SettingsCard>
      <SettingsCard icon="theme" title="Tema de la aplicación" description="Usa el tema del sistema"><Select bind:value={theme} onchange={v => note('sel:' + v)} options={[{ value: 'system', label: 'Usar el del sistema' }, { value: 'light', label: 'Claro' }, { value: 'dark', label: 'Oscuro' }]} /></SettingsCard>
      <SettingsCard icon="upload" title="Copiar el enlace al subir" description="El enlace queda listo en el portapapeles"><Toggle bind:checked={off} /></SettingsCard>
      <SettingsCard icon="image" title="Calidad de JPG"><Slider bind:value={vol} min={10} max={100} format={v => v + ' %'} /></SettingsCard>
      <SettingsCard icon="timer" title="Capturas guardadas" description="Las más viejas se borran al superar el límite"><NumberBox bind:value={n} min={0} max={5000} onchange={v => note('num:' + v)} /></SettingsCard>
      <SettingsCard icon="info" title="Licencias" description="Componentes de terceros" onclick={() => note('card')} />
    </SettingsGroup>
    <div class="row pad"><Button variant="accent" onclick={() => (dlg = true)}>Guardar cambios</Button><Button>Cancelar</Button><Button variant="danger" icon="delete" onclick={() => (del = true)}>Eliminar</Button><Button disabled>Deshabilitado</Button></div>
  {:else if page === 'icons'}
    <h1 class="t-title">Íconos</h1>
    <div class="icons">{#each Object.keys(icons) as r (r)}<div class="ico1"><Icon name={r as IconRole} /><Icon name={r as IconRole} size={20} /><span class="t-caption">{r}</span></div>{/each}</div>
  {:else if page === 'history'}
    <EmptyState icon="history" title="Todavía no hay capturas" text="Las que hagas van a aparecer acá para volver a copiarlas, editarlas o compartirlas.">{#snippet action()}<Button variant="accent" icon="capture">Nueva captura</Button>{/snippet}</EmptyState>
  {:else}
    <h1 class="t-title">Controles</h1>
    <div class="grid">
      <div class="row"><Button icon="copy">Copiar</Button><Button variant="accent" icon="save" shortcut="Control+S" tooltip="Guardar en Imágenes">Guardar</Button><Button variant="subtle" icon="link">Copiar enlace</Button><Button icon="settings" label="Opciones" /><Button busy>Subiendo</Button><Button variant="accent" busy>Subiendo</Button>
        <Menu label="Retardo">{#snippet trigger(p)}<Button {...p} icon="timer" chevron>Retardo</Button>{/snippet}{#each [0, 3, 5, 10] as d (d)}<MenuItem radio checked={delay === d} label={d ? `${d} segundos` : 'Sin retardo'} shortcut={`Control+${d}`} onclick={() => { delay = d; note('menu:' + d) }} />{/each}<MenuSeparator /><MenuItem icon="cursor" label="Incluir puntero" checked={cur} keepOpen onclick={() => (cur = !cur)} /><MenuItem icon="open" label="Abrir carpeta" disabled onclick={() => {}} /><MenuItem icon="delete" danger label="Eliminar" onclick={() => (del = true)} /></Menu></div>
      <div class="row"><Button disabled icon="copy">Copiar</Button><Button disabled variant="accent">Guardar</Button><Button disabled variant="subtle" icon="link">Enlace</Button><Toggle disabled checked label="Uno" /><Toggle disabled label="Dos" /><Checkbox disabled checked label="Opción" /><NumberBox disabled value={3} label="N" /><Slider disabled value={40} label="S" /></div>
      <div class="row"><Checkbox bind:checked={chk} label="Mostrar la lupa" /><Checkbox label="Líneas guía" description="Cruzan toda la pantalla" /><Toggle bind:checked={on} label="Prueba" /><Toggle bind:checked={off} label="Prueba 2" showText={false} /></div>
      <div class="row"><TextBox width={220} label="Nombre" placeholder="Captura {'{fecha}'}" /><TextBox width={220} label="URL" value="ftp://mal" error="La dirección tiene que empezar con https://" /><TextBox width={180} label="Clave" type="password" icon="key" value="secreto" /><NumberBox label="Grosor" unit="px" bind:value={n} min={1} max={40} /></div>
      <TextBox multiline label="Texto" value={'Texto reconocido\nen dos líneas'} />
      <div class="row"><SegmentedControl label="Formato" bind:value={seg} options={[{ value: 'png', label: 'PNG' }, { value: 'jpg', label: 'JPG' }, { value: 'pdf', label: 'PDF' }]} /><SegmentedControl iconOnly label="Alinear" value="a" options={[{ value: 'a', label: 'Copiar', icon: 'copy' }, { value: 'b', label: 'Guardar', icon: 'save' }]} /><Slider label="Grosor" bind:value={n} min={1} max={40} format={v => v + ' px'} /><Kbd shortcut="Control+Shift+Up" /></div>
      <div class="row"><ColorSwatches bind:value={col} onchange={c => note('col:' + c)} /></div>
      <Toolbar label="Herramientas">{#each ['select', 'crop', 'rect', 'ellipse', 'arrow', 'line', 'pen', 'highlight', 'text', 'callout', 'step', 'stamp', 'redact'] as t (t)}<IconButton icon={t as IconRole} label={t} shortcut={t[0]!.toUpperCase()} pressed={tool === t} onclick={() => (tool = t)} />{/each}<ToolbarSeparator /><IconButton icon="undo" label="Deshacer" shortcut="Control+Z" /><IconButton icon="redo" label="Rehacer" shortcut="Control+Y" disabled /></Toolbar>
      <InfoBar kind="success" title="Listo" message="La captura se guardó." /><InfoBar kind="warning" message="El enlace vence en 3 días." onclose={() => {}} /><InfoBar kind="error" title="No se pudo subir" message="El servidor respondió 503. Probá de nuevo en unos minutos." />
      <ProgressBar label="Subiendo" value={64} /><ProgressBar label="Esperando" />
    </div>
  {/if}
  </main>
</div>
<Dialog bind:open={dlg} title="¿Guardar los cambios?" primary={{ label: 'Guardar', onclick: () => { note('saved') } }} secondary={{ label: 'No guardar', onclick: () => {} }}><p>La captura tiene anotaciones sin guardar.</p></Dialog>
<Dialog bind:open={del} title="¿Eliminar 3 capturas?" primary={{ label: 'Eliminar', danger: true, onclick: async () => { throw new Error('No se pudo borrar el archivo porque otro programa lo está usando. Cerralo y probá de nuevo.') } }}><p>No se pueden recuperar. Los archivos guardados en la carpeta no se tocan.</p></Dialog>
<style>
  .tb { height: var(--titlebar-h); display: flex; align-items: center; padding-left: 6px; }
  .ico { margin: 0 16px 0 12px; color: var(--accent-fill); display: inline-flex; } .name { color: var(--text-1); } .srch { margin: 0 auto; width: min(360px, 34vw); } .room { width: 138px; }
  .m { display: flex; height: calc(100vh - var(--titlebar-h)); } nav { width: var(--nav-w); padding: 3px 0 4px; display: flex; flex-direction: column; flex: none; } nav.compact { width: var(--nav-compact); } .grow { flex: 1; }
  main { flex: 1; min-width: 0; background: var(--layer); border: 1px solid var(--card-stroke); border-width: 1px 0 0 1px; border-radius: 8px 0 0 0; overflow: auto; padding: 24px 36px; }
  h1 { margin-bottom: 16px; } main :global(.group) { margin-top: 16px; }
  .row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; } .pad { margin-top: 24px; } .grid { display: flex; flex-direction: column; gap: 14px; max-width: 1000px; }
  .icons { display: grid; grid-template-columns: repeat(auto-fill, 150px); gap: 10px; } .ico1 { display: flex; gap: 8px; align-items: center; }
</style>
