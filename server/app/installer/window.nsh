; The installer's own window: one page with an "Instalar" button and one with a Japanese word
; while the files are copied. Included by installer.nsi in place of the wizard pages.
; Sizes are in pixels at 100% and go through ${Px}.

!define CREAM 0xF6F1E7
!define CREAM_BGR 0x00E7F1F6
!define TRACK_BGR 0x00C8DCE6 ; #e6dcc8
!define RED 0xB23327
!define RED_BGR 0x002733B2
!define MUTED 0x6B6057
!define WINDOW_W 535
!define WINDOW_H 385
!define WORDS 6

Caption "Instalação do Japonês App" ; on the taskbar; ${PRODUCTNAME} has no accent

Var Scale           ; of the pictures and the window, in %
Var UiFont
Var Installed       ; version already on this computer, or ""
Var DesktopCheckbox
Var DesktopShortcut ; 1 to create it
Var FolderLink
Var Handle

!macro Px out value
  IntOp ${out} ${value} * $Scale
  IntOp ${out} ${out} / 100
!macroend
!define Px "!insertmacro Px"

; Closes the app before its files are touched. The updater opens this installer and only then
; leaves, and with an AI in memory that takes a moment: while the app is leaving, Windows
; refuses to close it (error 351). So an update first waits, and a refusal is asked again.
!macro AppIsOpen out ; 1 or 0
  StrCpy ${out} 0
  !insertmacro RestartManager_StartSession $R0
  ${If} $R0 != ""
    !insertmacro RestartManager_RegisterFile $R0 "$INSTDIR\${MAINBINARYNAME}.exe"
    ${If} $0 = 0
      System::Call 'RSTRTMGR::RmGetList(p R0, *i .r1, *i .r2, p 0, *i .r3) i .r0'
      ${IfThen} $0 = ${ERROR_MORE_DATA} ${|} StrCpy ${out} 1 ${|}
    ${EndIf}
  ${EndIf}
!macroend

!macro CloseApp
  StrCpy $R5 0
  ${If} $UpdateMode = 1
    StrCpy $R5 20 ; checks before closing it, 250 ms apart
  ${EndIf}
  StrCpy $R6 0 ; 1 when the person agreed to close it
  close_again:
  StrCpy $R7 20 ; checks before giving up
  close_check:
  !insertmacro AppIsOpen $R4
  ${If} $R4 = 1
    ${If} $R5 > 0
      IntOp $R5 $R5 - 1
    ${Else}
      ${If} $PassiveMode <> 1
      ${AndIf} $R6 = 0
        MessageBox MB_OKCANCEL "O Japonês App está aberto.$\nClique em OK para fechar e continuar." /SD IDOK IDOK close_agreed
        !insertmacro RestartManager_EndSession $R0
        Abort "O Japonês App está aberto. Feche o app e tente de novo."
        close_agreed:
        StrCpy $R6 1
      ${EndIf}
      System::Call 'RSTRTMGR::RmShutdown(p R0, i ${RmForceShutdown}, p 0) i .r0'
      IntOp $R7 $R7 - 1
    ${EndIf}
    !insertmacro RestartManager_EndSession $R0
    ${If} $R7 > 0
      Sleep 250
      Goto close_check
    ${EndIf}
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "O Windows não deixou fechar o Japonês App.$\n$\nFeche o app e tente de novo." /SD IDCANCEL IDRETRY close_again
    Abort "A instalação não terminou. Feche o Japonês App e tente de novo."
  ${EndIf}
  ${If} $R0 != ""
    !insertmacro RestartManager_EndSession $R0
  ${EndIf}
!macroend

; Unpacks art\NAME-SCALE.bmp to $PLUGINSDIR\art.bmp
!macro PictureAt name scale
  ${If} $Scale = ${scale}
    File "/oname=$PLUGINSDIR\${name}.bmp" "${INSTALLERDIR}\art\${name}-${scale}.bmp"
  ${EndIf}
!macroend
!macro Picture name
  !insertmacro PictureAt ${name} 100
  !insertmacro PictureAt ${name} 125
  !insertmacro PictureAt ${name} 150
  !insertmacro PictureAt ${name} 175
  !insertmacro PictureAt ${name} 200
!macroend

; Moves a control of the page $Handle; every value at 100%
!macro Place control x y w h
  ${Px} $R1 ${x}
  ${Px} $R2 ${y}
  ${Px} $R3 ${w}
  ${Px} $R4 ${h}
  System::Call 'user32::SetWindowPos(p ${control}, p 0, i R1, i R2, i R3, i R4, i 0x14)' ; NOZORDER | NOACTIVATE
