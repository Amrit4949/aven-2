; Aven stands in Windows' "Open with" for the kinds it can bring in, and takes files dropped onto its sign. It never
; makes itself the program that opens them: nothing under the key of any kind of file is written, only Aven's own key
; under "Applications". Uninstalling takes it away.

!define AVEN_OPEN "Software\Classes\Applications\${APP_EXECUTABLE_FILENAME}"

!macro avenKind KIND
  WriteRegStr SHCTX "${AVEN_OPEN}\SupportedTypes" "${KIND}" ""
!macroend

!macro customInstall
  WriteRegStr SHCTX "${AVEN_OPEN}" "FriendlyAppName" "${PRODUCT_NAME}"
  WriteRegStr SHCTX "${AVEN_OPEN}\shell\open\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'
  !insertmacro avenKind ".md"
  !insertmacro avenKind ".markdown"
  !insertmacro avenKind ".txt"
  !insertmacro avenKind ".text"
  !insertmacro avenKind ".html"
  !insertmacro avenKind ".htm"
  !insertmacro avenKind ".enex"
  !insertmacro avenKind ".png"
  !insertmacro avenKind ".jpg"
  !insertmacro avenKind ".jpeg"
  !insertmacro avenKind ".gif"
  !insertmacro avenKind ".webp"
  !insertmacro avenKind ".bmp"
  !insertmacro avenKind ".svg"
  !insertmacro avenKind ".pdf"
  !insertmacro avenKind ".webm"
  !insertmacro avenKind ".mp3"
  !insertmacro avenKind ".m4a"
  !insertmacro avenKind ".wav"
  !insertmacro avenKind ".ogg"
  !insertmacro avenKind ".opus"
  !insertmacro avenKind ".aac"
  ; Tells Windows that what can open files has changed.
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend

!macro customUnInstall
  DeleteRegKey SHCTX "${AVEN_OPEN}"
  ; "Start with Windows" goes with Aven; an update keeps it.
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Aven 2"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "Aven 2"
  ${endIf}
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend
