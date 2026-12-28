<script lang="ts" module>
  export interface DialogAction {
    label: string
    /** Devolver false deja el diálogo abierto (por ejemplo, si algo falló). */
    onclick?: () => void | boolean | Promise<void | boolean>
    danger?: boolean
    disabled?: boolean
  }
</script>

<script lang="ts">
  import { untrack, type Snippet } from 'svelte'
  import type { Attachment } from 'svelte/attachments'
  import Button from './Button.svelte'
  import { focusables, later, openLayer, restoreFocus, trapTab } from '../layers'

  let {
    open = $bindable(false), title, children, primary, secondary, cancel = 'Cancelar', width = 440, onclose
  }: {
    open?: boolean; title: string; children?: Snippet
    /** El texto nombra la acción: «Eliminar», no «Aceptar». */
    primary?: DialogAction; secondary?: DialogAction
    /** Texto del botón que cierra sin hacer nada; también lo hace Escape. */
    cancel?: string; width?: number; onclose?: () => void
  } = $props()

  const uid = $props.id()
  let running = $state(false)
  let failed = $state('')

  const show: Attachment<HTMLDialogElement> = el => untrack(() => {
    const previous = document.activeElement
    failed = ''
    el.showModal()
    const closeLayer = openLayer({ el, modal: true, dismiss: () => { if (!running) open = false } })
    // Lo destructivo nunca queda a un Enter de distancia: ahí el foco va a Cancelar.
    const target = el.querySelector<HTMLElement>('.body [autofocus], .body input, .body textarea') ??
      el.querySelector<HTMLElement>(primary && !primary.danger && !primary.disabled ? '[data-act=primary]' : '[data-act=cancel]') ?? focusables(el)[0]
    target?.focus()
    return () => { closeLayer(); el.close(); restoreFocus(previous, el); later(() => onclose?.()) }
  })

  async function run(action: DialogAction): Promise<void> {
    running = true; failed = ''
    try { if (await action.onclick?.() !== false) open = false }
    catch (e) { failed = e instanceof Error ? e.message : String(e) }
    finally { running = false }
  }
</script>

{#snippet main(action: DialogAction)}
  <Button variant={action.danger ? 'danger' : 'accent'} data-act="primary" disabled={action.disabled} busy={running} onclick={() => run(action)}>{action.label}</Button>
{/snippet}
{#snippet other(action: DialogAction)}
  <Button disabled={action.disabled || running} onclick={() => run(action)}>{action.label}</Button>
{/snippet}

{#if open}
  <dialog
    aria-labelledby="{uid}-t" style:width="{width}px" {@attach show} oncancel={e => e.preventDefault()}
    onkeydown={e => { e.stopPropagation(); trapTab(e, e.currentTarget) }}
  >
    <div class="body">
      <h2 class="t-subtitle" id="{uid}-t">{title}</h2>
      {#if children}<div class="content">{@render children()}</div>{/if}
      {#if failed}<p class="failed" role="alert">{failed}</p>{/if}
    </div>
    <div class="actions">
      {#if primary}{@render main(primary)}{/if}
      {#if secondary}{@render other(secondary)}{/if}
      <Button data-act="cancel" disabled={running} onclick={() => { open = false }}>{cancel}</Button>
    </div>
  </dialog>
{/if}

<style>
  dialog {
    --tool-size: initial; --tool-radius: initial;
    position: fixed; inset: 0; margin: auto; padding: 0; min-width: 320px; max-width: min(548px, 100vw - 32px); max-height: min(756px, 100vh - 32px);
    display: flex; flex-direction: column; overflow: hidden; font: var(--type-body); color: var(--text-1);
    background: var(--dialog-bg); border: 1px solid var(--stroke-strong); border-color: rgb(117 117 117 / .4); border-radius: var(--radius-dialog); box-shadow: var(--dialog-shadow);
    transition: opacity var(--dur-fast), scale var(--dur-normal) var(--ease-in);
  }
  dialog::backdrop { background: var(--smoke); transition: opacity var(--dur-fast); }
  @starting-style { dialog[open] { opacity: 0; scale: 1.05; } dialog[open]::backdrop { opacity: 0; } }
  .body { padding: var(--dialog-pad, var(--space-6)); overflow: auto; }
  .content { margin-top: var(--space-3); }
  .failed { margin-top: var(--space-3); color: var(--critical); }
  .actions { display: flex; flex-direction: var(--dialog-dir); gap: var(--space-2); padding: var(--dialog-pad, var(--space-6)); background: var(--dialog-footer); border-top: 1px solid var(--dialog-divider, var(--card-stroke)); }
  .actions :global(.btn) { flex: var(--dialog-actions); min-width: 72px; }
  @media (forced-colors: active) { dialog { forced-color-adjust: none; border-color: CanvasText; } }
</style>