!macroend

; Puts a picture at the back of the page $Handle
!macro PlacePicture name x y
  !insertmacro Picture ${name}
  ${Px} $R1 ${x}
  ${Px} $R2 ${y}
  System::Call 'user32::CreateWindowEx(i 0, w "STATIC", w "", i 0x5400000E, i R1, i R2, i 0, i 0, p $Handle, p 0, p 0, p 0) p .R5' ; CHILD | VISIBLE | CLIPSIBLINGS | SS_BITMAP
  System::Call 'user32::LoadImage(p 0, w "$PLUGINSDIR\${name}.bmp", i 0, i 0, i 0, i 0x10) p .R6'
  SendMessage $R5 ${STM_SETIMAGE} 0 $R6
  System::Call 'user32::SetWindowPos(p R5, p 1, i 0, i 0, i 0, i 0, i 0x13)' ; to the bottom
!macroend

; Out of sight but working: Enter still presses Next, and the window's X needs Cancel
!macro HideButton id
  GetDlgItem $0 $HWNDPARENT ${id}
  System::Call 'user32::SetWindowPos(p r0, p 0, i -3000, i -3000, i 10, i 10, i 0x14)'
  System::Call 'user32::GetWindowLong(p r0, i -16) i .r1'
  IntOp $1 $1 & 0xFFFEFFFF ; no Tab stop
  System::Call 'user32::SetWindowLong(p r0, i -16, i r1)'
!macroend
!macro HideControl id
  GetDlgItem $0 $HWNDPARENT ${id}
  ShowWindow $0 ${SW_HIDE}
!macroend

!define MUI_CUSTOMFUNCTION_GUIINIT WindowInit
Function WindowInit
  ; The largest pictures that fit the screen's scale
  System::Call 'user32::GetDpiForWindow(p $HWNDPARENT) i .r0'
  IntOp $0 $0 * 100
  IntOp $0 $0 / 96
  StrCpy $Scale 100
  ${IfThen} $0 >= 125 ${|} StrCpy $Scale 125 ${|}
  ${IfThen} $0 >= 150 ${|} StrCpy $Scale 150 ${|}
  ${IfThen} $0 >= 175 ${|} StrCpy $Scale 175 ${|}
  ${IfThen} $0 >= 200 ${|} StrCpy $Scale 200 ${|}
  ; Keep that size when dragged to a screen with another scale
  System::Call 'user32::SetDialogDpiChangeBehavior(p $HWNDPARENT, i 1, i 1)'

  !insertmacro HideButton 1
  !insertmacro HideButton 2
  !insertmacro HideButton 3
  !insertmacro HideControl 1028
  !insertmacro HideControl 1034
  !insertmacro HideControl 1035
  !insertmacro HideControl 1036
  !insertmacro HideControl 1037
  !insertmacro HideControl 1038
  !insertmacro HideControl 1039
  !insertmacro HideControl 1045
  !insertmacro HideControl 1046
  !insertmacro HideControl 1256

  ; Title bar in the window's colour, with only the X
  System::Call 'user32::GetWindowLong(p $HWNDPARENT, i -16) i .r0'
  IntOp $0 $0 & 0xFFFCFFFF ; no minimize and maximize boxes
  System::Call 'user32::SetWindowLong(p $HWNDPARENT, i -16, i r0)'
  System::Call '*(i 3, i 3) p .r0' ; WTNCA_NODRAWCAPTION | WTNCA_NODRAWICON
  System::Call 'uxtheme::SetWindowThemeAttribute(p $HWNDPARENT, i 1, p r0, i 8)'
  System::Free $0
  System::Call 'dwmapi::DwmSetWindowAttribute(p $HWNDPARENT, i 35, *i ${CREAM_BGR}, i 4)' ; Windows 11
  SetCtlColors $HWNDPARENT "" ${CREAM}

  ; Client area of WINDOW_W x WINDOW_H, in the middle of the screen
  ${Px} $1 ${WINDOW_W}
  ${Px} $2 ${WINDOW_H}
  System::Call '*(i 0, i 0, i r1, i r2) p .r0'
  System::Call 'user32::GetWindowLong(p $HWNDPARENT, i -16) i .r3'
  System::Call 'user32::GetWindowLong(p $HWNDPARENT, i -20) i .r4'
  System::Call 'user32::GetDpiForWindow(p $HWNDPARENT) i .r5'
  System::Call 'user32::AdjustWindowRectExForDpi(p r0, i r3, i 0, i r4, i r5)'
  System::Call '*$0(i .r3, i .r4, i .r5, i .r6)'
  System::Free $0
  IntOp $5 $5 - $3
  IntOp $6 $6 - $4
  System::Call 'user32::GetSystemMetrics(i 0) i .r3'
  System::Call 'user32::GetSystemMetrics(i 1) i .r4'
  IntOp $3 $3 - $5
  IntOp $3 $3 / 2
  IntOp $4 $4 - $6
  IntOp $4 $4 / 2
  System::Call 'user32::SetWindowPos(p $HWNDPARENT, p 0, i r3, i r4, i r5, i r6, i 0x34)' ; NOZORDER | NOACTIVATE | FRAMECHANGED
  GetDlgItem $0 $HWNDPARENT 1018 ; where the pages go
  System::Call 'user32::SetWindowPos(p r0, p 0, i 0, i 0, i r1, i r2, i 0x14)'

  ${Px} $0 -14
  System::Call 'gdi32::CreateFont(i r0, i 0, i 0, i 0, i 400, i 0, i 0, i 0, i 1, i 0, i 0, i 5, i 0, w "Segoe UI") p .s'
  Pop $UiFont
