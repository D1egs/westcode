; WestCode installer: choose Offline or Online on a fresh install.
!include nsDialogs.nsh
Var WcOffline
Var WcOnline

!macro NSIS_HOOK_PREFINISHPAGE
  Page custom WcModePage WcModeLeave
!macroend

Function WcModePage
  ${If} $PassiveMode = 1
    Abort
  ${EndIf}
  ; updates keep the choice made before
  IfFileExists "$APPDATA\WestCode\mode" 0 +2
    Abort
  !insertmacro MUI_HEADER_TEXT "How do you want to use WestCode?" "You can switch any time in Settings → Account."
  nsDialogs::Create 1018
  Pop $0
  ${NSD_CreateRadioButton} 0 6u 100% 14u "Offline — no account"
  Pop $WcOffline
  ${NSD_CreateLabel} 14u 21u 92% 22u "Use WestCode without an account. Online models and connected tools can still send data to their providers."
  Pop $0
  ${NSD_CreateRadioButton} 0 52u 100% 14u "Online — with an account"
  Pop $WcOnline
  ${NSD_CreateLabel} 14u 67u 92% 22u "Pick a username and profile, for using WestCode with friends."
  Pop $0
  ${NSD_Check} $WcOffline
  nsDialogs::Show
FunctionEnd

Function WcModeLeave
  CreateDirectory "$APPDATA\WestCode"
  FileOpen $1 "$APPDATA\WestCode\mode" w
  ${NSD_GetState} $WcOnline $0
  ${If} $0 == ${BST_CHECKED}
    FileWrite $1 "online"
  ${Else}
    FileWrite $1 "offline"
  ${EndIf}
  FileClose $1
FunctionEnd
