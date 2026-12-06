; SEKAI 中心 Windows 安裝程式（Inno Setup 6）。.github/workflows/win-build.yml 在 GitHub 的 Windows 機器上編：
;   ISCC.exe /DAppVer=1.0.0 windows\installer\SekaiCenter.iss
; 要先有 windows\build\publish\（dotnet publish 的結果）與 windows\build\MicrosoftEdgeWebview2Setup.exe（微軟的 WebView2 引導程式）。
; 產物：windows\build\SEKAI-Center-windows-setup.exe
;
; · 裝在使用者自己的資料夾（%LOCALAPPDATA%\Programs\SEKAICenter），不用系統管理員權限、不跳 UAC。
; · 開始功能表捷徑；桌面捷徑可選。登錄 sekaicenter:// 網址（HKCU，只影響這個使用者）。
; · 這台電腦沒有 WebView2 執行階段（Windows 11 與大部分 Windows 10 已內建）才跑微軟的引導程式裝起來。
; · 解除安裝在「設定 → 應用程式」；會問要不要一起刪掉登入狀態與離線下載（%LOCALAPPDATA%\SEKAICenter），預設保留。
; · 沒有程式碼簽章：下載後 SmartScreen 會跳「Windows 已保護您的電腦」，按「其他資訊 → 仍要執行」（下載頁有圖解）。

#ifndef AppVer
  #define AppVer "1.0.0"
#endif
#define AppExe "SEKAICenter.exe"
#define Build "..\build"
#define Lang AddBackslash(CompilerPath) + "Languages\"

[Setup]
AppId={{E8B79DEB-3FCC-4D34-9B95-BAA86378BC53}
AppName=SEKAI 中心
AppVersion={#AppVer}
AppVerName=SEKAI 中心 {#AppVer}
AppPublisher=project-sekai-center.com
AppPublisherURL=https://project-sekai-center.com/
AppSupportURL=https://project-sekai-center.com/me/help/windows
AppCopyright=SEKAI 資源中心 · project-sekai-center.com
VersionInfoVersion={#AppVer}
DefaultDirName={localappdata}\Programs\SEKAICenter
DisableDirPage=yes
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
OutputDir={#Build}
OutputBaseFilename=SEKAI-Center-windows-setup
SetupIconFile=..\AppIcon.ico
UninstallDisplayIcon={app}\{#AppExe}
UninstallDisplayName=SEKAI 中心
Compression=lzma2/ultra64
SolidCompression=yes
LZMANumBlockThreads=4
WizardStyle=modern
ShowLanguageDialog=auto
LanguageDetectionMethod=uilanguage
; 正在執行的 App（含收在通知區域的）：安裝前先關掉（PrepareToInstall 與 Windows 的重新啟動管理員）
CloseApplications=force
RestartApplications=no

[Languages]
Name: "en"; MessagesFile: "compiler:Default.isl"
#if FileExists(Lang + "ChineseTraditional.isl")
Name: "zh"; MessagesFile: "compiler:Languages\ChineseTraditional.isl"
#endif
Name: "ja"; MessagesFile: "compiler:Languages\Japanese.isl"

[CustomMessages]
en.WebView2Installing=Installing Microsoft Edge WebView2 Runtime (needed to show web pages)...
en.DeleteData=Also delete SEKAI Center's sign-in, settings and offline playlist downloads on this PC?%n%nChoose No to keep them for a later reinstall.
ja.WebView2Installing=Microsoft Edge WebView2 ランタイムをインストールしています（Web ページの表示に必要です）...
ja.DeleteData=このパソコンに保存されているログイン状態・設定・オフライン再生用にダウンロードした曲も削除しますか？%n%n「いいえ」を選ぶと、再インストール時にそのまま使えます。
#if FileExists(Lang + "ChineseTraditional.isl")
zh.WebView2Installing=正在安裝 Microsoft Edge WebView2 執行階段（顯示網頁需要）...
zh.DeleteData=也要刪掉這台電腦上 SEKAI 中心的登入狀態、設定與離線下載的歌嗎？%n%n選「否」會保留，之後重新安裝還在。
#endif

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[InstallDelete]
; 程式資料夾整個換新（舊版留下的檔案不要混在一起）；使用者資料不在這裡，不受影響
Type: filesandordirs; Name: "{app}\*"

[Files]
Source: "{#Build}\publish\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "{#Build}\MicrosoftEdgeWebview2Setup.exe"; DestDir: "{tmp}"; Flags: deleteafterinstall; Check: NeedsWebView2

[Icons]
Name: "{autoprograms}\SEKAI 中心"; Filename: "{app}\{#AppExe}"; Comment: "project-sekai-center.com"
Name: "{autodesktop}\SEKAI 中心"; Filename: "{app}\{#AppExe}"; Tasks: desktopicon

[Registry]
; sekaicenter://db/songs 這種網址直接用 App 開
Root: HKCU; Subkey: "Software\Classes\sekaicenter"; ValueType: string; ValueName: ""; ValueData: "URL:SEKAI Center"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\sekaicenter"; ValueType: string; ValueName: "URL Protocol"; ValueData: ""
Root: HKCU; Subkey: "Software\Classes\sekaicenter\DefaultIcon"; ValueType: string; ValueName: ""; ValueData: """{app}\{#AppExe}"",0"
Root: HKCU; Subkey: "Software\Classes\sekaicenter\shell\open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\{#AppExe}"" ""%1"""

[Run]
Filename: "{tmp}\MicrosoftEdgeWebview2Setup.exe"; Parameters: "/silent /install"; StatusMsg: "{cm:WebView2Installing}"; Flags: waituntilterminated; Check: NeedsWebView2
Filename: "{app}\{#AppExe}"; Description: "{cm:LaunchProgram,SEKAI 中心}"; Flags: nowait postinstall skipifsilent

[Code]
const
  WV2 = '{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}';

function WebView2At(Root: Integer; Key: String): Boolean;
var
  V: String;
begin
  Result := RegQueryStringValue(Root, Key, 'pv', V) and (V <> '') and (V <> '0.0.0.0');
end;

{ WebView2 執行階段裝了沒：全機（32／64 位元登錄）或只裝給這個使用者，有一個就算 }
function NeedsWebView2: Boolean;
begin
  Result := not (WebView2At(HKLM32, 'SOFTWARE\Microsoft\EdgeUpdate\Clients\' + WV2)
    or WebView2At(HKLM64, 'SOFTWARE\Microsoft\EdgeUpdate\Clients\' + WV2)
    or WebView2At(HKCU, 'Software\Microsoft\EdgeUpdate\Clients\' + WV2));
end;

{ 關掉還在執行（含收在通知區域）的 App，檔案才換得掉、刪得掉 }
procedure CloseApp;
var
  Code: Integer;
begin
  Exec(ExpandConstant('{sys}\taskkill.exe'), '/f /im {#AppExe}', '', SW_HIDE, ewWaitUntilTerminated, Code);
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  CloseApp;
  Result := '';
end;

function InitializeUninstall: Boolean;
begin
  CloseApp;
  Result := True;
end;

{ 解除安裝完：問要不要連登入狀態、設定與離線下載一起刪（預設保留；靜默解除安裝不問、保留） }
procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  if (CurUninstallStep = usPostUninstall) and not UninstallSilent then
    if MsgBox(CustomMessage('DeleteData'), mbConfirmation, MB_YESNO or MB_DEFBUTTON2) = IDYES then
      DelTree(ExpandConstant('{localappdata}\SEKAICenter'), True, True, True);
end;
