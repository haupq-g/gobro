[Setup]
AppId=local.gobro.chromium
AppName=Gobro Chromium
AppVersion=0.2.2
DefaultDirName={localappdata}\Programs\Gobro Chromium
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=..
OutputBaseFilename=Gobro-Chromium-Setup-0.2.2
SetupIconFile=..\app\icons\icon.ico
UninstallDisplayIcon={app}\gobro-chromium.exe
Compression=lzma2/fast
SolidCompression=yes
WizardStyle=modern
DisableProgramGroupPage=yes
CloseApplications=no
[Languages]
Name: "ru"; MessagesFile: "compiler:Languages\Russian.isl"
[Tasks]
Name: desktop; Description: "Создать отдельный ярлык Gobro Chromium на рабочем столе"
Name: import; Description: "Скопировать настройки, ссылки, закладки, список чтения и зашифрованные пароли из Gobro 0.1. Закройте старый браузер перед переносом."; Flags: unchecked; Check: CanImport
[Files]
Source: "dist\gobro-chromium.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "dist\host.json"; DestDir: "{app}"; Flags: ignoreversion
Source: "dist\Chromium-LICENSE.txt"; DestDir: "{app}"; Flags: ignoreversion
Source: "dist\shell\*"; DestDir: "{app}\shell"; Flags: recursesubdirs ignoreversion
Source: "dist\theme\manifest.json"; DestDir: "{app}\theme"; Flags: ignoreversion
Source: "dist\Chrome-bin\*"; DestDir: "{app}\Chrome-bin"; Flags: recursesubdirs ignoreversion
Source: "Инструкция.txt"; DestDir: "{app}"; Flags: ignoreversion
[Registry]
Root: HKCU; Subkey: "Software\Chromium\NativeMessagingHosts\local.gobro.chromium"; ValueType: string; ValueData: "{app}\host.json"; Flags: uninsdeletekey
[UninstallDelete]
Type: files; Name: "{app}\theme\Cached Theme.pak"
[Icons]
Name: "{userprograms}\Gobro Chromium"; Filename: "{app}\gobro-chromium.exe"
Name: "{userdesktop}\Gobro Chromium"; Filename: "{app}\gobro-chromium.exe"; Tasks: desktop
[Run]
Filename: "{app}\gobro-chromium.exe"; Parameters: "--import"; Tasks: import; Flags: skipifsilent waituntilterminated
Filename: "{app}\gobro-chromium.exe"; Description: "Открыть Gobro Chromium"; Flags: postinstall nowait skipifsilent
[Code]
function CanImport: Boolean;
begin
  Result := FileExists(ExpandConstant('{localappdata}\local.gobro.browser\profile.lock')) and
    not FileExists(ExpandConstant('{localappdata}\GobroChromium\Data\settings.json')) and
    not FileExists(ExpandConstant('{localappdata}\GobroChromium\Data\library.sqlite')) and
    not FileExists(ExpandConstant('{localappdata}\GobroChromium\Data\passwords.gobro'));
end;
function NextButtonClick(CurPageID: Integer): Boolean;
begin
  Result := True;
  if (CurPageID = wpSelectDir) and (Pos(',',WizardDirValue)>0) then begin
    MsgBox('Выберите путь без запятых.',mbError,MB_OK);
    Result := False;
  end;
end;
