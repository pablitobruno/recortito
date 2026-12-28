<script lang="ts">
  import { flip } from 'svelte/animate'
  import { Checkbox, Icon, IconButton, type IconRole } from '../../common'
  import type { Settings } from '../../../shared/settings'
  import { app } from '../lib/app.svelte'

  type Direct = Settings['direct'][number]
  const names: Record<Direct, { icon: IconRole; label: string; text: string }> = {
    copy: { icon: 'copy', label: 'Copiar la imagen', text: 'Queda lista para pegar' },
    save: { icon: 'save', label: 'Guardar en la carpeta', text: 'Con el nombre automático' },
    upload: { icon: 'link', label: 'Subir y copiar enlace', text: 'Al servicio elegido en Compartir. Reemplaza a la imagen en el portapapeles.' },
    pin: { icon: 'pin', label: 'Fijar en la pantalla', text: 'Queda siempre a la vista' },
    edit: { icon: 'edit', label: 'Abrir en el editor', text: 'En esta ventana' }
  }
  const all = Object.keys(names) as Direct[]
  const on = $derived(app.settings.direct)
  /** Primero las elegidas, en su orden; después las demás. */
  const rows = $derived([...on, ...all.filter(a => !on.includes(a))])

  const save = (direct: Direct[]): void => { void app.change({ direct }) }
  const toggle = (a: Direct): void => save(on.includes(a) ? on.filter(x => x !== a) : [...on, a])
  function move(a: Direct, by: -1 | 1): void {
    const next = [...on], i = next.indexOf(a), j = i + by
    if (i < 0 || j < 0 || j >= next.length) return
    ;[next[i], next[j]] = [next[j]!, next[i]!]
    save(next)
  }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
</script>

<ol class="list" aria-label="Acciones automáticas en orden">
  {#each rows as a (a)}
    {const i = $derived(on.indexOf(a))}
    <li animate:flip={{ duration: reduced ? 0 : 160 }} class={{ off: i < 0 }}>
      <span class="n t-caption" aria-hidden="true">{i < 0 ? '' : i + 1}</span>
      <Checkbox checked={i >= 0} onchange={() => toggle(a)} description={names[a].text}><span class="label"><Icon name={names[a].icon} />{names[a].label}</span></Checkbox>
      <span class="gap"></span>
      {#if i >= 0 && on.length > 1}
        <IconButton icon="chevron-up" label="Subir «{names[a].label}»" disabled={i === 0} onclick={() => move(a, -1)} />
        <IconButton icon="chevron-down" label="Bajar «{names[a].label}»" disabled={i === on.length - 1} onclick={() => move(a, 1)} />
      {/if}
    </li>
  {/each}
</ol>
{#if !on.length}<p class="t-caption none">{app.settings.history.enabled ? 'Sin acciones, las capturas directas solo quedan en el historial.' : 'Sin acciones y con el historial apagado, las capturas directas no quedan en ningún lado.'}</p>{/if}

<style>
  .list { background: var(--setting-bg); background-clip: padding-box; border: 1px solid var(--setting-stroke); border-radius: var(--setting-radius); }
  li { display: flex; align-items: center; min-height: 56px; padding: 4px 12px 4px 0; }
  li + li { border-top: 1px solid var(--divider); }
  .n { width: 42px; text-align: center; font-variant-numeric: tabular-nums; }
  .label { display: inline-flex; align-items: center; gap: var(--space-2); }
  .gap { flex: 1; }
  .none { padding: var(--space-2) 2px 0; }
</style>
