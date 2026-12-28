<script lang="ts">
  import { onMount } from 'svelte'
  import { call, IconButton, on } from '../common'
  import { nextOpacity, nextZoom } from '../../shared/pin'
  import { drawnSize, loadPicture, type Paint } from './picture'

  let canvas: HTMLCanvasElement
  let original = $state.raw({ width: 0, height: 0 })
  let zoom = $state(1)
  let opacity = $state(1)
  let near = $state(false)
  let focused = $state(document.hasFocus())
  let moving = $state(false)
  let note = $state('')
  let room = $state.raw({ width: 0, height: 0, k: 1 })
  let paint: Paint | null = null
  let noteTimer = 0

  /** Lo que ocupa la imagen, en píxeles CSS: la ventana puede ser más grande si la captura es muy chica. */
  const view = $derived.by(() => {
    const { width, height } = drawnSize(original, room, zoom)
    return { w: width / room.k, h: height / room.k }
  })
  // En una captura muy chica solo entra el botón de cerrar; el resto sigue estando en el menú, el teclado y la rueda
  const roomy = $derived(view.w >= 150 && view.h >= 48)
  const tiny = $derived(view.w < 48 || view.h < 40)
  const shown = $derived((near || focused) && !tiny && !moving)

  const percent = (v: number): string => `${Math.round(v * 100)} %`
  function say(text: string): void {
    note = text
    clearTimeout(noteTimer)
    noteTimer = window.setTimeout(() => { note = '' }, 1200)
  }
  const failed = (e: unknown): void => { console.error(e); say('No se pudo') }

  function resize(): void {
    const k = devicePixelRatio
    room = { width: Math.round(innerWidth * k), height: Math.round(innerHeight * k), k }
    paint?.(canvas, { width: room.width, height: room.height }, zoom)
  }
  async function zoomTo(z: number): Promise<void> {
    if (z === zoom) return
    zoom = z
    say(percent(z))
    try { await call('pin:zoom', z) } catch (e) { failed(e) }
    resize() // a veces la ventana queda del mismo tamaño y no avisa
  }
  async function fade(value: number): Promise<void> {
    if (value === opacity) return
    opacity = value
    say(`Opacidad ${percent(value)}`)
    try { await call('pin:opacity', value) } catch (e) { failed(e) }
  }
  async function copy(): Promise<void> {
    try { await call('pin:copy'); say('Copiada') } catch (e) { failed(e) }
  }
  const close = (): void => { call('pin:close').catch(failed) }
  const menu = (): void => { call('pin:menu').catch(failed) }

  let rest = 0
  function wheel(e: WheelEvent): void {
    e.preventDefault()
    // Un panel táctil manda muchos pasos chicos: se juntan hasta completar uno de rueda
    rest += -e.deltaY / (e.deltaMode === 1 ? 3 : 100)
    const notches = Math.trunc(rest * 2) / 2
    if (!notches) return
    rest -= notches
    if (e.ctrlKey || e.metaKey) void fade(nextOpacity(opacity, Math.sign(notches) * Math.max(1, Math.abs(notches))))
    else void zoomTo(nextZoom(zoom, notches))
  }
  function onkeydown(e: KeyboardEvent): void {
    if (e.defaultPrevented) return
    const ctrl = (e.ctrlKey || e.metaKey) && !e.altKey
    if (e.key === 'Escape') close()
    else if (ctrl && e.key.toLowerCase() === 'c') void copy()
    else if (e.key === '+' || e.key === '=') void zoomTo(nextZoom(zoom, 2))
    else if (e.key === '-') void zoomTo(nextZoom(zoom, -2))
    else if (e.key === '0') void zoomTo(1)
    else if (e.key === 'ContextMenu' || e.key === 'F10' && e.shiftKey) menu()
    else return
    e.preventDefault()
  }

  let from: { x: number; y: number } | null = null
  const drag = (on: boolean): void => { moving = on; call('pin:drag', on).catch(failed) }
  function down(e: PointerEvent & { currentTarget: HTMLElement }): void {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    from = { x: e.screenX, y: e.screenY }
  }
  function move(e: PointerEvent): void {
    // Sin este margen, un doble clic con pulso movería la captura
    if (from && !moving && Math.hypot(e.screenX - from.x, e.screenY - from.y) >= 4) drag(true)
  }
  function drop(): void {
    from = null
    if (moving) drag(false)
  }

  onMount(() => {
    // La rueda tiene que poder cancelarse, y Svelte la registra como pasiva
    addEventListener('wheel', wheel, { passive: false })
    const off = on('pin:state', s => {
      if (s.zoom !== zoom) say(percent(s.zoom))
      if (s.opacity !== opacity) say(`Opacidad ${percent(s.opacity)}`)
      zoom = s.zoom
      opacity = s.opacity
      resize()
    })
    const load = async (): Promise<void> => {
      const pin = await call('pin:get')
      if (!pin) return
      paint = await loadPicture(pin.pixels)
      original = { width: pin.pixels.width, height: pin.pixels.height }
      zoom = pin.zoom
      opacity = pin.opacity
      resize()
    }
    load().catch(e => { console.error(e); say('No se pudo mostrar la captura') })
    return () => { removeEventListener('wheel', wheel); off() }
  })
