; WestCode installer: choose Offline or Online on a fresh install.
!include nsDialogs.nsh
Var WcOffline
Var WcOnline

!macro NSIS_HOOK_PREFINISHPAGE
  Page custom WcModePage WcModeLeave
!macroend

Function WcModePage
  ; an update (/P) never asks. The installer's own variable for this is declared after this file, so read the switch here
  ClearErrors
  ${GetOptions} $CMDLINE "/P" $0
  ${IfNot} ${Errors}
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
  ${NSD_CreateLabel} 14u 21u 92% 22u "Everything stays on this PC. Nothing to sign up for. Best if you use WestCode on your own."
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
