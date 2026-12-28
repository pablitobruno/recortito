<script lang="ts">
  import { onMount, untrack } from 'svelte'
  import type { Doc, Obj, Rect, Tool } from '../../shared/doc'
  import type { Settings } from '../../shared/settings'
  import type { Pixels } from '../../shared/types'
  import { fromPixels, type BaseImage } from './scene'
  import { Stage } from './stage'
  import type { Style } from './style'

  interface Props {
    /** Al cambiar la referencia se carga la imagen nueva con `doc`. */
    pixels: Pixels
    doc?: Doc | undefined
    mode?: 'free' | 'fixed'
    initialTool?: Tool
    initialStyle?: Style
    scaleFactor?: number
    label?: string
    accent?: string
    /** Null hasta que la imagen está lista. */
    stage?: Stage | null
    onchange?: (doc: Doc) => void
    onselection?: (objs: readonly Obj[]) => void
    ontool?: (tool: Tool) => void
    onhistory?: (h: { canUndo: boolean; canRedo: boolean }) => void
    onview?: (v: { zoom: number; fit: boolean }) => void
    oncrop?: (r: Rect | null) => void
    onediting?: (on: boolean) => void
    onstyle?: (s: Style) => void
    ondefaults?: (d: Settings['editor']) => void
    onready?: (stage: Stage) => void
    onerror?: (message: string) => void
  }

  let {
    pixels, doc, mode = 'free', initialTool, initialStyle, scaleFactor = 1, label, accent, stage = $bindable(null),
    onchange, onselection, ontool, onhistory, onview, oncrop, onediting, onstyle, ondefaults, onready, onerror
  }: Props = $props()

  let holder: HTMLDivElement
  let base: BaseImage | null = null
  let turn = 0

  const open = async (px: Pixels, from: Doc | undefined): Promise<void> => {
    const mine = ++turn
    try {
      const next = await fromPixels(px)
      // Mientras se preparaba, el editor se cerró o llegó otra imagen.
      if (mine !== turn) { next.close(); return }
      const old = base
      base = next
      if (stage) stage.load(next, from)
      else {
        const s = new Stage(holder, {
          base: next, doc: from, mode, scaleFactor,
          ...(initialTool ? { tool: initialTool } : {}), ...(initialStyle ? { style: initialStyle } : {}),
          ...(label ? { label } : {}), ...(accent ? { accent } : {})
        })
        s.on('change', d => onchange?.(d))
        s.on('selection', o => onselection?.(o))
        s.on('tool', t => ontool?.(t))
        s.on('history', h => onhistory?.(h))
        s.on('view', v => onview?.(v))
        s.on('crop', r => oncrop?.(r))
        s.on('editing', on => onediting?.(on))
        s.on('style', v => onstyle?.(v))
        s.on('defaults', d => ondefaults?.(d))
        stage = s
      }
      old?.close()
      onready?.(stage)
    } catch (e) {
      if (mine === turn) onerror?.(e instanceof Error ? e.message : String(e))
    }
  }

  $effect(() => {
    const px = pixels
    untrack(() => void open(px, doc))
  })
  $effect(() => { if (accent) stage?.setAccent(accent) })
  onMount(() => () => {
    turn++
    stage?.destroy()
    stage = null
    base?.close()
  })
</script>

<div class="editor" bind:this={holder}></div>

<style>
  .editor { position: relative; width: 100%; height: 100%; min-width: 0; min-height: 0; }
</style>
