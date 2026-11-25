; AyBar : l'installeur et le désinstalleur ferment AyBar proprement (« AyBar.exe --quit ») au lieu de la tuer,
; pour que la barre des tâches Windows soit toujours restaurée. Le désinstalleur la restaure aussi par sécurité.

!macro aybarQuit
  IfFileExists "$INSTDIR\${APP_EXECUTABLE_FILENAME}" 0 +3
    ExecWait '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --quit'
    Sleep 2500
!macroend

!macro customInit
  !insertmacro aybarQuit
!macroend

!macro customUnInit
  !insertmacro aybarQuit
!macroend

!macro customUnInstall
  ; mise à jour (réinstallation par-dessus) : on garde le démarrage avec Windows, la nouvelle version reprend la main
  ${ifNot} ${isUpdated}
    IfFileExists "$INSTDIR\resources\restore-taskbar.ps1" 0 +2
      nsExec::Exec '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$INSTDIR\resources\restore-taskbar.ps1"'
    ; démarrage avec Windows
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${PRODUCT_NAME}"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${APP_ID}"
  ${endIf}
!macroend
