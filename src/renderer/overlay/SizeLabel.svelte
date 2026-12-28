<script lang="ts">
  import { dimensions } from '../common'
  import { lite } from './lite.svelte'

  // Mientras se elige mide el arrastre; después, la imagen que se va a entregar.
  const css = $derived.by(() => {
    if (lite.shot) return lite.onScreen
    const r = lite.region, { k } = lite
    return r && { x: r.x / k, y: r.y / k, w: r.w / k, h: r.h / k }
  })
  const size = $derived(lite.shot ? lite.crop : lite.region)
  const above = $derived(css !== null && css.y >= 30)
</script>

{#if css && size && lite.begin?.intent !== 'direct' || (css && size && lite.drag)}
  <div class={{ size: true, 't-caption': true, above }} style:left="{Math.max(4, css!.x)}px" style:top="{above ? css!.y : Math.max(0, css!.y)}px">{dimensions(size!.w, size!.h)}</div>
{/if}

<style>
  /* Siempre oscura: va sobre la imagen, no sobre la interfaz. */
  .size {
    position: fixed; margin: 6px; padding: 2px 8px; border-radius: 4px; background: rgb(0 0 0 / .78); color: #fff; font-variant-numeric: tabular-nums; pointer-events: none;
  }
  .above { margin: 0; translate: 0 calc(-100% - 6px); }
</style>
