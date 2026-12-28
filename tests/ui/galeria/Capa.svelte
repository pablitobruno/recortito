<script lang="ts">
  import { Button, IconButton, Menu, MenuItem, MenuSeparator, Toolbar, ToolbarSeparator, Flyout, ColorSwatches, Slider, Select, type IconRole } from '../../../src/renderer/common'
  const bg = new URLSearchParams(location.search).get('bg') ?? 'stripes'
  let mode = $state('region'), col = $state('#e81123'), w = $state(4), size = $state(20), hits = $state(0)
  const modes: [string, IconRole, string, string][] = [['region', 'region', 'Rectángulo', 'R'], ['window', 'window', 'Ventana', 'V'], ['fullscreen', 'fullscreen', 'Pantalla completa', 'P'], ['freehand', 'freehand', 'Forma libre', 'L']]
  const now = $derived(modes.find(m => m[0] === mode)!)
  let esc = $state(0)
</script>
<svelte:window onkeydown={e => { if (e.key === 'Escape') esc++ }} />
<div class="bg {bg}" onpointerdown={() => hits++} role="presentation" data-hits={hits} data-esc={esc}><b>FONDO DE PRUEBA 1 2 3 4 5 6 7 8 9 A B C D</b></div>
<Toolbar floating label="Captura" class="top">
  <IconButton icon="capture" label="Foto" pressed />
  <IconButton icon="qr" label="Leer texto y códigos" shortcut="T" />
  <ToolbarSeparator />
  <Menu label="Modo">{#snippet trigger(p)}<Button {...p} variant="subtle" icon={now[1]} chevron>{now[2]}</Button>{/snippet}{#each modes as m (m[0])}<MenuItem icon={m[1]} label={m[2]} shortcut={m[3]} onclick={() => (mode = m[0])} />{/each}<MenuSeparator /><MenuItem icon="delete" danger label="Descartar" onclick={() => {}} /></Menu>
  <Select subtle label="Tamaño" bind:value={size} options={[{ value: 12, label: '12' }, { value: 20, label: '20' }, { value: 32, label: '32' }]} />
  <ToolbarSeparator />
  <Flyout label="Color y grosor">{#snippet trigger(p)}<IconButton {...p} icon="pen" label="Color y grosor" />{/snippet}<div class="col"><ColorSwatches bind:value={col} columns={6} /><Slider label="Grosor" bind:value={w} min={1} max={40} format={v => v + ' px'} /><Button variant="danger">Quitar</Button></div></Flyout>
  <IconButton icon="undo" label="Deshacer" disabled />
  <Button variant="accent" icon="copy">Copiar</Button>
  <ToolbarSeparator />
  <IconButton icon="close" label="Cerrar" shortcut="Escape" />
</Toolbar>
<style>
  .bg { position: fixed; inset: 0; font-size: 34px; padding-top: 150px; color: #fff; } .stripes { background: linear-gradient(90deg, #e23b3b 25%, #ffd23f 25% 50%, #1fa35b 50% 75%, #2554d6 75%); } .white { background: #fff; color: #000; } .black { background: #000; }
  .checker { background: repeating-conic-gradient(#000 0 25%, #fff 0 50%) 0 0 / 160px 160px; }
  :global(.top) { position: absolute; left: 50%; translate: -50% 0; top: var(--bar-top); bottom: var(--bar-bottom); }
  .col { display: flex; flex-direction: column; gap: 12px; }
</style>
