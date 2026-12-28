<script lang="ts">
  import { Button, call, Icon, IconButton, ProgressBar } from '../common'
  import { state as toast } from './state.svelte'

  const d = $derived(toast.data)
  let copied = $state('')
  let failed = $state('')
  let body = $state<HTMLElement>()
  $effect(() => { void d; copied = ''; failed = '' })
  // Main muestra la ventana cuando sabe el alto. Se mide el contenido, no la ventana, que puede venir de un aviso más alto
  $effect(() => { void d; void detail; if (body) call('toast:fit', body.offsetHeight + 24).catch(problem) })

  const detail = $derived(failed || d?.detail || '')
  const isPath = $derived(!failed && detail !== '' && detail === d?.path)
  /** De una ruta importa sobre todo el nombre: si no entra, se corta primero la carpeta. */
  const cut = $derived(Math.max(detail.lastIndexOf('/'), detail.lastIndexOf('\\')))
  const act = (what: 'open' | 'folder' | 'edit' | 'elsewhere'): void => { call('toast:act', what).catch(problem) }
  const problem = (e: unknown): void => { console.error(e); failed = e instanceof Error ? e.message : String(e) }
  const close = (): void => { call('toast:close').catch(problem) }
  const hold = (on: boolean): void => { call('toast:hold', on).catch(problem) }
  async function copyLink(url: string): Promise<void> {
    try { await call('clipboard:text', url); copied = url } catch (e) { console.error(e); failed = 'No se pudo copiar el enlace: otro programa está usando el portapapeles.' }
  }
  const label = (url: string, text: string): string => copied === url ? 'Copiado' : text
  const actions = $derived(d !== null && d.kind !== 'progress' && Boolean(d.path || d.url || d.id))
</script>

{#if d}
  {#key d}
    <main class={[d.kind, { full: Boolean(d.path && (d.url || d.refused) && d.id && !d.deleteUrl) }]} role="group" aria-label="Aviso de captura" onpointerenter={() => hold(true)} onpointerleave={() => hold(false)}>
      {#if d.thumb && d.kind !== 'error'}<div class="thumb"><img src={d.thumb} alt="" /></div>{/if}
      <div class="body" bind:this={body}>
        <div class="text" role={d.kind === 'error' ? 'alert' : 'status'}>
          <h1 class="t-strong">{#if d.kind === 'error' || !d.thumb}<span class="mark"><Icon name={d.kind === 'error' ? 'error' : d.kind === 'progress' ? 'upload' : 'success'} /></span>{/if}<span>{d.title}</span></h1>
          {#if isPath}<p class="t-caption path" title={detail}><span class="folder">{detail.slice(0, cut)}</span><span class="name">{detail.slice(cut)}</span></p>
          {:else if detail}<p class={{ 't-caption': true, short: actions && detail === d.url }} title={detail}>{detail}</p>{/if}
        </div>
        {#if d.kind === 'progress'}<ProgressBar label={d.title} />{/if}
        {#if actions}
          <div class="actions">
            {#if d.path}
              <Button onclick={() => act('open')}>Abrir</Button>
              <Button onclick={() => act('folder')}>Carpeta</Button>
            {/if}
            {#if d.url}<Button {...(d.path ? {} : { icon: copied === d.url ? 'check' : 'link' })} onclick={() => void copyLink(d.url!)}>{label(d.url, d.path ? 'Enlace' : 'Copiar enlace')}</Button>{/if}
            {#if d.deleteUrl}<Button onclick={() => void copyLink(d.deleteUrl!)}>{label(d.deleteUrl, 'Copiar enlace de borrado')}</Button>{/if}
            {#if d.refused}<Button onclick={() => act('elsewhere')}>Elegir otro servicio</Button>{/if}
            {#if d.id}<Button onclick={() => act('edit')}>Editar</Button>{/if}
          </div>
        {/if}
      </div>
      <span class="close"><IconButton icon="dismiss" label="Cerrar" onclick={close} /></span>
    </main>
  {/key}
{/if}

<style>
  :global(body) { background: var(--window-tint) !important; }
  main { display: flex; align-items: center; gap: var(--space-3); height: 100vh; padding: var(--space-3); animation: enter var(--dur-normal) var(--ease-in); }
  @keyframes enter { from { opacity: 0; translate: 12px 0; } }
  .thumb { flex: none; display: grid; place-items: center; width: 104px; height: 88px; border-radius: 4px; overflow: hidden; background: var(--control-alt); box-shadow: 0 0 0 1px var(--stroke); }
  img { max-width: 100%; max-height: 100%; display: block; }
  /* Las cuatro acciones juntas necesitan todo el ancho */
  .full .thumb { width: 88px; }
  .full .actions { --control-pad: 8px; }
  .mark { display: inline-flex; vertical-align: -3px; margin-inline-end: 6px; color: var(--success); }
  .progress .mark { color: var(--accent-text); }
  .error .mark { color: var(--critical); }
  .body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6px; }
  h1 { padding-inline-end: 24px; display: -webkit-box; -webkit-box-orient: vertical; line-clamp: 2; -webkit-line-clamp: 2; overflow: hidden; }
  p { overflow-wrap: anywhere; display: -webkit-box; -webkit-box-orient: vertical; line-clamp: 4; -webkit-line-clamp: 4; overflow: hidden; }
  .short { line-clamp: 1; -webkit-line-clamp: 1; }
  .path { display: flex; white-space: nowrap; }
  .folder, .name { overflow: hidden; text-overflow: ellipsis; }
  .folder { flex: 0 1 auto; min-width: 24px; }
  .name { flex: none; max-width: calc(100% - 24px); }
  .actions { --control-h: 28px; --control-pad: 10px; display: flex; flex-wrap: wrap; gap: 6px; }
  .close { --icon-button: 24px; --icon: 12px; position: fixed; top: 4px; right: 4px; }
</style>
