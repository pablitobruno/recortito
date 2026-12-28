<script lang="ts">
  import { untrack } from 'svelte'
  import Button from './Button.svelte'
  import IconButton from './IconButton.svelte'
  import { buildAccelerator, isModifierKey, keyOf, modifiersOf, originalKey, type Modifier } from '../accelerator'
  import { acceleratorText } from '../format'
  import { platform } from '../look'
  import { later, openLayer } from '../layers'

  let {
    value = $bindable(), onchange, onrecording, label, error, disabled = false, replaced = false
  }: {
    /** Atajo de Electron, o null si no hay ninguno. */
    value: string | null
    onchange?: (accelerator: string | null) => void
    /** Para suspender los atajos globales mientras se graba (`hotkeys:suspend`); si no, el propio atajo se dispararía. */
    onrecording?: (on: boolean) => void
    /** Acción a la que pertenece: «Captura rápida» */
    label: string
    /** Problema informado por main, por ejemplo que otro programa ya lo usa. */
    error?: string
    disabled?: boolean
    /** La app está reemplazando los atajos de Windows. */
    replaced?: boolean
  } = $props()

  const os = platform()
  const uid = $props.id()
  let recording = $state(false)
  let held = $state<Modifier[]>([])
  let problem = $state('')
  // Windows se queda con el keydown de Impr Pant y solo entrega el keyup, que puede llegar después de soltar los modificadores.
  let recent: { mods: Modifier[]; at: number } = { mods: [], at: 0 }
  const GRACE = 500

  const stop = (): void => { recording = false }
  function start(): void { problem = ''; held = []; recent = { mods: [], at: 0 }; recording = true }

  function accept(mods: Modifier[], key: string | null): void {
    const result = buildAccelerator(mods, key, os)
    if (!result.ok) { problem = result.reason; return }
    stop()
    if (result.accelerator !== value) { value = result.accelerator; onchange?.(result.accelerator) }
  }
  function keydown(e: KeyboardEvent): void {
    // Escape cancela: lo atiende la capa.
    if (e.key === 'Escape') return
    e.preventDefault(); e.stopImmediatePropagation()
    if (e.repeat) return
    held = modifiersOf(e, os)
    if (isModifierKey(e)) { problem = ''; return }
    if (!held.length && (e.key === 'Backspace' || e.key === 'Delete')) { clear(); return }
    accept(held, replaced ? originalKey(keyOf(e), held) : keyOf(e))
  }
  function keyup(e: KeyboardEvent): void {
    e.preventDefault(); e.stopImmediatePropagation()
    const now = modifiersOf(e, os)
    if (e.code === 'PrintScreen' || e.key === 'PrintScreen') {
      accept(now.length ? now : e.timeStamp - recent.at < GRACE ? recent.mods : [], 'PrintScreen')
      return
    }
    // Al soltarlos uno por uno se recuerda la combinación completa, no la última que quedó.
    if (now.length < held.length && (held.length >= recent.mods.length || e.timeStamp - recent.at > GRACE)) recent = { mods: held, at: e.timeStamp }
    else if (now.length < held.length) recent.at = e.timeStamp
    held = now
  }
  function clear(): void { stop(); problem = ''; if (value !== null) { value = null; onchange?.(null) } }

  $effect(() => {
    if (!recording || !box) return
    // untrack: el aviso puede leer estado de quien lo usa
    untrack(() => onrecording?.(true))
    addEventListener('keydown', keydown, true)
    addEventListener('keyup', keyup, true)
    addEventListener('blur', stop)
    const closeLayer = openLayer({ el: box, dismiss: stop })
    return () => {
      closeLayer()
      removeEventListener('keydown', keydown, true)
      removeEventListener('keyup', keyup, true)
      removeEventListener('blur', stop)
      later(() => onrecording?.(false))
    }
  })
  let box = $state<HTMLDivElement>()
  const message = $derived(problem || error)
</script>

<div class="rec" bind:this={box}>
  <div class="line">
    <!-- El nombre incluye el atajo: el dibujo de las teclas no se lee. -->
    <Button
      {disabled} label="{label}: {recording ? 'presioná el atajo nuevo' : value ? `${acceleratorText(value, os)}. Cambiar` : 'sin atajo. Asignar'}"
      aria-describedby={message ? `${uid}-m` : undefined} tooltip={recording ? undefined : 'Cambiar atajo'} class={recording ? 'recording' : undefined}
      onclick={() => (recording ? stop() : start())}
    >
      {#if recording}
        {#if held.length}{acceleratorText(held.join('+'), os)}{os === 'darwin' ? '' : ' + '}…{:else}Presioná el atajo…{/if}
      {:else if value}{acceleratorText(value, os)}{:else}Sin atajo{/if}
    </Button>
    {#if value && !recording}<IconButton icon="dismiss" label="Quitar atajo" {disabled} onclick={clear} />{/if}
  </div>
  {#if message}<p class="t-caption msg" id="{uid}-m" role="alert">{message}</p>
  {:else if recording}<p class="t-caption" role="status">Esc cancela. Retroceso lo quita.</p>{/if}
</div>

<style>
  .rec { display: flex; flex-direction: column; align-items: flex-end; gap: 4px; max-width: 320px; }
  .line { display: flex; align-items: center; gap: var(--space-1); }
  .rec p { text-align: end; }
  .msg { color: var(--critical); }
  .rec :global(.recording) { border-color: var(--accent-fill); min-width: 150px; }
</style>
