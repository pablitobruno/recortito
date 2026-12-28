<script lang="ts">
  import { iconSvg, type IconRole, type IconSize } from './icons'

  let { name, size = 16, label }: { name: IconRole; size?: IconSize; /** Solo si el ícono comunica algo que no está escrito al lado. */ label?: string } = $props()
</script>

<!-- El SVG viene del paquete, nunca de datos externos. -->
<span class={{ icon: true, l: size === 20 }} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : 'true'}>{@html iconSvg(name, size)}</span>

<style>
  .icon { display: inline-flex; flex: none; width: var(--icon); height: var(--icon); }
  .icon.l { width: var(--icon-l); height: var(--icon-l); }
  .icon :global(svg) { width: 100%; height: 100%; fill: currentColor; display: block; }
</style>
