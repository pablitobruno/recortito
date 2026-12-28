# Publicar Recortito

Precios y requisitos relevados en diciembre de 2026. Confirmalos en el sitio de cada servicio antes de pagar.

## Decisiones tomadas

| Tema | Decisión | Costo |
|---|---|---|
| Nombre | Recortito | Consultar es gratis; registrar la marca, no |
| Repositorio de GitHub | Público, en una cuenta personal | Gratis, incluidas las compilaciones |
| Firma en Windows | Salir sin firma y, en paralelo, preparar Microsoft Store | Gratis |
| Apple Developer Program | Por ahora no se paga; hace falta para una versión de Mac estable | USD 99 por año |

Tené en cuenta que la Store, Apple y los certificados a nombre de una persona muestran tu nombre legal.

### Nombre

El 2026-12-28 no se encontró otra app llamada Recortito en Microsoft Store, Google Play, App Store, Chrome Web Store, winget, npm ni GitHub, ni una marca parecida en el INPI. Falta la base de la OMPI (WIPO Global Brand Database), que pide una verificación humana. Es una búsqueda, no un informe legal.

**El `appId` (`app.recortito.desktop`) y el `productName` no se pueden cambiar después de publicar** sin que las instalaciones existentes queden sueltas y se pierdan la configuración y, en Mac, los permisos.

## Primera versión, paso a paso

1. **Cuenta.** Activá la verificación en dos pasos en GitHub. Mientras no haya firma, quien entre a tu cuenta puede mandarles un programa a todos los usuarios.
2. **Repositorio.** Creá uno público y vacío, sin README ni licencia.
3. **Conectar la app.** En `src/shared/repo.ts`, reemplazá `null` por `'tu-usuario/tu-repositorio'`. Con `null` la app no busca actualizaciones, y `release.yml` se niega a compilar si no coincide.
4. **Titular.** Revisá quién figura en `LICENSE` y en `electron-builder.yml` (`copyright` y `author`). Hoy dice "Colaboradores de Recortito".
5. **Fecha.** En `CHANGELOG.md`, cambiá `## [0.1.0] (sin publicar)` por la fecha, con el formato `## [0.1.0] (2027-01-31)`, y corré `npm run novedades`.
6. **Subir.** El primer mensaje tiene que empezar con `chore:` para que no se proponga ya otra versión:

   ```sh
   git init -b main
   git add .
   git commit -m "chore: versión inicial"
   git remote add origin https://github.com/tu-usuario/tu-repositorio.git
   git push -u origin main
   ```

   Hasta publicar la 0.1.0, todos los cambios tienen que empezar con `chore:`, `ci:`, `test:` o `build:`. Con `fix:` o `feat:` se propone una versión nueva con cosas que ya están en esta. Si aparece esa propuesta, no la aceptes: cerrala después de publicar la 0.1.0.

7. **Permisos de Actions.** En el repositorio: *Settings → Actions → General → Workflow permissions*, marcá *Allow GitHub Actions to create and approve pull requests*. Sin eso no se crean las propuestas de versión.
8. **Acciones fijadas.** `ci.yml` y `release.yml` ya usan cada acción por su commit completo, con la versión en un comentario, para que nadie pueda cambiarla sin que lo veas. `dependabot.yml` propone las novedades: revisalas antes de aceptarlas.
9. **Proteger `main`.** *Settings → Rules → Rulesets*: exigí una propuesta y que pase `probar (windows-2025, --win)`, y bloqueá los *force push*.
10. **Compilar.** Esperá a que `ci` termine bien. Después, *Actions → versiones → Run workflow*. Crea el borrador `v0.1.0` con los archivos de Windows. Si falla por algo pasajero, usá *Re-run failed jobs*. Si hay que corregir código, borrá el borrador, subí el arreglo y corrélo de nuevo.
11. **Probar.** Bajá el instalador del borrador y probalo en una máquina limpia (Windows Sandbox o una virtual): instalar, capturar, cerrar, desinstalar.
12. **Publicar.** *Releases → v0.1.0 → Edit → Publish release*. Recién ahí lo ven los usuarios.

`ci.yml` y `release.yml` ya se usaron para la 0.1.0. La propuesta automática de versión todavía no se probó.

## Las versiones siguientes

1. Cada cambio en `main` con `feat:`, `fix:`, `perf:` o `mant:` (una versión sin cambios de funciones) actualiza una propuesta con la próxima versión y su registro de cambios.
2. Las pruebas de esa propuesta no arrancan solas: apretá *Approve workflows to run*.
3. Revisá la redacción, porque es lo que se ve en "Novedades", y aceptá la propuesta.
4. `versiones` compila y deja un borrador. Probalo y publicalo. Si falla y hay que corregir código, sacá otra versión: no uses *Run workflow*, porque la etiqueta ya apunta al código anterior.

No demores en publicar el borrador: la etiqueta ya existe y las versiones beta la consultan.

**Antes de anunciar la app**, probá una actualización real: publicá 0.1.0, instalala, publicá 0.1.1 y comprobá que se actualiza sola. Todavía no se hizo.

**Si sale una versión mala**, publicá otra con un número mayor. No borres ni reemplaces la anterior: la app nunca vuelve a una versión más vieja.

**Versiones beta:** usá un número como `0.2.0-beta.1` y marcá *Set as a pre-release*. Las reciben solo quienes lo activaron en Configuración.

## Firma en Windows

