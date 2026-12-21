; What Lodestar's setup file does on top of electron-builder's own steps.
; Uninstalling also takes Lodestar out of "Start with Windows" (an update leaves it alone). The data folder always stays.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${APP_ID}"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "${APP_ID}"
    ; The uninstaller works from inside the program's folder, so Windows kept that folder, empty. Step out and remove it
    ; (without /r: a folder with something in it stays).
    SetOutPath "$TEMP"
    RMDir "$INSTDIR"
  ${endIf}
!macroend
