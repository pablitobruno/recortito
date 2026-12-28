<script lang="ts">
  import { onMount } from 'svelte'
  import { newDoc } from '../../shared/doc'
  import type { Settings } from '../../shared/settings'
  import { call } from '../common'
  import { fromPixels, type BaseImage } from '../editor/scene'
  import { Stage } from '../editor/stage'
  import { defaultStyle } from '../editor/style'
  import { lite, reason, type Shot } from './lite.svelte'

  let { shot }: { shot: Shot } = $props()
  let holder = $state.raw<HTMLDivElement>()
  const at = $derived(lite.onScreen)
  /** El editor libre deja este borde alrededor de la imagen: se le da de más para que la imagen caiga justo en su marco. */
  const ROOM = 24
  const room = $derived(shot.loose ? ROOM : 0)

  onMount(() => {
    let closed = false, base: BaseImage | null = null, stage: Stage | null = null, pending: Settings['editor'] | null = null, timer = 0
    const save = (): void => {
      clearTimeout(timer)
      if (pending) call('settings:set', { editor: pending }).catch(e => console.error('No se guardaron las preferencias del editor.', e))
      pending = null
    }
    const open = async (): Promise<void> => {
      base = await fromPixels(shot.base)
      if (closed) { base.close(); return }
      stage = new Stage(holder!, {
        base, doc: { ...newDoc(base.width, base.height), crop: lite.crop }, mode: shot.loose ? 'free' : 'fixed', tool: 'select', style: defaultStyle(lite.settings?.editor),
        scaleFactor: lite.begin?.scaleFactor ?? devicePixelRatio, label: 'Captura', accent: lite.accent, keys: false
      })
      stage.on('change', d => lite.docChanged(d))
      // Un deslizador avisa decenas de veces: se guarda cuando se queda quieto
      stage.on('defaults', d => { pending = d; clearTimeout(timer); timer = window.setTimeout(save, 400) })
      // El editor dibuja su propio foco. Al terminar un texto lo suelta: el marco solo le sirve a quien recorre con Tab
      const { canvas } = stage
      canvas.classList.add('no-ring')
      stage.on('editing', on => { if (!on) queueMicrotask(() => canvas.blur()) })
      lite.stage = stage
    }
    open().catch(e => { if (!closed) lite.problem = reason(e) })
    return () => {
      closed = true
      save()
      if (lite.stage === stage) lite.stage = null
      stage?.destroy()
      base?.close()
    }
  })
  $effect(() => lite.stage?.setAccent(lite.accent))
</script>

{#if at}
  {#if shot.loose}<div class="loose" style:left="{at.x}px" style:top="{at.y}px" style:width="{at.w}px" style:height="{at.h}px"></div>{/if}
  <div class="holder" bind:this={holder} style:left="{at.x - room}px" style:top="{at.y - room}px" style:width="{at.w + 2 * room}px" style:height="{at.h + 2 * room}px"></div>
{/if}

<style>
  .holder, .loose { position: fixed; }
  .loose { box-shadow: 0 0 0 1px rgb(255 255 255 / .8), 0 0 0 2px rgb(0 0 0 / .35), 0 16px 48px rgb(0 0 0 / .5); }
</style>
