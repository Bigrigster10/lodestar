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

; One page before it installs: the privacy policy, and a tick box for what Lodestar looks up online by itself.
; Without the tick, a file in the data folder says so. Lodestar's own switch in Settings is that same file (see lookups in main.js).
; electron-builder has a place for a license page, and this goes there. A silent install or update shows no page and leaves the choice alone.
!define PRIVACY_FILE "${__FILEDIR__}\privacy.txt"   ; written by privacy-text.js
!macro licensePage
  !include nsDialogs.nsh
  Var /GLOBAL LookupsBox
  Var /GLOBAL Lookups
  ; electron-builder made a function that skips the page in an update, and meant it for the next page of its own kind. This isn't one.
  !define SKIP_IN_UPDATE ${MUI_PAGE_CUSTOMFUNCTION_PRE}
  !undef MUI_PAGE_CUSTOMFUNCTION_PRE
  Page custom privacyPage privacyLeave

  Function privacyPage
    Call ${SKIP_IN_UPDATE}
    !insertmacro MUI_HEADER_TEXT "Your privacy" "Lodestar keeps your games and achievements on this PC."
    nsDialogs::Create 1018
    Pop $0
    ${if} $0 == error
      Abort
    ${endIf}
    nsDialogs::CreateControl EDIT ${DEFAULT_STYLES}|${WS_TABSTOP}|${WS_VSCROLL}|${ES_MULTILINE}|${ES_READONLY} ${WS_EX_STATICEDGE} 0 0 100% 97u ""
    Pop $1
    SendMessage $1 ${EM_SETLIMITTEXT} 0 0
    InitPluginsDir
    File "/oname=$PLUGINSDIR\privacy.txt" "${PRIVACY_FILE}"
    FileOpen $2 "$PLUGINSDIR\privacy.txt" r
    ${do}
      ClearErrors
      FileReadUTF16LE $2 $3
      ${if} ${Errors}
        ${break}
      ${endIf}
      SendMessage $1 ${EM_REPLACESEL} 0 "STR:$3"
    ${loop}
    FileClose $2
    SendMessage $1 ${EM_SETSEL} 0 0
    SendMessage $1 ${EM_SCROLLCARET} 0 0
    ${NSD_CreateCheckbox} 0 103u 100% 11u "&Look things up online"
    Pop $LookupsBox
    ${NSD_CreateLabel} 12u 115u 95% 22u "Lets Lodestar check for new versions and get names and pictures for your games by itself. You can change this in Settings at any time."
    Pop $4
    ${ifNot} ${FileExists} "$APPDATA\${PRODUCT_NAME}\no-lookups.txt"
      ${NSD_Check} $LookupsBox
    ${endIf}
    GetDlgItem $4 $HWNDPARENT 1
    SendMessage $4 ${WM_SETTEXT} 0 "STR:&Install"
    ${NSD_SetFocus} $4
    nsDialogs::Show
  FunctionEnd

  Function privacyLeave
    ${NSD_GetState} $LookupsBox $Lookups
  FunctionEnd
!macroend

!macro customInstall
  ${if} $Lookups == "${BST_CHECKED}"
    Delete "$APPDATA\${PRODUCT_NAME}\no-lookups.txt"
  ${elseIf} $Lookups == "${BST_UNCHECKED}"
    CreateDirectory "$APPDATA\${PRODUCT_NAME}"
    FileOpen $0 "$APPDATA\${PRODUCT_NAME}\no-lookups.txt" w
    FileWrite $0 "While this file is here, Lodestar looks nothing up online by itself. Settings, Your data has the switch for it.$\r$\n"
    FileClose $0
  ${endIf}
!macroend
