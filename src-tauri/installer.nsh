; "Uninstall before installing" runs the old uninstaller, which also removes "Start with Windows".
; Remember it when setup opens, before that can happen, and put it back at the end.
Var StartWithWindows
!define MUI_CUSTOMFUNCTION_GUIINIT RememberStart

Function RememberStart
  ReadRegStr $StartWithWindows HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Muse"
FunctionEnd

!macro NSIS_HOOK_POSTINSTALL
  ${If} $StartWithWindows != ""
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Muse" '"$INSTDIR\${MAINBINARYNAME}.exe"'
  ${EndIf}
!macroend
