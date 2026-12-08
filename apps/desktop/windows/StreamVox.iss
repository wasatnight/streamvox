#define AppName "StreamVox by VoxTexto"
#define AppVersion "0.2.0-beta.6"

[Setup]
AppId=StreamVox-by-VoxTexto
AppName={#AppName}
AppVersion={#AppVersion}
VersionInfoVersion=0.2.0.6
AppPublisher=VoxTexto
AppPublisherURL=https://github.com/wasatnight/streamvox
DefaultDirName={localappdata}\Programs\StreamVox
DefaultGroupName=StreamVox
DisableProgramGroupPage=yes
ArchitecturesAllowed=x64os
ArchitecturesInstallIn64BitMode=x64os
PrivilegesRequired=lowest
MinVersion=10.0.19041
CloseApplications=yes
CloseApplicationsFilter=StreamVox.exe
RestartApplications=no
SetupIconFile=..\src-tauri\icons\icon.ico
UninstallDisplayIcon={app}\StreamVox.exe
OutputDir={#OutputPath}
OutputBaseFilename=StreamVox-{#AppVersion}-Windows-x64-Setup
Compression=lzma2
SolidCompression=yes
WizardStyle=modern

[Languages]
Name: "spanish"; MessagesFile: "compiler:Languages\Spanish.isl"
Name: "english"; MessagesFile: "compiler:Default.isl"

[Files]
Source: "{#StagePath}\app\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "{#StagePath}\MicrosoftEdgeWebView2Setup.exe"; DestDir: "{tmp}"; Flags: deleteafterinstall; Check: NeedsWebView
Source: "{#StagePath}\VC_redist.x64.exe"; DestDir: "{tmp}"; Flags: deleteafterinstall; Check: NeedsVCRuntime

[Icons]
Name: "{autoprograms}\StreamVox"; Filename: "{app}\StreamVox.exe"

[Run]
Filename: "{tmp}\MicrosoftEdgeWebView2Setup.exe"; Parameters: "/silent /install"; StatusMsg: "Microsoft Edge WebView2"; Check: NeedsWebView; Flags: waituntilterminated
Filename: "{tmp}\VC_redist.x64.exe"; Parameters: "/install /passive /norestart"; StatusMsg: "Microsoft Visual C++ Runtime"; Check: NeedsVCRuntime; Flags: shellexec waituntilterminated
Filename: "{app}\StreamVox.exe"; Description: "{cm:LaunchProgram,{#AppName}}"; Flags: nowait postinstall skipifsilent

[Code]
function HasWebView(RootKey: Integer): Boolean;
var
  Version: String;
begin
  Result := RegQueryStringValue(RootKey, 'Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}', 'pv', Version)
    and (Version <> '') and (Version <> '0.0.0.0');
end;

function NeedsWebView(): Boolean;
begin
  Result := not (HasWebView(HKLM32) or HasWebView(HKCU));
end;

function NeedsVCRuntime(): Boolean;
var
  Installed, Minor: Cardinal;
  Key: String;
begin
  Key := 'SOFTWARE\Microsoft\VisualStudio\14.0\VC\Runtimes\x64';
  Result := not (RegQueryDWordValue(HKLM64, Key, 'Installed', Installed)
    and (Installed = 1) and RegQueryDWordValue(HKLM64, Key, 'Minor', Minor) and (Minor >= 29));
end;
