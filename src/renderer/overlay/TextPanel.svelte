<script lang="ts">
  import { Button, call, Dialog, EmptyState, Icon, IconButton, InfoBar, ProgressBar, TextBox } from '../common'
  import { isTyping } from '../editor/tools'
  import { linksIn, webLink } from './links'
  import { lite, reason, type Reading } from './lite.svelte'
  import { placeNear } from './place'

  let { reading }: { reading: Reading } = $props()
  let w = $state(0), h = $state(0)
  const at = $derived(lite.onScreen && w ? placeNear(lite.onScreen, { w, h }, lite.view, { order: ['right', 'left', 'below', 'above'] }) : null)

  const found = $derived(reading.s === 'done' ? reading.found : null)
  let text = $state('')
  $effect(() => { text = found?.text ?? '' })
  const codes = $derived(found?.codes ?? [])
  const all = $derived([text.trim(), ...codes.map(c => c.text)].filter(Boolean).join('\n'))
  const urls = $derived([...new Set([...codes.map(c => webLink(c.text)).filter(u => u !== null), ...linksIn(text)])])

  const kindOf = (format: string): string => format.toLowerCase().includes('qr') ? 'Código QR' : `Código ${format}`

  let copied = $state('')
  let failed = $state('')
  let asking = $state(false)
  let url = $state('')

  async function copy(what: string): Promise<void> {
    const { begin } = lite
    failed = ''
    try { await call('clipboard:text', what) } catch (e) { failed = `No se pudo copiar. ${reason(e)}`; return }
    copied = what
    setTimeout(() => {
      if (lite.begin !== begin) return
      copied = ''
      // Quien vino solo a leer ya tiene lo que buscaba
      if (begin?.intent === 'text') lite.cancel()
    }, 700)
  }
  function onkeydown(e: KeyboardEvent): void {
    if (e.defaultPrevented || !(e.ctrlKey || e.metaKey) || e.altKey || e.key.toLowerCase() !== 'c' || isTyping(e.target) || !all) return
    // Con algo marcado, Ctrl+C copia eso
    if (getSelection()?.isCollapsed === false) return
    e.preventDefault()
    void copy(all)
  }
</script>

<svelte:window {onkeydown} />

<section class="panel surface" aria-label="Texto de la captura" bind:offsetWidth={w} bind:offsetHeight={h} style:left="{at?.x ?? 0}px" style:top="{at?.y ?? 0}px" style:visibility={at ? 'visible' : 'hidden'}>
  <header>
    <h2 class="t-strong">Texto de la captura</h2>
    <IconButton icon="close" label={lite.begin?.intent === 'text' ? 'Elegir otra zona' : 'Volver'} shortcut="Escape" onclick={() => lite.back()} />
  </header>

  {#if reading.s === 'loading'}
    <div class="wait"><span>Leyendo…</span><ProgressBar label="Leyendo el texto" /></div>
  {:else if reading.s === 'error'}
    <InfoBar kind="error" message={reading.message} />
    <footer><Button icon="refresh" onclick={() => void lite.read()}>Probar de nuevo</Button></footer>
  {:else if found}
    {#if !found.text.trim() && !codes.length}
      <EmptyState icon="text-scan" title="No se encontró texto" text="Probá con una zona más grande o con letras más nítidas." />
    {:else}
      {#if found.text.trim()}
        <TextBox label="Texto reconocido" multiline rows={Math.min(10, Math.max(3, found.lines.length + 1))} bind:value={text} />
      {:else if found.engine === 'none'}
        <InfoBar kind="warning" message="No se pudo leer el texto, pero sí los códigos." />
      {/if}
      {#each codes as c, i (i)}
        <div class="code">
          <Icon name="qr" size={20} />
          <div class="what"><span class="t-caption">{kindOf(c.format)}</span><span class="selectable content">{c.text}</span></div>
          <IconButton icon={copied === c.text ? 'check' : 'copy'} label="Copiar el contenido" onclick={() => void copy(c.text)} />
        </div>
      {/each}
      {#if failed}<InfoBar kind="error" message={failed} />{/if}
      <footer>
        <Button variant="accent" icon={copied === all ? 'check' : 'copy'} onclick={() => void copy(all)}>{copied === all ? 'Copiado' : 'Copiar todo'}</Button>
        {#each urls.slice(0, 3) as u (u)}
          <Button icon="external" tooltip={u} onclick={() => { url = u; asking = true }}><span class="host">Abrir {new URL(u).hostname}</span></Button>
        {/each}
      </footer>
    {/if}
  {/if}
</section>

<Dialog bind:open={asking} title="¿Abrir este enlace?" primary={{ label: 'Abrir en el navegador', onclick: () => lite.openLink(url) }}>
  <p class="address selectable t-mono">{url}</p>
  <p class="t-caption">Salió de la imagen, así que revisá que la dirección sea la que esperás. La captura se va a cerrar{lite.drawn ? ' y se pierde lo que dibujaste' : ''}.</p>
</Dialog>

<style>
  .panel { position: fixed; display: flex; flex-direction: column; gap: var(--space-3); width: 380px; max-height: calc(100vh - 16px); padding: var(--space-2) var(--space-4) var(--space-4); overflow: auto; }
  header { display: flex; align-items: center; justify-content: space-between; margin-inline-end: calc(-1 * var(--space-2)); }
  .wait { display: flex; flex-direction: column; gap: var(--space-3); padding-bottom: var(--space-2); }
  .code { display: flex; align-items: center; gap: var(--space-3); padding: var(--space-2) var(--space-2) var(--space-2) var(--space-3); border: 1px solid var(--card-stroke); border-radius: var(--radius-card); background: var(--card); }
  .what { flex: 1; min-width: 0; display: flex; flex-direction: column; }
  .content { overflow-wrap: anywhere; max-height: 80px; overflow: auto; }
  footer { display: flex; flex-wrap: wrap; gap: var(--space-2); }
  .host { display: inline-block; max-width: 180px; overflow: hidden; text-overflow: ellipsis; vertical-align: bottom; }
  .address { padding: var(--space-3); border-radius: var(--radius-card); background: var(--control-alt); overflow-wrap: anywhere; max-height: 180px; overflow: auto; margin-bottom: var(--space-3); }
</style>
