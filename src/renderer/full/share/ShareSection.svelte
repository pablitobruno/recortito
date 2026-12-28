<script lang="ts">
  import { tick, untrack } from 'svelte'
  import { Button, Dialog, Icon, InfoBar, SettingsCard, SettingsGroup, Toggle, call } from '../../common'
  import type { UploadHost } from '../../../shared/types'
  import Page from '../shell/Page.svelte'
  import Guide from './Guide.svelte'
  import KeyField from './KeyField.svelte'
  import S3Form from './S3Form.svelte'
  import { app } from '../lib/app.svelte'
  import { S3, consentsOf, factsOf, missingFor } from '../lib/hosts'
  import { guides } from '../lib/guides'
  import { attempt, notices, notify } from '../lib/notice.svelte'

  let hosts = $state.raw<readonly UploadHost[]>([])
  let keys = $state.raw<Readonly<Record<string, boolean>>>({})
  let importing = $state.raw<UploadHost | null>(null)
  let deleting = $state.raw<UploadHost | null>(null)
  let choosing = $state(false)
  let answering = $state(false)

  const share = $derived(app.settings.share)
  const selected = $derived(hosts.find(h => h.id === share.host))
  const missing = $derived(selected ? missingFor(selected, share.s3, !!keys[selected.id]) : null)

  async function load(): Promise<void> {
    const list = await call('share:hosts')
    const has = await Promise.all(list.map(h => h.needsKey ? call('share:has-key', h.id) : false))
    keys = Object.fromEntries(list.map((h, i) => [h.id, has[i]!]))
    hosts = list
  }
  // Los destinos propios y los textos de S3 salen de la configuración
  $effect(() => { void app.settings.share; void attempt(load) })

  let list = $state<HTMLElement>()
  /** Con algo por completar, lo que sigue suele quedar más abajo de lo que se ve. */
  const host = $derived(share.host), short = $derived(missing !== null), ready = $derived(hosts.length > 0)
  $effect(() => {
    const id = app.peek || (short ? host : '')
    if (id && ready) untrack(() => void reveal(id))
  })
  let bar = $state<HTMLElement>()
  /** Alto del aviso que queda fijo arriba y taparía lo que se muestra. */
  let high = $state(0)
  async function reveal(id: string): Promise<void> {
    await tick()
    high = bar?.offsetHeight ?? 0
    await tick()
    list?.querySelector(`[data-host="${CSS.escape(id)}"]`)?.parentElement?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }
  function choose(id: string): void {
    app.peek = ''
    if (id !== share.host) void app.change({ share: { host: id } })
  }

  async function pick(): Promise<void> {
    if (choosing) return
    choosing = true
    notices.settle()
    try { await attempt(async () => { importing = await call('share:import') }) } finally { choosing = false }
  }
  async function answer(ok: boolean): Promise<void> {
    if (answering) return
    answering = true
    try { await attempt(() => app.answer(ok)) } finally { answering = false }
  }
  async function add(host: UploadHost): Promise<void> {
    await call('share:add', host.id)
    await load()
    notify({ kind: 'success', text: `${host.name} quedó como destino` })
  }
  async function remove(host: UploadHost): Promise<void> {
    if (keys[host.id]) await call('share:set-key', host.id, '')
    const gone = consentsOf(host, share.accepted)
    await app.change({ share: {
      custom: share.custom.filter(h => h.id !== host.id), accepted: share.accepted.filter(id => !gone.includes(id)), ...(share.host === host.id ? { host: '' } : {})
    } })
  }
  const forget = (h: UploadHost): Promise<boolean> => {
    const gone = consentsOf(h, share.accepted)
    return app.change({ share: { accepted: share.accepted.filter(id => !gone.includes(id)) } })
  }
  function roving(e: KeyboardEvent & { currentTarget: HTMLElement }): void {
    const by = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]
    if (!by || !(e.target instanceof HTMLElement) || e.target.getAttribute('role') !== 'radio') return
    e.preventDefault()
    // Desde la que tiene el foco: puede no haber ninguna elegida
    const at = e.target.dataset.host, next = hosts[(hosts.findIndex(h => h.id === at) + by + hosts.length) % hosts.length]
    if (!next) return
    choose(next.id)
    e.currentTarget.querySelector<HTMLElement>(`[data-host="${next.id}"]`)?.focus()
  }
</script>