Sin firma, Windows muestra "Windows protegió su PC". Se sigue con *Más información → Ejecutar de todas formas*; conviene explicarlo en la página de descarga. La reputación arranca de cero en cada versión, y Control inteligente de aplicaciones puede bloquear el instalador sin dar opción.

Ningún certificado evita ese aviso desde el primer día, ni siquiera los EV. No gastes en uno por ese motivo.

### Microsoft Store: la mejor opción gratuita

Microsoft firma el paquete, así que no hay aviso ni hace falta certificado. Las actualizaciones las maneja la Store.

1. Registrate en `storedeveloper.microsoft.com`; desde ahí no se cobra, ni como persona ni como empresa. Piden documento y selfie. **Persona o empresa no se puede cambiar después.** No se pudo confirmar que Argentina figure en la lista actual de países: fijate en el selector antes de contar con esto.
2. Reservá el nombre. Partner Center te da tres valores para agregar en `electron-builder.yml`:

   ```yaml
   appx:
     identityName: ...
     publisher: CN=...
     publisherDisplayName: ...
     applicationId: Recortito
     languages: [es-AR, es-ES]
   ```

3. Generá el paquete con `npm run build` y `npx electron-builder --win appx --publish never`. Hay que subir un paquete de este tipo: los `.exe` solo se aceptan ya firmados.
4. Justificá el permiso `runFullTrust`: "Captura la pantalla y registra atajos globales cuando el usuario lo pide". Te piden la dirección pública de `PRIVACIDAD.md`.

Sin probar dentro de ese paquete: `Impr Pant`, el inicio con Windows (se informó que la función de Electron no anda ahí) y la carpeta de datos.

### SignPath Foundation: firma gratuita para el instalador

Exige licencia abierta, que el proyecto ya esté publicado, compilaciones automáticas y una **reputación comprobable**. Pedirlo apenas sale la primera versión puede terminar en rechazo: conviene esperar a tener usuarios. Ya firman programas parecidos, como Flameshot. Los requisitos están en `signpath.org/terms`; `CODE_SIGNING_POLICY.md` y `PRIVACIDAD.md` ya están escritos. Si aceptan, hay que nombrarlos en la política y sumar la firma a `release.yml` **antes** de generar el instalador y `latest.yml`; firmar después rompe las actualizaciones.

### Certum: alternativa paga

*Open Source Code Signing* en la nube, EUR 49. Certum no confirma ni descarta a residentes de Argentina: preguntales antes. Pide un código del celular para entrar, así que firmar automáticamente en GitHub es dudoso. Desde marzo de 2026 los certificados duran 460 días como máximo: es un gasto y una tarea recurrente.

Azure Artifact Signing no está disponible para Argentina.

**Elegí bien la firma definitiva.** Una vez que salga una versión firmada con `publisherName`, las siguientes tienen que llevar la misma. Para cambiar, primero hay que publicar una versión que liste los dos nombres.

## macOS

`ci.yml` y `release.yml` trabajan solo con Windows hasta que la app se pruebe en una Mac. Para sumarla, agregá `- { sistema: macos-26, destino: --mac }` a la lista de `probar` y a la de `compilar`, `dist/*.dmg` y `dist/*.zip` a los archivos que se suben, y `*.dmg *.zip` a la línea de `sha256sum`.

Sin Apple Developer Program, la app se puede descargar pero no sirve como versión estable:

- El primer arranque se permite a mano en Ajustes del Sistema → Privacidad y seguridad.
- El permiso de grabación de pantalla se pierde en cada actualización.
- No se puede actualizar sola.

Cuando lo tengas (USD 99 por año, como persona, con tu nombre legal y verificación en dos pasos):

1. Creá un certificado *Developer ID Application* eligiendo la autoridad **G2**. La anterior vence el 1 de febrero de 2027.
2. En `electron-builder.yml`, en `mac`: borrá `identity` y poné `hardenedRuntime: true` y `notarize: true`.
3. En `src/main/app-update/updater.ts`, poné `MAC_DEVELOPER_ID` en `true`.
4. En `release.yml`, pasale al paso *Empaquetar* los secretos `CSC_LINK`, `CSC_KEY_PASSWORD`, `APPLE_API_KEY`, `APPLE_API_KEY_ID` y `APPLE_API_ISSUER`, solo en el trabajo de Mac.

Lo que hay que probar en una Mac está en [mac.md](mac.md).

## Windows en ARM

Por ahora se publica solo para x64, que en Windows 11 ARM corre emulado. koffi trae un binario por arquitectura y npm instala solo el de la máquina donde corre. Para sumar ARM:

1. Instalá también el otro binario antes de empaquetar: `npm install --no-save --force @koromix/koffi-win32-arm64@3.5.1`.
2. Agregá `arm64` a los `target` de `win` y `${arch}` a los dos `artifactName`.
3. Compilá las dos arquitecturas en el mismo trabajo, para que `latest.yml` nombre a ambas.
4. Probalo en una máquina ARM. No se hizo.

## Mantenimiento

- **No actualices `electron-builder` ni `electron-updater` a la versión siguiente (27 y 7) sin leer su guía de migración.** Cambian cómo se firman las actualizaciones, y una clave perdida deja a los usuarios sin poder actualizar.
- Electron mantiene solo sus tres últimas versiones principales y saca una cada ocho semanas. Actualizalo seguido: trae los arreglos de seguridad de Chromium.
- `node scripts/licencias.mjs` rehace los avisos de terceros cuando cambian las dependencias.
