<script lang="ts">
  import { iconSvg, type IconRole, type IconSize } from './icons'
  import { hasSymbol } from './symbols'

  let { name, size = 16, label }: { name: IconRole; size?: IconSize; /** Solo si el ícono comunica algo que no está escrito al lado. */ label?: string } = $props()
</script>

<!-- En macOS, el símbolo del sistema. Si no, el SVG del paquete: nunca datos externos. -->
<span class={{ icon: true, l: size === 20 }} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : 'true'}>{#if hasSymbol(name)}<i class="sf-{name}"></i>{:else}{@html iconSvg(name, size)}{/if}</span>

<style>
  .icon { display: inline-flex; flex: none; width: var(--icon); height: var(--icon); }
  .icon.l { width: var(--icon-l); height: var(--icon-l); }
  .icon :global(svg) { width: 100%; height: 100%; fill: currentColor; display: block; }
  /* Cada símbolo tiene su propio ancho: se centra en el lugar del ícono y puede sobresalir un poco. */
  .icon:has(i) { position: relative; }
  i {
    --box: var(--icon); position: absolute; left: 50%; top: 50%; translate: -50% -50%; width: calc(var(--box) * var(--w)); height: calc(var(--box) * var(--h));
    background: currentColor; mask-size: 100% 100%; mask-repeat: no-repeat;
  }
  .l i { --box: var(--icon-l); }
</style>
