<script lang="ts">
  import type { Rect } from '../../shared/doc'
  import { dirs, resizeRect, type Corner } from '../editor/geometry'
  import { lite } from './lite.svelte'
  import { moveRect } from './pick'

  // El interior mueve la selección solo mientras no haya una herramienta elegida: con una, ahí se dibuja.
  let { movable = true }: { movable?: boolean } = $props()
  const names: Record<Corner, string> = { nw: 'arriba a la izquierda', n: 'arriba', ne: 'arriba a la derecha', e: 'derecha', se: 'abajo a la derecha', s: 'abajo', sw: 'abajo a la izquierda', w: 'izquierda' }
  const cursors: Record<Corner, string> = { nw: 'nwse', se: 'nwse', ne: 'nesw', sw: 'nesw', n: 'ns', s: 'ns', e: 'ew', w: 'ew' }
  // Los lados van primero: en una selección chica las esquinas quedan encima
  const ids: Corner[] = ['n', 'e', 's', 'w', 'nw', 'ne', 'se', 'sw']
  const r = $derived(lite.onScreen)
  let tool = $state(lite.stage?.tool ?? 'select')
  $effect(() => {
    const { stage } = lite
    tool = stage?.tool ?? 'select'
    return stage?.on('tool', t => { tool = t })
  })

  let from: { x: number; y: number; rect: Rect; id: Corner | 'move' } | null = null
  function down(e: PointerEvent & { currentTarget: HTMLElement }, id: Corner | 'move'): void {
    if (e.button !== 0 || lite.busy) return
    e.currentTarget.setPointerCapture(e.pointerId)
    from = { x: e.clientX, y: e.clientY, rect: lite.crop, id }
  }
  function move(e: PointerEvent): void {
    if (!from) return
    const d = { x: Math.round((e.clientX - from.x) * lite.k), y: Math.round((e.clientY - from.y) * lite.k) }
    if (!lite.adjusting && !d.x && !d.y) return
    lite.adjusting = true
    lite.setCrop(from.id === 'move' ? moveRect(from.rect, d, lite.size) : resizeRect(from.rect, from.id, d, { ratio: e.shiftKey, centre: e.altKey }))
  }
  function up(): void { from = null; lite.adjusting = false }
  const events = (id: Corner | 'move') => ({ onpointermove: move, onpointerup: up, onpointercancel: up, onpointerdown: (e: PointerEvent & { currentTarget: HTMLElement }) => down(e, id) })
</script>

<!-- Con otra herramienta, lo que se arrastra cerca del borde es un dibujo. -->
{#if r && tool === 'select'}
  {#if movable}
    <div class="move" role="presentation" style:left="{r.x}px" style:top="{r.y}px" style:width="{r.w}px" style:height="{r.h}px" {...events('move')}></div>
  {/if}
  {#each ids.map(id => ({ id, d: dirs[id] })) as { id, d } (id)}
    {#if d.x && d.y || (d.x ? r.h : r.w) > 44}
      <!-- Con el teclado, las flechas mueven la selección y Ctrl más flechas la estiran. -->
      <div
        class={{ handle: true, wide: !d.x, tall: !d.y }} role="presentation" title="Ajustar {names[id]}" style:cursor="{cursors[id]}-resize"
        style:left="{r.x + r.w * (d.x + 1) / 2}px" style:top="{r.y + r.h * (d.y + 1) / 2}px" style:--long="{(d.x ? r.h : r.w) - 24}px" {...events(id)}
      ></div>
    {/if}
  {/each}
{/if}

<style>
  .move { position: fixed; cursor: move; touch-action: none; }
  .handle { position: fixed; width: 24px; height: 24px; translate: -50% -50%; display: grid; place-items: center; touch-action: none; }
  .wide { width: var(--long); height: 12px; }
  .tall { height: var(--long); width: 12px; }
  .handle::after { content: ''; width: 10px; height: 10px; border-radius: 50%; background: #fff; border: 1.5px solid var(--accent-fill); box-shadow: 0 0 0 1.5px rgb(0 0 0 / .22); }
</style>
