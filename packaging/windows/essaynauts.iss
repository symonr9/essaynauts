; Per-user offline installer. Build it with npm run package:windows.
; The library lives in %LOCALAPPDATA%\Essaynauts\library, outside {app}, and no step here touches it.
#ifndef AppVersion
  #error Run npm run package:windows
#endif

[Setup]
AppId={#AppIdentity}
AppName={#AppTitle}
AppVersion={#AppVersion}
VersionInfoVersion={#AppVersion}
AppPublisher=Essaynauts
DefaultDirName={localappdata}\Programs\{#AppTitle}
DisableProgramGroupPage=yes
; A folder outside the account's own may let other accounts replace the program.
DisableDirPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
SetupIconFile=essaynauts.ico
UninstallDisplayIcon={app}\Essaynauts.exe
LicenseFile={#Source}\LICENSE.txt
OutputDir={#Output}
OutputBaseFilename={#OutputName}
CloseApplications=no
RestartApplications=no

[Tasks]
Name: desktopicon; Description: "Create a &desktop shortcut"; Flags: unchecked

[Files]
; The launcher comes last. Until it is replaced, the earlier launcher still starts the earlier version.
Source: "{#Source}\versions\*"; DestDir: "{app}\versions"; Flags: recursesubdirs ignoreversion
Source: "{#Source}\*.txt"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#Source}\Essaynauts.exe"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{userprograms}\{#AppTitle}"; Filename: "{app}\Essaynauts.exe"; Comment: "Read, gather evidence and write on this device"
Name: "{userdesktop}\{#AppTitle}"; Filename: "{app}\Essaynauts.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\Essaynauts.exe"; Description: "Open Essaynauts"; Flags: nowait postinstall skipifsilent

[Code]
{ Ask the running copy to save, close its library and leave. It may refuse while writing is unsaved. }
function StopRunningCopy(): Boolean;
var
  Code: Integer;
begin
  Result := True;
  if FileExists(ExpandConstant('{app}\Essaynauts.exe')) then
    Result := Exec(ExpandConstant('{app}\Essaynauts.exe'), '--quit', '', SW_HIDE, ewWaitUntilTerminated, Code) and (Code = 0);
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  Result := '';
  if not StopRunningCopy() then
  begin
    Result := 'Essaynauts is still open. Finish or export your writing, choose Quit Essaynauts from the tray, then try again. Nothing was changed.';
    exit;
  end;
end;

{ Once this version is in place, remove the program files of earlier ones. Touch only folders Essaynauts made. }
procedure CurStepChanged(CurStep: TSetupStep);
var
  Found: TFindRec;
  Versions, Folder: String;
begin
  if CurStep <> ssPostInstall then exit;
  Versions := ExpandConstant('{app}\versions\');
  if FindFirst(Versions + '*', Found) then
  try
    repeat
      Folder := Versions + Found.Name;
      if (Found.Attributes and FILE_ATTRIBUTE_DIRECTORY <> 0) and (Found.Name <> '.') and (Found.Name <> '..')
        and (Found.Name <> '{#AppVersion}') and FileExists(Folder + '\app\start.cjs') then
        DelTree(Folder, True, True, True);
    until not FindNext(Found);
  finally
    FindClose(Found);
  end;
end;

function InitializeUninstall(): Boolean;
begin
  Result := StopRunningCopy();
  if not Result then
    SuppressibleMsgBox('Essaynauts is still open. Choose Quit Essaynauts from the tray, then uninstall again.', mbError, MB_OK, IDOK);
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  if CurUninstallStep = usPostUninstall then
    SuppressibleMsgBox('Essaynauts was removed. Your library was kept in' + #13#10 + ExpandConstant('{localappdata}\Essaynauts') + #13#10 + 'Delete that folder yourself if you no longer want your writing.', mbInformation, MB_OK, IDOK);
end;
