<script lang="ts">
  let { value = null, label }: { /** 0 a 100; null = no se sabe cuánto falta. */ value?: number | null; label: string } = $props()
  const shown = $derived(value === null ? null : Math.min(100, Math.max(0, value)))
</script>

<div class="progress" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={shown === null ? undefined : Math.round(shown)}>
  <div class={['fill', shown === null && 'loop ui-busy']} style:width={shown === null ? undefined : `${shown}%`}></div>
</div>

<style>
  .progress { position: relative; width: 100%; height: var(--progress-bar); overflow: hidden; border-radius: 99px; }
  .progress::before { content: ''; position: absolute; left: 0; right: 0; top: calc((var(--progress-bar) - var(--progress-rail)) / 2); height: var(--progress-rail); border-radius: 99px; background: var(--progress-rail-color); }
  .fill { position: relative; height: 100%; border-radius: 99px; background: var(--accent-fill); transition: width var(--dur-fast) var(--ease-in); }
  .loop { width: 40%; animation: run 1.8s var(--ease-point) infinite; }
  @keyframes run { from { translate: -100% 0; } to { translate: 250% 0; } }
  @media (forced-colors: active) { .progress, .fill { forced-color-adjust: none; } }
</style>
