<script lang="ts">
  import { Icon, IconButton, dimensions, expiry, fullDate, relativeDate } from '../../common'
  import type { HistoryItem } from '../../../shared/types'
  import { clock } from '../lib/clock.svelte'
  import { modeName } from '../lib/modes'
  import { sentence } from '../lib/text'

  let { item, index, selected, selecting, focusable, open, onpress, oncheck, onmenu }: {
    item: HistoryItem; index: number; selected: boolean; /** Hay una selección en curso: un clic agrega o quita. */ selecting: boolean
    focusable: boolean; /** Es la que está en el editor. */ open: boolean
    onpress: (e: MouseEvent) => void; oncheck: (shift: boolean) => void; onmenu: (at: { x: number; y: number }) => void
  } = $props()

  const name = $derived(item.title || item.app || modeName(item.mode))
  const link = $derived(!item.url ? null : item.expiresAt ? `Tiene un enlace que ${expiry(item.expiresAt)}`.replace('que vencido', 'vencido') : 'Tiene un enlace')
  const label = $derived([name, fullDate(item.createdAt), dimensions(item.width, item.height), item.tags.length && `etiquetas: ${item.tags.join(', ')}`, link].filter(Boolean).join('. '))
  function below(e: MouseEvent & { currentTarget: HTMLElement }): void {
    const r = e.currentTarget.getBoundingClientRect()
    onmenu({ x: r.left, y: r.bottom + 4 })
  }
</script>

<div
  class={{ cell: true, selected, selecting, open }} role="gridcell" tabindex="-1" aria-selected={selected}
  oncontextmenu={e => { e.preventDefault(); onmenu(e.clientX || e.clientY ? { x: e.clientX, y: e.clientY } : { x: 80, y: 120 }) }}
>
  <button type="button" class="main" data-index={index} tabindex={focusable ? 0 : -1} aria-label={label} onclick={onpress}>
    <span class="pic">{#if item.thumb}<img src={item.thumb} alt="" decoding="async" />{:else}<Icon name="image" size={20} />{/if}</span>
    <span class="name ellipsis">{name}</span>
    <span class="t-caption line">
      <span class="ellipsis">{sentence(relativeDate(item.createdAt, clock.now))} · {dimensions(item.width, item.height)}</span>
      {#if item.url}<Icon name="link" label={link ?? ''} />{/if}
      {#if item.tags.length}<Icon name="tag" label="Etiquetas: {item.tags.join(', ')}" />{/if}
    </span>
  </button>
  <label class="tick"><input type="checkbox" checked={selected} tabindex="-1" aria-label="Seleccionar {name}" onclick={e => oncheck(e.shiftKey)} /><span class="mark"><Icon name="check" /></span></label>
  <span class="more"><IconButton icon="more" label="Más acciones" tabindex={-1} onclick={below} /></span>
</div>

<style>
  .cell { position: relative; flex: none; width: var(--card-w); height: 100%; }
  .main {
    display: flex; flex-direction: column; width: 100%; height: 100%; padding: 6px; text-align: start; color: var(--text-1);
    background: var(--card); background-clip: padding-box; border: 1px solid var(--card-stroke); border-radius: var(--radius-overlay); transition: background-color var(--dur-faster);
  }
  .main:hover { background-color: color-mix(in srgb, var(--card), var(--text-1) 4%); }
  .selected .main { border-color: var(--accent-fill); box-shadow: inset 0 0 0 1px var(--accent-fill); }
  .pic { flex: 1; min-height: 0; display: grid; place-items: center; padding: 6px; border-radius: 4px; background: var(--control-alt); color: var(--text-2); overflow: hidden; }
  img { max-width: 100%; max-height: 100%; min-height: 0; border-radius: 2px; box-shadow: 0 0 0 1px var(--card-stroke), 0 1px 4px rgb(0 0 0 / .16); }
  .name { padding: 6px 4px 0; }
  .open .name { font-weight: 600; }
  .line { display: flex; align-items: center; gap: 6px; padding: 0 4px 2px; --icon: 12px; }
  .line > .ellipsis { flex: 1; }
  .tick { position: absolute; inset: 6px auto auto 6px; display: grid; place-items: center; width: 32px; height: 32px; opacity: 0; transition: opacity var(--dur-faster); }
  .more { position: absolute; inset: 9px 9px auto auto; opacity: 0; --icon-button: 28px; border-radius: var(--radius-control); background: var(--surface-solid); box-shadow: 0 0 0 1px var(--surface-stroke); transition: opacity var(--dur-faster); }
  .cell:is(:hover, :focus-within) :is(.tick, .more), .selecting .tick { opacity: 1; }
  .tick input { appearance: none; width: 20px; height: 20px; border-radius: 4px; border: 1px solid var(--stroke-strong); background: var(--surface-solid); }
  .tick input:checked { background: var(--accent-fill); border-color: transparent; }
  .mark { position: absolute; display: grid; place-items: center; color: var(--on-accent); opacity: 0; pointer-events: none; --icon: 14px; }
  input:checked + .mark { opacity: 1; }
  @media (hover: none) { .tick, .more { opacity: 1; } }
  @media (forced-colors: active) { .main, .tick input, .mark { forced-color-adjust: none; } }
</style>
