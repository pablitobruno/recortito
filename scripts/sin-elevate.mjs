// elevate.exe pide permisos de administrador y acá no se usa. nsis.packElevateHelper lo saca del instalador;
// electron-builder no admite esa opción para la versión portátil, así que se pone sobre el destino ya creado.
export default function ({ targets }) {
  for (const t of targets) if (t.name === 'portable') t.options.packElevateHelper = false
}
