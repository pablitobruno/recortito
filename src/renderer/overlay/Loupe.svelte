<script lang="ts">
  import type { Pt } from '../../shared/doc'
  import { Icon } from '../common'
  import { colorFormats, formatColor } from './color'
  import { lite } from './lite.svelte'
  import { placeLoupe } from './place'

  let { at }: { at: Pt } = $props()
  const ROWS = 11, CELL = 10
  let canvas: HTMLCanvasElement
  let w = $state(0), h = $state(0)

  const { k } = lite
  const cell = Math.max(4, Math.round(CELL * k))
  const picking = $derived(lite.choice.purpose === 'color')
  // Con los cuatro formatos a la vista hace falta más ancho; siempre impar, para que haya un píxel en el centro
  const cols = $derived(picking ? 19 : 15)
  const color = $derived(lite.colorAt(at))
  const pos = $derived(placeLoupe({ x: (at.x + .5) / k, y: (at.y + .5) / k }, { w, h }, lite.view))

  $effect(() => {
    const ctx = canvas.getContext('2d')!, { width, height } = canvas, cx = cols >> 1, cy = ROWS >> 1
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, width, height)
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(lite.frame, at.x - cx, at.y - cy, cols, ROWS, 0, 0, width, height)
    ctx.fillStyle = 'rgb(128 128 128 / .32)'
    for (let i = 1; i < cols; i++) ctx.fillRect(i * cell, 0, 1, height)
    for (let i = 1; i < ROWS; i++) ctx.fillRect(0, i * cell, width, 1)
    const lw = Math.max(1, Math.round(k))
    ctx.lineWidth = lw
    for (const [c, d] of [['#fff', lw / 2], ['#000', lw * 1.5]] as const) {
      ctx.strokeStyle = c
      ctx.strokeRect(cx * cell - d, cy * cell - d, cell + 2 * d, cell + 2 * d)
    }
  })
</script>

<div class="loupe" bind:offsetWidth={w} bind:offsetHeight={h} style:left="{pos.x}px" style:top="{pos.y}px" style:visibility={w ? 'visible' : 'hidden'} aria-hidden="true">
  <canvas bind:this={canvas} width={cols * cell} height={ROWS * cell} style:width="{cols * cell / k}px" style:height="{ROWS * cell / k}px"></canvas>
  <div class="info">
    {#if lite.copied}
      <div class="row"><Icon name="check" /><b>Copiado</b></div>
      <div class="row value">{lite.copied}</div>
    {:else}
      <div class="row"><span class="chip" style:background={formatColor(color, 'hex')}></span><b>{formatColor(color, picking ? lite.choice.format : 'hex')}</b></div>
      {#if picking}
        {#each colorFormats.filter(f => f.value !== lite.choice.format) as f (f.value)}<div class="row value">{formatColor(color, f.value)}</div>{/each}
      {/if}
      <div class="row value">{at.x}, {at.y}</div>
    {/if}
  </div>
</div>
{#if lite.copied}<div class="sr-only" role="status">Color copiado: {lite.copied}</div>{/if}

<style>
  .loupe {
    position: fixed; overflow: hidden; border-radius: var(--radius-overlay); pointer-events: none; color: #fff; background: rgb(28 28 28 / .94);
    box-shadow: 0 0 0 1px rgb(255 255 255 / .28), 0 0 0 2px rgb(0 0 0 / .3), 0 8px 16px rgb(0 0 0 / .3);
  }
  canvas { display: block; }
  .info { padding: 6px 10px 8px; font: var(--type-caption); font-variant-numeric: tabular-nums; }
  .row { display: flex; align-items: center; gap: 6px; min-height: 18px; white-space: nowrap; }
  .value { color: rgb(255 255 255 / .77); }
  b { font-weight: 600; }
  .chip { width: 12px; height: 12px; border-radius: 3px; box-shadow: inset 0 0 0 1px rgb(255 255 255 / .4); }
</style>
