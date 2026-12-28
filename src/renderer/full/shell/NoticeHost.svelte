<script lang="ts">
  import { Button, Icon, IconButton } from '../../common'
  import { messageOf } from '../lib/errors'
  import { notices, type Notice, type NoticeAction } from '../lib/notice.svelte'

  const n = $derived(notices.current)
  let ran = $state.raw<NoticeAction | null>(null)
  /** Falló algo de lo que ofrece un aviso. El aviso sigue: lo que dice y lo que ofrece todavía hacen falta. */
  let failed = $state.raw<{ of: Notice; text: string } | null>(null)
  const error = $derived(failed && failed.of === n ? failed.text : null)
  const kind = $derived(error === null ? n?.kind : 'error')
  async function act(a: NoticeAction): Promise<void> {
    const mine = n
    if (!a.done) { notices.close(); void a.run(); return }
    ran = failed = null
    try { await a.run(); ran = a } catch (e) {
      console.error(e)
      if (mine && notices.current === mine) failed = { of: mine, text: messageOf(e) }
    }
  }
</script>

<div class="host" aria-live={kind === 'error' ? 'assertive' : 'polite'}>
  {#if n}
    {#key n}
      <div
        class="surface notice {kind}" role="group" aria-label="Aviso" onpointerenter={() => notices.hold(true)} onpointerleave={() => notices.hold(false)}
        onfocusin={() => notices.hold(true)} onfocusout={() => notices.hold(false)}
      >
        <span class="ic"><Icon name={kind ?? n.kind} /></span>
        <span class="text selectable">{#if error}<span class="failed">{error}</span>{/if}{n.text}</span>
        {#if n.actions?.length}<span class="acts">{#each n.actions as a (a.label)}<Button variant="subtle" onclick={() => void act(a)}>{ran === a ? a.done : a.label}</Button>{/each}</span>{/if}
        <IconButton icon="dismiss" label="Cerrar aviso" onclick={() => notices.close()} />
      </div>
    {/key}
  {/if}
</div>

<style>
  .host { position: absolute; z-index: 10; inset: auto 16px 20px; display: flex; justify-content: center; pointer-events: none; }
  .notice {
    display: flex; align-items: center; gap: var(--space-2); max-width: min(620px, 100%); min-height: 48px; padding: 7px 8px 7px 14px; pointer-events: auto;
    background: var(--surface-solid); transition: opacity var(--dur-fast) var(--ease-in), translate var(--dur-fast) var(--ease-in);
  }
  @starting-style { .notice { opacity: 0; translate: 0 12px; } }
  .text { min-width: 0; padding: 4px 8px 4px 4px; overflow-wrap: anywhere; max-height: calc(6lh + 8px); overflow: auto; }
  .failed { display: block; margin-block-end: var(--space-1); }
  .acts { flex: none; display: flex; flex-direction: column; align-items: stretch; }
  .ic { display: inline-flex; color: var(--info); }
  .success .ic { color: var(--success); } .warning .ic { color: var(--caution); } .error .ic { color: var(--critical); }
</style>
