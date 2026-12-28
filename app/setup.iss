[Setup]
AppName=Gobro
AppVersion=0.1.21
DefaultDirName={localappdata}\Programs\Gobro
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
OutputDir=..
OutputBaseFilename=Gobro-Setup-0.1.21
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
[Icons]
Name: "{userprograms}\Gobro"; Filename: "{app}\gobro.exe"
[Run]
Filename: "{app}\gobro.exe"; Description: "Открыть Gobro"; Flags: postinstall nowait skipifsilent
