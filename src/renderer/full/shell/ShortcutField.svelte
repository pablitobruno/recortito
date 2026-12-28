<script lang="ts">
  import { HotkeyRecorder, acceleratorText, call, platform } from '../../common'
  import type { HotkeyId, HotkeyStatus } from '../../../shared/types'
  import { app } from '../lib/app.svelte'
  import { messageOf } from '../lib/errors'
  import { hotkeyNames } from '../lib/modes'
  import { attempt } from '../lib/notice.svelte'
  import { ownedByWindows } from '../../../shared/windows-keys'

  let { id, onset }: { id: HotkeyId; /** Quedó guardado un atajo nuevo. */ onset?: () => void } = $props()

  const status = $derived(app.hotkey(id))
  // svelte-ignore state_referenced_locally
  let value = $state(status?.accelerator ?? null)
  /** El intento que no se pudo guardar; el atajo anterior sigue valiendo. */
  let failed = $state('')
  $effect.pre(() => { value = status?.accelerator ?? null })

  function explain(state: HotkeyStatus['state'], acc: string | null, attempted: boolean): string {
    const keys = acc ? acceleratorText(acc, platform()) : ''
    // Se puede registrar aunque después no llegue
    if (state === 'ok' && !attempted && acc === 'PrintScreen' && !app.settings.replaceWindows) return `Windows puede abrir Recortes con ${keys}.`
    if (state === 'taken' && platform() === 'win32' && ownedByWindows(acc)) return `Windows ya usa ${keys}. ${attempted ? 'Quedó el atajo anterior.' : 'Elegí otro.'}`
    if (state === 'taken') return attempted ? `Otro programa ya usa ${keys}. Quedó el atajo anterior.` : `Otro programa ya usa ${keys}. Elegí otro atajo o cerrá ese programa.`
    if (state === 'invalid') return `El sistema no acepta ${keys} como atajo. Elegí otro.`
    if (state === 'duplicate') {
      const other = app.hotkeys.find(h => h.id !== id && h.accelerator === acc)
      return other ? `Ya lo usa «${hotkeyNames[other.id].title}». Elegí otro.` : 'Ya lo usa otra acción de la app. Elegí otro.'
    }
    return ''
  }

  async function set(accelerator: string | null): Promise<void> {
    failed = ''
    try {
      const r = await call('hotkeys:set', id, accelerator)
      failed = explain(r.state, accelerator, true)
      if (!failed) onset?.()
    } catch (e) { failed = messageOf(e) }
    if (failed) value = status?.accelerator ?? null
  }
  const suspend = (on: boolean): void => {
    if (on) failed = ''
    void attempt(() => call('hotkeys:suspend', on))
  }
</script>

<HotkeyRecorder
  bind:value label={hotkeyNames[id].title} error={failed || (status ? explain(status.state, status.accelerator, false) : '') || undefined}
  replaced={app.settings.replaceWindows} onchange={set} onrecording={suspend}
/>
