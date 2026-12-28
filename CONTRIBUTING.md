# Cómo colaborar

Leé primero [docs/arquitectura.md](docs/arquitectura.md): tiene las reglas que valen para todo el código.

## Reglas que no se negocian

- **No copies ni adaptes código, textos ni íconos de ShareX, Greenshot, Flameshot o ksnip.** Son GPL y este proyecto es MIT. Vale también para las herramientas de IA que uses.
- **Nada sale de la computadora sin permiso.** No se aceptan estadísticas, informes automáticos ni consultas a internet que el usuario no haya pedido, salvo la búsqueda de actualizaciones, que se puede desactivar.
- **Dependencias nuevas:** hablalo antes en una propuesta. Tienen que tener licencia permisiva y no necesitar compilador en Windows.
- **Para probar, no uses tu pantalla real.** Con `RECORTITO_FAKE_SCREEN=1` y `RECORTITO_OFFSCREEN=1` la app usa una pantalla inventada.

## Antes de mandar un cambio

```sh
npm run check
npm test
npm run e2e                  # recorridos completos con pantalla inventada; tarda unos minutos
node scripts/licencias.mjs   # si cambiaste dependencias
node scripts/iconos.mjs      # si cambiaste algo en build/icono
```

## Mensajes de los cambios

El registro de cambios y la pantalla "Novedades" salen de los mensajes, así que se escriben **en español y para quien usa la app**:

```text
feat: elegí el color del marco de las capturas fijadas
fix: la última región ya no se corre al cambiar de monitor
```

| Prefijo | Cuándo | Aparece en Novedades |
|---|---|---|
| `feat:` | algo nuevo para el usuario | sí |
| `fix:` | algo que andaba mal | sí |
| `perf:` | algo más rápido o liviano | sí |
| `docs:` `test:` `refactor:` `build:` `ci:` `chore:` | todo lo demás | no |

Si un cambio obliga al usuario a hacer algo, agregá `!` después del prefijo (`feat!:`) y explicalo en el cuerpo del mensaje.
