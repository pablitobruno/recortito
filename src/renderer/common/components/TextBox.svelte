<script lang="ts">
  import type { HTMLInputAttributes } from 'svelte/elements'
  import type { IconRole } from '../icons'
  import Icon from '../Icon.svelte'
  import IconButton from './IconButton.svelte'
  import { useField } from '../field'

  let {
    value = $bindable(''), label, placeholder, icon, type = 'text', multiline = false, rows = 3, clearable = false, mono = false,
    disabled = false, readonly = false, error, width, oninput, oncommit, onenter, el = $bindable(), ...rest
  }: Omit<HTMLInputAttributes, 'value' | 'oninput' | 'type' | 'width' | 'aria-label'> & {
    value?: string
    /** Nombre accesible. Dentro de SettingsCard no hace falta. */
    label?: string
    icon?: IconRole; type?: 'text' | 'search' | 'password' | 'url'; multiline?: boolean; rows?: number; clearable?: boolean; mono?: boolean
    /** Qué está mal y cómo arreglarlo; se muestra debajo. */
    error?: string
    /** Ancho en px; por defecto ocupa el disponible. */
    width?: number
    oninput?: (value: string) => void
    /** Al salir del campo o con Enter, solo si cambió. */
    oncommit?: (value: string) => void
    onenter?: (value: string) => void
    el?: HTMLInputElement | HTMLTextAreaElement
  } = $props()

  const uid = $props.id()
  const field = useField()
  let before = ''
  const commit = (): void => { if (value !== before) { before = value; oncommit?.(value) } }
  const shared = $derived({
    placeholder, disabled, readonly, class: 'no-ring', spellcheck: false, 'aria-label': label, 'aria-labelledby': label ? undefined : field?.labelId,
    'aria-describedby': error ? `${uid}-e` : field?.descriptionId, 'aria-invalid': error ? true : undefined,
    onfocus: () => { before = value }, onblur: commit
  } as const)
</script>

<div class="wrap" style:width={width ? `${width}px` : undefined}>
  <div class={{ field: true, multiline, mono, bad: error, disabled }}>
    {#if icon}<span class="lead"><Icon name={icon} /></span>{/if}
    {#if multiline}
      <textarea bind:this={el} bind:value {rows} {...shared} oninput={() => oninput?.(value)}></textarea>
    {:else}
      <input
        bind:this={el} {...rest} {...shared} {type} {value} oninput={e => { value = e.currentTarget.value; oninput?.(value) }}
        onkeydown={e => { if (e.key === 'Enter' && !e.isComposing) { commit(); onenter?.(value) } }}
      />
      {#if clearable && value && !disabled && !readonly}
        <span class="clear"><IconButton icon="dismiss" label="Borrar" onclick={() => { value = ''; oninput?.(''); commit(); el?.focus() }} /></span>
      {/if}
    {/if}
  </div>
  {#if error}<p class="t-caption err" id="{uid}-e" role="alert">{error}</p>{/if}
</div>

<style>
  .wrap { min-width: 0; width: 100%; }
  .field {
    display: flex; align-items: center; height: var(--control-h); border: 1px solid var(--field-stroke); border-bottom-color: var(--field-bottom); border-radius: var(--radius-control);
    background: var(--field); background-clip: padding-box; color: var(--text-1); transition: background-color var(--dur-faster);
  }
  .field:hover { background-color: var(--field-hover); }
  .field:focus-within { background-color: var(--field-active); border-color: var(--field-focus-stroke); border-bottom-color: var(--field-focus-bottom); box-shadow: var(--field-focus-shadow); }
  input, textarea { flex: 1; min-width: 0; height: 100%; padding: 0 10px; background: none; border: 0; cursor: text; user-select: text; }
  /* Una sola regla por selector: uno que el navegador no conoce anula a los que lo acompañan. */
  input::-webkit-search-cancel-button { display: none; }
  ::placeholder { color: var(--text-2); opacity: 1; }
  .lead { display: inline-flex; margin-inline-start: 10px; color: var(--text-2); }
  .clear { --icon-button: calc(var(--control-h) - 8px); --icon: 12px; margin-inline-end: 3px; display: inline-flex; }
  .multiline { height: auto; }
  textarea { padding: 5px 10px; resize: vertical; display: block; }
  .mono { font-family: var(--font-mono); }
  .bad, .bad:focus-within { border-color: var(--field-error-stroke); border-bottom-color: var(--critical); }
  .disabled { color: var(--text-disabled); background-color: var(--control-disabled); }
  .err { margin-top: 4px; color: var(--critical); }
  @media (forced-colors: active) { .field { forced-color-adjust: none; } .disabled { border-color: GrayText; } }
</style>
