Unicode True
!include "MUI2.nsh"
!include "FileFunc.nsh"
!include "LogicLib.nsh"
!define APP_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\FolioTrace"
Var ExtractOnly
Var PreviousDir
Name "FolioTrace"
OutFile "release\FolioTrace-${VERSION}-安装程序.exe"
InstallDir "$LOCALAPPDATA\Programs\FolioTrace"
InstallDirRegKey HKCU "${APP_KEY}" "InstallLocation"
RequestExecutionLevel user
SetCompressor /SOLID lzma
!define MUI_ICON "art\icon.ico"
!define MUI_UNICON "art\icon.ico"
BrandingText "FolioTrace   ${VERSION}"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\FolioTrace.exe"
!define MUI_WELCOMEPAGE_TITLE "安装FolioTrace"
!define MUI_WELCOMEPAGE_TEXT "下一步可选择安装位置。安装后会为当前用户创建桌面和开始菜单快捷方式。$\r$\n$\r$\n需要 Windows 10/11 x64 和 Microsoft Edge WebView2 运行时。$\r$\n$\r$\n新资料库默认保存在安装目录下的 Library\FolioTrace。升级沿用原资料库，卸载时保留。更新前请退出 FolioTrace。"
!insertmacro MUI_PAGE_WELCOME
!define MUI_DIRECTORYPAGE_TEXT_TOP "首次使用时，资料库默认跟随安装位置。目标不可写或已被占用时，改用 %LOCALAPPDATA%\FolioTrace。升级沿用已有资料库。"
!define MUI_DIRECTORYPAGE_TEXT_DESTINATION "安装文件夹"
!define MUI_PAGE_CUSTOMFUNCTION_LEAVE CheckDestination
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipExtractFinish
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "SimpChinese"

Function .onInit
 StrCpy $ExtractOnly 0
 ${GetParameters} $0
 ClearErrors
 ${GetOptions} "$0" "/EXTRACTONLY" $1
 ${IfNot} ${Errors}
  StrCpy $ExtractOnly 1
 ${EndIf}
 ReadRegStr $PreviousDir HKCU "${APP_KEY}" "InstallLocation"
 ; Releases before 1.2.0 stored the full executable path as DisplayIcon.
 ${If} $PreviousDir == ""
  ReadRegStr $0 HKCU "${APP_KEY}" "DisplayIcon"
  ${GetParent} "$0" $1
  ${If} $0 == "$1\FolioTrace.exe"
   StrCpy $PreviousDir "$1"
   ${If} $INSTDIR == "$LOCALAPPDATA\Programs\FolioTrace"
    StrCpy $INSTDIR "$PreviousDir"
   ${EndIf}
  ${EndIf}
 ${EndIf}
 ; Never extract into the active installation by default. Explicit /D paths are retained.
 ${If} $ExtractOnly == 1
  ${If} $INSTDIR == "$PreviousDir"
  ${OrIf} $INSTDIR == "$LOCALAPPDATA\Programs\FolioTrace"
   ${If} ${Silent}
    SetErrorLevel 2
    Abort
   ${EndIf}
   StrCpy $INSTDIR "$TEMP\FolioTrace-Extract"
  ${EndIf}
 ${EndIf}
 ClearErrors
FunctionEnd

Function SkipExtractFinish
 ${If} $ExtractOnly == 1
  Abort
 ${EndIf}
FunctionEnd

Function CheckDestination
 ; NSIS GetFullPathName may return an empty string for a new nested folder.
 StrCpy $0 "$INSTDIR"
 StrCmp $0 "" conflict
 StrCmp $0 "$LOCALAPPDATA\FolioTrace" conflict
 ${If} $PreviousDir != ""
 ${AndIf} $0 == "$PreviousDir"
  StrCmp $ExtractOnly 1 conflict
  IfFileExists "$0\FolioTrace.exe" 0 checkFiles
  IfFileExists "$0\Uninstall.exe" allowed
 ${EndIf}
 checkFiles:
 IfFileExists "$0\FolioTrace.exe" conflict
 IfFileExists "$0\WebView2Loader.dll" conflict
 IfFileExists "$0\Uninstall.exe" conflict
 IfFileExists "$0\runtime\*.*" conflict
 IfFileExists "$0\runtime" conflict
 allowed:
 Return
 conflict:
 MessageBox MB_OK|MB_ICONEXCLAMATION "此位置已有程序、运行环境或本地资料库。请选择其他文件夹，以免覆盖现有文件。" /SD IDOK
 ${If} ${Silent}
  SetErrorLevel 2
 ${EndIf}
 Abort
FunctionEnd

Section
 Call CheckDestination
 SetOutPath "$INSTDIR"
 File "release\FolioTrace-${VERSION}\FolioTrace.exe"
 File "release\FolioTrace-${VERSION}\WebView2Loader.dll"
 SetOutPath "$INSTDIR\runtime"
 !include "release\runtime-files.nsh"
 SetOutPath "$INSTDIR"
 ${If} $ExtractOnly == 1
  Return
 ${EndIf}
 WriteUninstaller "$INSTDIR\Uninstall.exe"
 CreateShortcut "$DESKTOP\FolioTrace.lnk" "$INSTDIR\FolioTrace.exe"
 CreateShortcut "$SMPROGRAMS\FolioTrace.lnk" "$INSTDIR\FolioTrace.exe"
 WriteRegStr HKCU "${APP_KEY}" "DisplayName" "FolioTrace"
 WriteRegStr HKCU "${APP_KEY}" "DisplayIcon" "$INSTDIR\FolioTrace.exe"
 WriteRegStr HKCU "${APP_KEY}" "DisplayVersion" "${VERSION}"
 WriteRegStr HKCU "${APP_KEY}" "InstallLocation" "$INSTDIR"
 WriteRegStr HKCU "${APP_KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
SectionEnd
Section "Uninstall"
 ; An older installation might remain after the user chose a different directory.
 ReadRegStr $0 HKCU "${APP_KEY}" "InstallLocation"
 ${If} $0 == "$INSTDIR"
  Delete "$DESKTOP\FolioTrace.lnk"
  Delete "$SMPROGRAMS\FolioTrace.lnk"
  DeleteRegKey HKCU "${APP_KEY}"
 ${Else}
  ; A copied uninstaller alone is not evidence that this is the product folder.
  IfFileExists "$INSTDIR\FolioTrace.exe" 0 done
  IfFileExists "$INSTDIR\runtime\service.cjs" 0 done
 ${EndIf}
 Delete "$INSTDIR\FolioTrace.exe"
 Delete "$INSTDIR\WebView2Loader.dll"
 Delete "$INSTDIR\runtime\node.exe"
 Delete "$INSTDIR\runtime\service.cjs"
 Delete "$INSTDIR\runtime\mcp.cjs"
 Delete "$INSTDIR\runtime\office-worker.cjs"
 Delete "$INSTDIR\runtime\FolioPreview.exe"
 Delete "$INSTDIR\runtime\FolioUpdate.exe"
 Delete "$INSTDIR\runtime\LICENSES.txt"
 Delete "$INSTDIR\runtime\NODE-LICENSE.txt"
 Delete "$INSTDIR\runtime\RUST-LICENSES.txt"
 RMDir "$INSTDIR\runtime"
 Delete "$INSTDIR\Uninstall.exe"
 RMDir "$INSTDIR"
 done:
SectionEnd

