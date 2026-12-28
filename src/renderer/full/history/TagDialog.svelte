<script lang="ts">
  import { Dialog, Icon, TextBox, call } from '../../common'
  import type { HistoryItem } from '../../../shared/types'
  import { history } from '../lib/history.svelte'

  let { items, onclose }: { items: readonly HistoryItem[]; onclose: () => void } = $props()

  const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase()
  const tidy = (s: string): string => s.trim().replace(/\s+/g, ' ').slice(0, 40)
  // svelte-ignore state_referenced_locally
  const before = [...new Map(items.flatMap(i => i.tags).map(t => [t.toLowerCase(), t])).values()]
  let tags = $state([...before])
  let text = $state('')
  const all = $derived(items.length)
  const suggested = $derived(history.tags.filter(t => !tags.some(x => same(x, t)) && (!text.trim() || t.toLowerCase().includes(text.trim().toLowerCase()))).slice(0, 12))
  /** Etiquetas que solo tienen algunas de las elegidas: guardar no las reparte entre todas. */
  const partial = (t: string): boolean => before.some(b => same(b, t)) && !items.every(i => i.tags.some(x => same(x, t))) && !touched.some(x => same(x, t))
  let touched = $state<string[]>([])

  function add(raw: string): void {
    for (const t of raw.split(',').map(tidy).filter(Boolean)) {
      if (!tags.some(x => same(x, t))) tags.push(t)
      if (!touched.some(x => same(x, t))) touched.push(t)
    }
    text = ''
  }
  const drop = (t: string): void => { tags = tags.filter(x => !same(x, t)); touched = touched.filter(x => !same(x, t)) }

  async function save(): Promise<void> {
    add(text)
    for (const i of items) {
      const kept = i.tags.filter(t => tags.some(x => same(x, t)))
      const extra = tags.filter(t => !partial(t) && !kept.some(k => same(k, t)))
      if (extra.length || kept.length !== i.tags.length) await call('history:tag', i.id, [...kept, ...extra])
    }
  }
</script>

<Dialog open title={all === 1 ? 'Etiquetas' : `Etiquetas de ${all} capturas`} primary={{ label: 'Guardar', onclick: save }} {onclose}>
  <TextBox bind:value={text} label="Etiqueta nueva" placeholder="Escribí una etiqueta y apretá Enter" icon="tag" maxlength={200} onenter={add} />
  {#if tags.length}
    <ul class="chips" aria-label="Etiquetas puestas">
      {#each tags as t (t.toLowerCase())}
        <li><button type="button" class="chip on" aria-label="Quitar {t}" onclick={() => drop(t)}>{t}{#if partial(t)}<span class="some"> (algunas)</span>{/if}<Icon name="dismiss" /></button></li>
      {/each}
    </ul>
  {/if}
  {#if suggested.length}
    <p class="t-caption used">Ya usaste</p>
    <ul class="chips" aria-label="Etiquetas usadas antes">
      {#each suggested as t (t)}<li><button type="button" class="chip" aria-label="Agregar {t}" onclick={() => add(t)}><Icon name="plus" />{t}</button></li>{/each}
    </ul>
  {/if}
</Dialog>

<style>
  .chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: var(--space-3); }
  .chip { display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px; border: 1px solid var(--stroke-2); border-radius: 14px; color: var(--text-1); --icon: 12px; max-width: 320px; overflow: hidden; white-space: nowrap; }
  .chip:hover { background: var(--subtle-hover); }
  .chip.on { background: var(--control); }
  .chip.on:hover { background: var(--control-hover); }
  .some { color: var(--text-2); }
  .used { margin-top: var(--space-4); }
  .used + .chips { margin-top: 6px; }
</style>
