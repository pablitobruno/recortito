<script lang="ts">
  import { NumberBox, SettingsCard, TextBox, tooltip } from '../../common'
  import { nameVariables, previewName, sampleContext, templateProblem, usesCounter } from '../../../shared/filename'
  import { app } from '../lib/app.svelte'

  const output = $derived(app.settings.output)
  // svelte-ignore state_referenced_locally
  let value = $state(output.template)
  let field = $state<HTMLInputElement | HTMLTextAreaElement>()
  const problem = $derived(templateProblem(value))
  const preview = $derived(previewName(value, output.format, sampleContext(output.counter)))

  // Vacío se acepta: main usa «Captura». Con una variable que no existe queda la plantilla anterior.
  const save = (template: string): void => { if (template !== output.template && (!template.trim() || !templateProblem(template))) void app.change({ output: { template } }) }
  function insert(name: string): void {
    const from = field?.selectionStart ?? value.length, to = field?.selectionEnd ?? from
    value = value.slice(0, from) + name + value.slice(to)
    save(value)
    // El campo recibe el texto nuevo en el próximo cuadro
    requestAnimationFrame(() => { field?.focus(); field?.setSelectionRange(from + name.length, from + name.length) })
  }
</script>

<SettingsCard icon="edit" title="Nombre de los archivos" description="Una barra (/) crea subcarpetas. Al subir una captura se usa el mismo nombre, sin {'{ventana}'} ni {'{app}'} para no publicar esos datos">
  {#snippet below()}
    <TextBox bind:value bind:el={field} mono maxlength={300} error={problem ?? undefined} oncommit={save} />
    <div class="vars" role="group" aria-label="Agregar una variable">
      {#each nameVariables as v (v.name)}
        <button type="button" onclick={() => insert(v.name)} aria-label="Agregar {v.name}: {v.description}" {@attach tooltip({ text: v.description })}>{v.name}</button>
      {/each}
    </div>
    <p class="preview"><span class="t-caption">Ejemplo</span> <span class="selectable">{preview}</span></p>
  {/snippet}
</SettingsCard>
{#if usesCounter(value)}
  <SettingsCard icon="step" title="Próximo número" description="El valor de {'{contador}'} en el archivo que sigue">
    <NumberBox value={output.counter} min={0} max={999999999} onchange={counter => app.change({ output: { counter } })} />
  </SettingsCard>
{/if}

<style>
  .vars { display: flex; flex-wrap: wrap; gap: 6px; margin-top: var(--space-2); }
  button { height: 26px; padding: 0 9px; border: 1px solid var(--stroke-2); border-radius: 13px; font: var(--type-caption); font-family: var(--font-mono); color: var(--text-1); transition: background-color var(--dur-faster); }
  button:hover { background: var(--subtle-hover); }
  button:active { background: var(--subtle-pressed); }
  .preview { margin-top: var(--space-3); overflow-wrap: anywhere; }
  .preview .t-caption { margin-inline-end: 6px; }
</style>