<Page title="Compartir">
  <p class="t-secondary lead">«Subir y copiar enlace» manda la captura al servicio que elijas acá. Antes de usar cada uno por primera vez se te pide permiso, y nunca se sube nada por su cuenta.</p>

  {#if app.waiting}
    <div class="ask" bind:this={bar} bind:offsetHeight={high}>
      <InfoBar title="Elegí a dónde subir {app.waiting === 1 ? 'la captura' : `las ${app.waiting} capturas`}"
        message={!selected ? 'Tocá un servicio de la lista para ver qué ofrece. Queda elegido para las próximas veces.' : missing ? `Para usar ${selected.name} todavía falta un paso. ${missing}` : `${selected.name} va a recibir la imagen. También podés elegir otro de la lista: cada uno dice cuánto dura y si se puede borrar.`}>
        <div class="acts reply">
          <Button variant="accent" icon="upload" busy={answering} disabled={!selected || missing !== null} onclick={() => void answer(true)}>{selected ? `Aceptar y subir a ${selected.name}` : 'Aceptar y subir'}</Button>
          <Button disabled={answering} onclick={() => void answer(false)}>No subir</Button>
        </div>
      </InfoBar>
    </div>
  {:else if hosts.length && !selected}
    <div class="ask" bind:this={bar} bind:offsetHeight={high}><InfoBar title={share.host ? 'Elegí otro servicio' : 'Todavía no elegiste un servicio'} message="{share.host ? 'El que usabas ya no está en la lista. ' : ''}Los recomendados son los más simples para empezar." /></div>
  {/if}

  <h2 class="t-strong" id="destinos">Servicio</h2>
  <div class="hosts" style:--ask="{bar ? high : 0}px" bind:this={list} role="radiogroup" tabindex="-1" aria-labelledby="destinos" onkeydown={roving}>
    {#each hosts as h (h.id)}
      {const facts = $derived(factsOf(h, share.s3))}
      {const on = $derived(h.id === share.host)}
      {const guide = $derived(h.builtin ? guides[h.id] : undefined)}
      {const lacks = $derived(missingFor(h, share.s3, !!keys[h.id]))}
      {const allowed = $derived(consentsOf(h, share.accepted).length > 0)}
      {const open = $derived(on || app.peek === h.id)}
      <div class={{ host: true, on, open }}>
        <button type="button" class="head" role="radio" aria-checked={on} data-host={h.id} tabindex={on || (!selected && h === hosts[0]) ? 0 : -1} onclick={() => choose(h.id)}>
          <span class="dot"></span>
          <span class="who"><span class="name">{h.name}{#if guide?.recommended}<span class="t-caption tag">Recomendado</span>{/if}</span>{#if guide}<span class="t-caption">{guide.best}</span>{:else if !open && facts.who !== h.name}<span class="t-caption">{facts.who}</span>{/if}</span>
          <span class="t-caption short">{lacks ? 'Falta configurar' : facts.life}</span>
        </button>
        {#if open}
          <div class="more">
            <dl>
              <div><dt class="t-caption">Quién la recibe</dt><dd>{facts.who}</dd></div>
              <div><dt class="t-caption">Cuánto dura</dt><dd>{facts.life}</dd></div>
              <div><dt class="t-caption">Se puede borrar</dt><dd>{facts.removal}</dd></div>
            </dl>
            <p class="notice"><Icon name={h.builtin && !h.deleteTemplate && h.expires === null && h.id !== S3 ? 'warning' : 'info'} /><span>{h.notice}</span></p>
            {#if guide}<Guide {guide} open={lacks !== null || app.peek === h.id} />{/if}
            {#if h.id === S3}<S3Form hasKey={!!keys[S3]} onkey={() => void attempt(load)} />
            {:else if h.needsKey}<KeyField host={h} has={!!keys[h.id]} onchanged={() => void attempt(load)} />{/if}
            {#if lacks}<InfoBar kind="warning" title="Todavía no se puede usar" message={lacks} />{/if}
            {#if !on}<div class="acts"><Button variant="accent" onclick={() => choose(h.id)}>Elegir {h.name}</Button>{#if selected}<span class="t-caption">Mientras tanto se sigue usando {selected.name}.</span>{/if}</div>{/if}
            {#if allowed || !h.builtin}
              <div class="acts">
                {#if allowed}<span class="t-caption state"><Icon name="check" />Ya diste permiso para subir a este destino.</span><Button onclick={() => void forget(h)}>Retirar permiso</Button>{/if}
                {#if !h.builtin}<Button icon="delete" onclick={() => { deleting = h }}>Quitar de la lista</Button>{/if}
              </div>
            {/if}
          </div>
        {/if}
      </div>
    {/each}
  </div>

  <div class="rest">
    <SettingsGroup title="Más opciones">
      <SettingsCard icon="download" title="Importar un servicio" description="Desde un archivo .sxcu, el formato que usa ShareX">
        <Button busy={choosing} onclick={pick}>Elegir archivo</Button>
      </SettingsCard>
      <SettingsCard icon="link" title="Acortar los enlaces" description="Después de subir, el enlace pasa por is.gd (o por da.gd, si no responde) y se copia el corto. Ese servicio recibe el enlace, no la imagen, y el corto no se puede borrar.">
        <Toggle checked={share.shorten} onchange={shorten => app.change({ share: { shorten } })} />
      </SettingsCard>
      {#if share.accepted.some(id => id === 'is.gd' || id === 'da.gd')}
        <SettingsCard icon="check" title="Permiso para acortar" description="Ya aceptaste enviar enlaces a {share.accepted.filter(id => id === 'is.gd' || id === 'da.gd').join(' y ')}">
          <Button onclick={() => void app.change({ share: { accepted: share.accepted.filter(id => id !== 'is.gd' && id !== 'da.gd') } })}>Retirar permiso</Button>
        </SettingsCard>
      {/if}
    </SettingsGroup>
  </div>
</Page>

<Dialog open={importing !== null} title="¿Agregar este servicio?" width={500} onclose={() => { importing = null }} primary={{ label: 'Agregar', onclick: () => importing ? add(importing) : undefined }}>
  {#if importing}
    {const facts = $derived(factsOf(importing, share.s3))}
    <p><strong>{importing.name}</strong> va a recibir las capturas que subas. {importing.notice}</p>
    <dl class="facts">
      <div><dt class="t-caption">Servidor que recibe la imagen</dt><dd class="t-strong selectable server">{facts.who}</dd></div>
      <div><dt class="t-caption">Dirección completa</dt><dd class="t-mono selectable">{importing.url}</dd></div>
      <div><dt class="t-caption">Cuánto dura</dt><dd>{facts.life}</dd></div>
      <div><dt class="t-caption">Se puede borrar</dt><dd>{facts.removal}</dd></div>
    </dl>
    {#if importing.needsKey}<p class="t-secondary">El archivo trae una clave. Se guarda cifrada en esta computadora y no se vuelve a mostrar.</p>{/if}
  {/if}
</Dialog>
<Dialog open={deleting !== null} title="¿Quitar {deleting?.name ?? ''}?" onclose={() => { deleting = null }} primary={{ label: 'Quitar', danger: true, onclick: () => deleting ? remove(deleting) : undefined }}>
  <p>Se borra de la lista junto con su clave guardada. Lo que ya subiste sigue en el servicio.</p>
</Dialog>

<style>
  .lead { max-width: 72ch; margin-bottom: var(--space-5); }
  h2 { margin-bottom: var(--space-2); }
  /* A la vista mientras se recorre la lista o se siguen los pasos. */
  .ask { position: sticky; top: -8px; z-index: 5; margin-bottom: var(--space-5); border-radius: var(--radius-card); background: var(--surface-solid); }
  .reply { flex-basis: 100%; padding-top: var(--space-2); }
  .name { display: flex; flex-wrap: wrap; align-items: center; gap: 2px var(--space-2); }
  .tag { padding: 0 6px; border: 1px solid var(--stroke-strong); border-radius: var(--radius-control); }
  .hosts { display: flex; flex-direction: column; gap: 4px; }
  .host { background: var(--card); background-clip: padding-box; border: 1px solid var(--card-stroke); border-radius: var(--radius-card); }
  .host, .host :global(:is(button, input)) { scroll-margin-top: calc(var(--ask) + 24px); } /* El aviso se fija a 16px del borde, más un respiro */
  .head { display: flex; align-items: center; gap: var(--space-4); width: 100%; min-height: 60px; padding: 10px 16px; text-align: start; color: var(--text-1); border-radius: inherit; transition: background-color var(--dur-faster); }
  .head:hover { background: var(--subtle-hover); }
  .who { flex: 1; min-width: 0; display: flex; flex-direction: column; overflow-wrap: anywhere; }
  .short { text-align: end; max-width: 45%; }
  .open .short { display: none; }
  .dot { flex: none; display: grid; place-items: center; width: 20px; height: 20px; border-radius: 50%; border: 1px solid var(--stroke-strong); background: var(--control-alt); }
  .on .dot { border: 0; background: var(--accent-fill); }
  .on .dot::after { content: ''; width: 10px; height: 10px; border-radius: 50%; background: var(--on-accent); }
  .more { display: flex; flex-direction: column; gap: var(--space-4); padding: 4px 16px var(--space-4) 52px; }
  .more dl { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--space-4); }
  dd { margin: 0; overflow-wrap: anywhere; }
  .notice { display: flex; gap: var(--space-2); color: var(--text-2); max-width: 76ch; }
  .notice :global(.icon) { margin-top: 2px; color: var(--text-1); }
  .acts { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); }
  .state { display: inline-flex; align-items: center; gap: 6px; margin-inline-end: var(--space-2); }
  .rest { margin-top: var(--space-6); }
  .facts { display: flex; flex-direction: column; gap: var(--space-3); margin: var(--space-4) 0; }
  .server { font: var(--type-body-large); font-weight: 600; }
  @container (width < 560px) { .more { padding-inline-start: 16px; } .more dl { grid-template-columns: 1fr; gap: var(--space-2); } }
  @media (forced-colors: active) { .host, .dot { forced-color-adjust: none; } }
</style>
