# Política de firma de código

## Estado actual

**Los instaladores todavía no están firmados.** Windows puede mostrar "Windows protegió su PC" y macOS pide permitir la app a mano. Cuando haya firma, esta página dirá quién la emite.

Mientras tanto, cada versión incluye un archivo `SHA256SUMS.txt`. Para comprobar una descarga en PowerShell:

```powershell
Get-FileHash .\Recortito-*.exe -Algorithm SHA256
```

En la Terminal de una Mac:

```sh
shasum -a 256 Recortito-Mac-*.dmg
```

El resultado tiene que coincidir con el del archivo. Eso detecta una descarga dañada o cambiada en el camino, pero no reemplaza a una firma: quien controle el repositorio controla los dos archivos.

## Reglas

- Solo se distribuye lo que compila GitHub Actions a partir del código público de este repositorio, con el flujo `.github/workflows/release.yml`. Nunca se publica algo compilado en una computadora personal.
- Cada versión queda como borrador hasta que una persona la revisa y la publica.
- Solo se va a firmar el código de este proyecto. Los programas de terceros que vienen incluidos conservan su propia firma, o ninguna.
- Los cambios de personas sin permiso de escritura entran por una propuesta revisada por quien mantiene el proyecto.
- Quienes puedan aprobar cambios o versiones tienen que usar verificación en dos pasos.

## Responsables

- Revisión y aceptación de cambios: quien mantiene el repositorio.
- Aprobación de versiones y firmas: quien mantiene el repositorio.

## Privacidad

Este programa no transfiere información a otros sistemas salvo que lo pida la persona que lo usa, o para buscar actualizaciones. El detalle está en [PRIVACIDAD.md](PRIVACIDAD.md).
