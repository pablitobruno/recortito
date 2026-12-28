<script lang="ts">
  import { onMount } from 'svelte'
  import { Button, EmptyState, IconButton, InfoBar, ProgressBar } from '../../common'
  import { copyText, openLink } from '../lib/actions.svelte'
  import { session } from '../lib/session.svelte'

  let { floating }: { /** Sin lugar al costado, se apoya sobre la imagen. */ floating: boolean } = $props()

  const found = $derived(session.found)
  const nothing = $derived(!!found && found.engine !== 'none' && !found.text.trim() && !found.codes.length)
  const isLink = (s: string): boolean => /^https?:\/\/\S+$/i.test(s) && URL.canParse(s)
  onMount(() => { if (!session.found) void session.read() })
</script>

<aside class={{ panel: true, floating }} aria-label="Texto de la imagen" aria-busy={session.reading}>
  <header>
    <h2 class="t-strong">Texto de la imagen</h2>
    <IconButton icon="refresh" label="Leer de nuevo" disabled={session.reading} onclick={() => void session.read()} />
    <IconButton icon="dismiss" label="Cerrar" onclick={() => { session.panel = false }} />
  </header>
  <div class="body">
    {#if session.reading}
      <div class="wait" role="status"><ProgressBar label="Leyendo el texto" /><p class="t-caption">Leyendo el texto. La primera vez puede tardar unos segundos.</p></div>
    {:else if session.readError}
      <InfoBar kind="error" message={session.readError} />
      <Button onclick={() => void session.read()}>Probar de nuevo</Button>
    {:else if nothing}
      <EmptyState icon="text-scan" title="No se encontró texto" text="Si las letras son muy chicas, probá capturar una zona más chica o ampliada." />
    {:else if found}
      {#if session.outdated}<InfoBar message="La imagen cambió después de leerla. Leela de nuevo para actualizar el texto." />{/if}
      {#if found.engine === 'none'}<InfoBar kind="warning" message="No se pudo leer el texto, pero sí los códigos de la imagen. Podés probar de nuevo." />
      {:else if found.text.trim()}
        <textarea class="text no-ring" readonly aria-label="Texto reconocido" value={found.text}></textarea>
        <Button icon="copy" onclick={() => void copyText(found.text, 'Texto copiado')}>Copiar el texto</Button>
      {/if}
      {#if found.codes.length}
        <h3 class="t-strong">{found.codes.length === 1 ? 'Código' : 'Códigos'}</h3>
        {#each found.codes as code, i (i)}
          <div class="card code">
            <span class="t-caption">{code.format}</span>
            <p class="selectable">{code.text}</p>
            <div class="acts">
              <Button onclick={() => void copyText(code.text, 'Contenido del código copiado')}>Copiar</Button>
              {#if isLink(code.text)}<Button icon="external" tooltip="Se abre en tu navegador. Revisá la dirección antes." onclick={() => void openLink(code.text)}>Abrir</Button>{/if}
            </div>
          </div>
        {/each}
      {/if}
    {/if}
  </div>
</aside>

<style>
  .panel { flex: none; display: flex; flex-direction: column; width: 300px; border-inline-start: 1px solid var(--divider); }
  .floating { position: absolute; z-index: 5; inset: 0 0 0 auto; max-width: 100%; background: var(--surface-solid); box-shadow: var(--surface-shadow); }
  header { display: flex; align-items: center; gap: 2px; height: 44px; padding: 0 8px 0 16px; }
  h2 { flex: 1; }
  h3 { margin-top: var(--space-2); }
  .body { flex: 1; min-height: 0; overflow: auto; display: flex; flex-direction: column; gap: var(--space-2); padding: 4px 16px 16px; }
  .body > :global(*) { flex: none; }
  .wait { display: flex; flex-direction: column; gap: var(--space-3); padding-top: var(--space-2); }
  .text {
    flex: 1 1 160px !important; min-height: 120px; padding: 8px 10px; resize: none; user-select: text; cursor: text; color: var(--text-1);
    background: var(--field); border: 1px solid var(--field-stroke); border-radius: var(--radius-control);
  }
  .text:focus-visible { border-color: var(--accent-fill); }
  .code { padding: var(--space-3); }
  .code p { overflow-wrap: anywhere; margin: 2px 0 var(--space-2); }
  .acts { display: flex; gap: var(--space-2); }
</style>