FunctionEnd

; --- First page ---

Page custom HomeShow HomeLeave
Function HomeShow
  ${IfThen} $PassiveMode = 1 ${|} Abort ${|}
  nsDialogs::Create 1018
  Pop $Handle
  SetCtlColors $Handle "" ${CREAM}

  ReadRegStr $Installed SHCTX "${UNINSTKEY}" "DisplayVersion"
  StrCpy $R8 "Instalar"
  StrCpy $R9 ""
  ${If} $Installed == ""
    !insertmacro Picture go-install
    CopyFiles /SILENT "$PLUGINSDIR\go-install.bmp" "$PLUGINSDIR\go.bmp"
  ${Else}
    nsis_tauri_utils::SemverCompare "${VERSION}" $Installed
    Pop $0
    ${If} $0 = 0
      StrCpy $R8 "Instalar de novo"
      StrCpy $R9 "A versão ${VERSION} já está instalada"
      !insertmacro Picture go-again
      CopyFiles /SILENT "$PLUGINSDIR\go-again.bmp" "$PLUGINSDIR\go.bmp"
    ${ElseIf} $0 = -1
      StrCpy $R8 "Instalar mesmo assim"
      StrCpy $R9 "Você já tem a $Installed, mais nova que esta (${VERSION})"
      !insertmacro Picture go-older
      CopyFiles /SILENT "$PLUGINSDIR\go-older.bmp" "$PLUGINSDIR\go.bmp"
    ${Else}
      StrCpy $R8 "Atualizar"
      StrCpy $R9 "Da versão $Installed para a ${VERSION}"
      !insertmacro Picture go-update
      CopyFiles /SILENT "$PLUGINSDIR\go-update.bmp" "$PLUGINSDIR\go.bmp"
    ${EndIf}
  ${EndIf}

  ${NSD_CreateBitmap} 0 0 10 10 "$R8"
  Pop $0
  ${NSD_OnClick} $0 HomeInstall
  ${NSD_SetBitmap} $0 "$PLUGINSDIR\go.bmp" $1
  !insertmacro Place $0 140 210 254 46

  ${NSD_CreateCheckbox} 0 0 10 10 "Criar atalho na área de trabalho"
  Pop $DesktopCheckbox
  SendMessage $DesktopCheckbox ${WM_SETFONT} $UiFont 0
  SetCtlColors $DesktopCheckbox "" ${CREAM}
  ${If} $Installed == ""
  ${OrIf} ${FileExists} "$DESKTOP\${PRODUCTNAME}.lnk"
    ${NSD_Check} $DesktopCheckbox
  ${EndIf}

  ${If} $Installed == ""
    !insertmacro Place $DesktopCheckbox 100 271 222 22
    ${NSD_CreateLink} 0 0 10 10 "Mudar a pasta"
    Pop $FolderLink
    SendMessage $FolderLink ${WM_SETFONT} $UiFont 0
    SetCtlColors $FolderLink ${RED} ${CREAM}
    ${NSD_OnClick} $FolderLink HomeFolder
    !insertmacro Place $FolderLink 344 272 110 22
  ${Else}
    ; An update stays where the app is
    !insertmacro Place $DesktopCheckbox 157 271 222 22
  ${EndIf}

  ${NSD_CreateLabel} 0 0 10 10 "$R9"
  Pop $R7
  ${NSD_AddStyle} $R7 ${SS_CENTER}|${SS_NOPREFIX}|0x4000 ; SS_ENDELLIPSIS
  SendMessage $R7 ${WM_SETFONT} $UiFont 0
  SetCtlColors $R7 ${MUTED} ${CREAM}
  !insertmacro Place $R7 20 302 495 22

  !insertmacro PlacePicture home 0 0
  nsDialogs::Show
