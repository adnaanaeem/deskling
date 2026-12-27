; "Uninstall before installing" runs the old uninstaller, which also removes "Start with Windows".
; Remember it when setup opens, before that can happen, and put it back at the end.
Var StartWithWindows
!define MUI_CUSTOMFUNCTION_GUIINIT RememberStart
!define RUNKEY "Software\Microsoft\Windows\CurrentVersion\Run"
!define OLDKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\Muse"

Function RememberStart
  ReadRegStr $StartWithWindows HKCU "${RUNKEY}" "${PRODUCTNAME}"
FunctionEnd

; Until 0.1.5 this app was called Muse. Other programs have that name too, so only ours is replaced.
; Its uninstaller closes it and leaves the settings and history, which this app goes on using.
!macro NSIS_HOOK_POSTINSTALL
  ReadRegStr $0 HKCU "${OLDKEY}" "Publisher"
  ReadRegStr $1 HKCU "${OLDKEY}" "InstallLocation"
  ${If} $0 == "adnaanaeem"
  ${AndIf} $1 == '"$LOCALAPPDATA\Muse"'
  ${AndIf} ${FileExists} "$LOCALAPPDATA\Muse\uninstall.exe"
    ReadRegStr $2 HKCU "${RUNKEY}" "Muse"
    ${If} $2 != ""
      StrCpy $StartWithWindows $2
    ${EndIf}
    ExecWait '"$LOCALAPPDATA\Muse\uninstall.exe" /S _?=$LOCALAPPDATA\Muse' $3
    ${If} $3 = 0
      Delete "$LOCALAPPDATA\Muse\uninstall.exe"
      RMDir "$LOCALAPPDATA\Muse"
    ${EndIf}
  ${EndIf}
  ${If} $StartWithWindows != ""
    WriteRegStr HKCU "${RUNKEY}" "${PRODUCTNAME}" '"$INSTDIR\${MAINBINARYNAME}.exe"'
  ${EndIf}
!macroend
