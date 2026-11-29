; AyBar : l'installeur et le désinstalleur ferment AyBar proprement (« AyBar.exe --quit ») au lieu de la tuer,
; pour que la barre des tâches Windows soit toujours restaurée. Le désinstalleur la restaure aussi par sécurité.

!macro aybarQuit
  IfFileExists "$INSTDIR\${APP_EXECUTABLE_FILENAME}" 0 aybar_quit_done
    ExecWait '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --quit'
    ; AyBar rend la barre Windows avant de se fermer (jusqu'à ~7 s sur un PC lent) : on attend sa vraie fin, 15 s au plus
    StrCpy $R9 0
    aybar_quit_wait:
      Sleep 500
      nsExec::Exec 'cmd /c tasklist /fi "imagename eq ${APP_EXECUTABLE_FILENAME}" /nh | find /i "${APP_EXECUTABLE_FILENAME}"'
      Pop $R8
      StrCmp $R8 0 0 aybar_quit_done
      IntOp $R9 $R9 + 1
      IntCmp $R9 30 aybar_quit_done aybar_quit_wait aybar_quit_done
  aybar_quit_done:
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
