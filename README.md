<img src="resources/icons/icon.png" width="96" alt="Ícono de Recortito: una tijera negra que corta una selección punteada, sobre fondo amarillo">

# Recortito

Capturas de pantalla para Windows y macOS: capturá, anotá, ocultá datos, copiá el texto y compartí. Gratis, de código abierto, sin cuentas y sin estadísticas de uso.

**[Descargar para Windows o Mac](../../releases/latest)**

> - **Windows 10 y 11 (64 bits):** se desarrolla y se prueba en Windows 11; en Windows 10 todavía no se probó.
> - **macOS 14.4 o posterior, con chip Apple o Intel:** es la primera versión para Mac. Las capturas se probaron en una Mac con chip Apple; en las Intel se comprobó que abre. Falta probarla en macOS 14 y 15. Ver [docs/mac.md](docs/mac.md).

## Instalar en Windows

En la [última versión](../../releases/latest) hay dos archivos para Windows:

- **Recortito-Instalador:** el recomendado. Se instala para tu usuario, sin permisos de administrador, y se actualiza solo.
- **Recortito-Portable:** se abre sin instalar. Avisa cuando hay una versión nueva, pero la bajás vos.

La app todavía no está firmada, así que Windows puede mostrar **"Windows protegió su PC"**. Para seguir, elegí **Más información** y después **Ejecutar de todas formas**. Si tenés activado Control inteligente de aplicaciones, puede bloquearla sin darte esa opción. Para comprobar que la descarga llegó entera, seguí los pasos de [CODE_SIGNING_POLICY.md](CODE_SIGNING_POLICY.md).

Para desinstalarla, usá Configuración → Aplicaciones → Aplicaciones instaladas. Te pregunta si también querés borrar el historial y la configuración. La portátil guarda esos datos en la misma carpeta, `%APPDATA%\Recortito`: para borrar todo, salí de la app y eliminá esa carpeta.

## Instalar en Mac

En la [última versión](../../releases/latest) hay dos archivos para Mac. En el menú de la manzana → **Acerca de esta Mac** figura cuál tenés:

- **Recortito-Mac-chip-Apple:** para M1 o posterior.
- **Recortito-Mac-Intel:** para las Mac con procesador Intel.

1. Abrí el `.dmg` y arrastrá Recortito a Aplicaciones.
2. Abrila. macOS la va a bloquear, porque todavía no tiene la firma de Apple. Cerrá el cartel sin moverla a la papelera.
3. Andá a **Ajustes del Sistema → Privacidad y seguridad**, bajá hasta el mensaje sobre Recortito y elegí **Abrir igualmente**.
4. Hacé una captura. Cuando pida permiso, activá Recortito en **Grabación de pantalla** y volvé a abrirla.

En Mac no se actualiza sola: te avisa cuando hay una versión nueva y la bajás vos. Después de reemplazarla, puede capturar solo el fondo de pantalla. En ese caso, quitá Recortito de **Grabación de pantalla** y volvé a agregarla.

Para desinstalarla, salí de la app y llevala a la papelera. El historial y la configuración quedan en `~/Library/Application Support/Recortito`.

## Dos interfaces

- **Lite** abre una barra sobre la pantalla congelada: elegís qué capturar, hacés un retoque rápido y copiás, guardás o subís.
- **Completa** es una ventana con el editor, el historial, los destinos para compartir y toda la configuración.

| Acción | Windows | macOS |
|---|---|---|
| Abrir Lite | `Win + Alt + X` | `⌘ ⇧ 1` |
| Abrir Completa | `Win + Alt + C` | `⌘ ⇧ 2` |
| Capturar una región sin barra | `Win + Alt + Z` | sin asignar |
| Capturar la pantalla completa | `Win + Alt + V` | sin asignar |

Todos se cambian en Configuración, donde también podés asignar atajos para la ventana activa, la última región, copiar texto y tomar un color. En Windows 11, `Impr Pant` y `Win + Mayús + S` abren Recortes. **Reemplazar los atajos de Windows**, en Configuración, intenta que abran la app mientras está abierta, sin cambiar la configuración del sistema. Puede no funcionar en todas las versiones de Windows.

Lo que incluye la primera versión está en [CHANGELOG.md](CHANGELOG.md).

## Privacidad

Tus capturas no salen de tu computadora sin que lo pidas. La app solo busca actualizaciones en GitHub, y se puede desactivar. Para subir una captura elegís vos el servicio, y antes de usarlo la app te dice a dónde va la imagen. El detalle está en [PRIVACIDAD.md](PRIVACIDAD.md).

## Desarrollo

Necesitás Node.js 22.18 o posterior. No hace falta ningún compilador.

```sh
npm ci
npm run electron:install   # descarga Electron
npm run dev                # abre la app y recarga los cambios
npm run check              # tipos
npm test                   # pruebas
npm run e2e                # recorridos completos con pantalla inventada
npm run dist:win           # instalador y versión portátil en dist/
```

- [docs/arquitectura.md](docs/arquitectura.md): cómo está armada.
- [CONTRIBUTING.md](CONTRIBUTING.md): cómo colaborar.
- [docs/publicar.md](docs/publicar.md): cómo se publica una versión.

## Licencia

[MIT](LICENSE). Los componentes de terceros están en [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
