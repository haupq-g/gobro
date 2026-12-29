[Setup]
AppName=Gobro
AppVersion=0.1.48
DefaultDirName={localappdata}\Programs\Gobro
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
OutputDir=..
OutputBaseFilename=Gobro-Setup-0.1.48
SetupIconFile=icons\icon.ico
UninstallDisplayIcon={app}\gobro.exe
Compression=none
WizardStyle=modern
DisableProgramGroupPage=yes
[Languages]
Name: "ru"; MessagesFile: "compiler:Languages\Russian.isl"
[Files]
Source: "{#Bundle}\gobro.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "ИНСТРУКЦИЯ.txt"; DestDir: "{app}"; Flags: ignoreversion
Source: "ui\Manrope-OFL.txt"; DestDir: "{app}"; Flags: ignoreversion
[Tasks]
Name: "desktopicon"; Description: "Создать ярлык на рабочем столе"; GroupDescription: "Ярлыки Gobro"
Name: "taskbar"; Description: "Открыть Проводник для закрепления на панели задач"; GroupDescription: "Ярлыки Gobro"; Flags: unchecked
[Icons]
Name: "{userprograms}\Gobro"; Filename: "{app}\gobro.exe"
Name: "{userdesktop}\Gobro"; Filename: "{app}\gobro.exe"; Tasks: desktopicon
[Registry]
Root: HKCU; Subkey: "Software\Clients\StartMenuInternet\Gobro.Local"; Flags: dontcreatekey uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\Gobro.LocalHTML"; Flags: dontcreatekey uninsdeletekey
Root: HKCU; Subkey: "Software\RegisteredApplications"; ValueName: "Gobro.Local"; Flags: dontcreatekey uninsdeletevalue
[Run]
Filename: "{app}\gobro.exe"; Parameters: "--register-browser"; Flags: waituntilterminated
Filename: "{app}\gobro.exe"; Description: "Открыть Gobro"; Flags: postinstall nowait skipifsilent
Filename: "{win}\explorer.exe"; Parameters: "/select,""{app}\gobro.exe"""; Tasks: taskbar; Flags: nowait skipifsilent; BeforeInstall: ExplainPin

[Code]
procedure ExplainPin;
begin
  MsgBox('В Проводнике нажмите правой кнопкой на выделенный gobro.exe и выберите «Закрепить на панели задач». В Windows 11 сначала может понадобиться пункт «Показать дополнительные параметры».', mbInformation, MB_OK);
end;