</script>

<svelte:window {onkeydown} onresize={resize} onfocus={() => { focused = true }} onblur={() => { focused = false; drop() }} oncontextmenu={e => { e.preventDefault(); menu() }} />
<svelte:document onpointerenter={() => { near = true }} onpointerleave={() => { near = false }} />

<canvas bind:this={canvas} class={{ moving, loaded: original.width > 0 }} style:--w="{view.w}px" style:--h="{view.h}px" width="1" height="1" onpointerdown={down} onpointermove={move} onpointerup={drop} onpointercancel={drop} ondblclick={close}>Captura fijada de {original.width} por {original.height} píxeles</canvas>

<div class="image" style:width="{view.w}px" style:height="{view.h}px">
  <div class="frame" aria-hidden="true"></div>
  <div class={{ corner: true, shown }} role="group" aria-label="Captura fijada">
    <div class={{ tools: true, bare: !roomy }}>
      {#if roomy}
        <IconButton icon="copy" label="Copiar" shortcut="CommandOrControl+C" onclick={copy} />
        <IconButton icon="more" label="Más opciones" aria-haspopup="menu" onclick={menu} />
      {/if}
      <IconButton icon="close" label="Cerrar" shortcut="Escape" onclick={close} />
    </div>
  </div>
  {#if note}<div class="note" role="status">{note}</div>{/if}
</div>

<style>
  :global(body) { background: #000 !important; }
  canvas { position: fixed; left: 0; top: 0; width: 100vw; height: 100vh; display: block; cursor: grab; touch-action: none; }
  .moving { cursor: grabbing; }
  /* Lo de afuera de una captura de forma libre es transparente: sobre negro parecería un error. */
  .loaded { background: linear-gradient(#fff, #fff) 0 0 / var(--w) var(--h) no-repeat; }
  .image { position: fixed; left: 0; top: 0; pointer-events: none; }
  /* Sin marco del sistema, una captura blanca sobre un fondo blanco no se vería. */
  .frame { position: absolute; inset: 0; box-shadow: inset 0 0 0 1px rgb(128 128 128 / .55); }
  .corner { position: absolute; top: 0; right: 0; margin: 4px; opacity: 0; transition: opacity var(--dur-fast); }
  .shown, .corner:focus-within { opacity: 1; pointer-events: auto; }
  .tools {
    --icon-button: 28px; display: flex; gap: 2px; padding: 3px; border-radius: var(--radius-overlay); color: var(--text-1);
    background: var(--surface-solid); border: 1px solid var(--surface-stroke); box-shadow: 0 2px 6px rgb(0 0 0 / .26);
  }
  .bare { --icon-button: 24px; padding: 1px; }
  .note {
    position: absolute; left: 50%; bottom: 8px; translate: -50% 0; max-width: calc(100% - 8px); padding: 3px 10px; border-radius: 99px;
    background: rgb(0 0 0 / .78); color: #fff; font: var(--type-caption); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
</style>