FunctionEnd

Function HomeInstall
  Pop $0
  System::Call 'user32::PostMessage(p $HWNDPARENT, i 0x408, p 1, p 0)' ; next page
FunctionEnd

Function HomeFolder
  Pop $0
  nsDialogs::SelectFolderDialog "Onde instalar o Japonês App?" "$INSTDIR"
  Pop $0
  ${If} $0 == error
    Return
  ${EndIf}
  ; Always in a folder of its own: uninstalling clears it
  ${GetFileName} "$0" $1
  ${If} $1 != "${PRODUCTNAME}"
    StrCpy $1 $0 1 -1
    ${IfThen} $1 == "\" ${|} StrCpy $0 $0 -1 ${|}
    StrCpy $0 "$0\${PRODUCTNAME}"
  ${EndIf}
  StrCpy $INSTDIR $0
  ${NSD_SetText} $R7 "Pasta: $INSTDIR"
FunctionEnd

Function HomeLeave
  ${NSD_GetState} $DesktopCheckbox $DesktopShortcut
FunctionEnd

; --- While it installs ---

!macro InstallingPage
  !define MUI_PAGE_CUSTOMFUNCTION_SHOW InstallingShow
  !insertmacro MUI_PAGE_INSTFILES
!macroend

Function InstallingShow
  FindWindow $Handle "#32770" "" $HWNDPARENT ; the page
  SetCtlColors $Handle "" ${CREAM}
  !insertmacro Place $Handle 0 0 ${WINDOW_W} ${WINDOW_H}

  GetDlgItem $0 $Handle 1016 ; list of files
  ShowWindow $0 ${SW_HIDE}
  GetDlgItem $0 $Handle 1027 ; "show details"
  ShowWindow $0 ${SW_HIDE}

  GetDlgItem $0 $Handle 1004 ; progress bar, flat and in the app's red
  System::Call 'uxtheme::SetWindowTheme(p r0, w "", w "")'
  System::Call 'user32::GetWindowLong(p r0, i -20) i .r1'
  IntOp $1 $1 & 0xFFFDFDFF ; no edges
  System::Call 'user32::SetWindowLong(p r0, i -20, i r1)'
  System::Call 'user32::GetWindowLong(p r0, i -16) i .r1'
  IntOp $1 $1 & 0xFF7FFFFF ; no border
  IntOp $1 $1 | 0x04000001 ; CLIPSIBLINGS | PBS_SMOOTH
  System::Call 'user32::SetWindowLong(p r0, i -16, i r1)'
  SendMessage $0 0x0409 0 ${RED_BGR}   ; PBM_SETBARCOLOR
  SendMessage $0 0x2001 0 ${TRACK_BGR} ; PBM_SETBKCOLOR
  !insertmacro Place $0 77 262 380 8

  GetDlgItem $0 $Handle 1006 ; what is happening now
  System::Call 'user32::GetWindowLong(p r0, i -16) i .r1'
  IntOp $1 $1 & 0xFFFFFFE0 ; its kind of text goes from one line at the left
  IntOp $1 $1 | 0x04000001 ; to CLIPSIBLINGS | SS_CENTER
  System::Call 'user32::SetWindowLong(p r0, i -16, i r1)'
  SendMessage $0 ${WM_SETFONT} $UiFont 0
  SetCtlColors $0 ${MUTED} ${CREAM}
  !insertmacro Place $0 30 280 475 44

  System::Call 'kernel32::GetTickCount() i .r0'
  IntOp $0 $0 & 0x7FFFFFFF
  IntOp $0 $0 / 16 ; the clock ticks every ~16 ms
  IntOp $0 $0 % ${WORDS}
  !macro Word n
    ${If} $0 = ${n}
      !insertmacro PlacePicture word-${n} 57 52
    ${EndIf}
  !macroend
  !insertmacro Word 0
  !insertmacro Word 1
  !insertmacro Word 2
  !insertmacro Word 3
  !insertmacro Word 4
  !insertmacro Word 5
  !insertmacro PlacePicture wait 0 0
FunctionEnd
