; Siempre por usuario: sin elegir "todos los usuarios" y sin pedir permisos de administrador.
!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${APP_ID}"
    ; La copia del instalador que se guarda para actualizar: no tiene datos de nadie.
    RMDir /r "$LOCALAPPDATA\recortito-updater"
    ; En una desinstalación silenciosa se conservan los datos.
    MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "¿Borrar también el historial de capturas, la configuración y las claves guardadas?$\r$\n$\r$\nLas imágenes de tu carpeta de capturas no se tocan." /SD IDNO IDNO conservar
      RMDir /r "$APPDATA\${APP_FILENAME}"
    conservar:
  ${endIf}
!macroend
