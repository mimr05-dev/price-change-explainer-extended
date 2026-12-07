; Inno Setup script. Expects the staged files in ..\stage (see .github/workflows/release.yml).
; Contains the Node.js runtime, the built app, the embedded SQLite driver and the small sample data.
; No key, no .env, no accounts, no company data: the first-run page asks for them.
#ifndef AppVersion
  #define AppVersion "1.0.0"
#endif

[Setup]
AppId={{B3D6E1A4-2F7C-4C55-9E21-7A0C5D1E8F02}
AppName=Price Change Explainer Extended
AppVersion={#AppVersion}
AppPublisher=Mohamed Irsshad (student project)
DefaultDirName={autopf}\PriceChangeExplainerExtended
DefaultGroupName=Price Change Explainer Extended
OutputDir=..\dist
OutputBaseFilename=PriceChangeExplainerExtended-Setup-{#AppVersion}
Compression=lzma2
SolidCompression=yes
ArchitecturesInstallIn64BitMode=x64compatible
PrivilegesRequired=lowest

[Files]
Source: "..\stage\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion

[Icons]
Name: "{group}\Price Change Explainer Extended"; Filename: "{app}\node\node.exe"; Parameters: """{app}\app\src\scripts\launch.mjs"""; WorkingDir: "{app}\app\src"
Name: "{group}\Uninstall"; Filename: "{uninstallexe}"
Name: "{userdesktop}\Price Change Explainer Extended"; Filename: "{app}\node\node.exe"; Parameters: """{app}\app\src\scripts\launch.mjs"""; WorkingDir: "{app}\app\src"

[Run]
Filename: "{app}\node\node.exe"; Parameters: """{app}\app\src\scripts\launch.mjs"""; WorkingDir: "{app}\app\src"; Description: "Start now"; Flags: nowait postinstall skipifsilent

[Code]
// The database, backups and settings live in %APPDATA%\PriceChangeExplainerExtended and survive updates.
procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  if CurUninstallStep = usPostUninstall then
    if MsgBox('Also remove my data (database, backups and settings)?', mbConfirmation, MB_YESNO or MB_DEFBUTTON2) = IDYES then
      DelTree(ExpandConstant('{userappdata}\PriceChangeExplainerExtended'), True, True, True);
end;
