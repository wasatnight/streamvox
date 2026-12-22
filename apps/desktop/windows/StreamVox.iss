#define AppName "StreamVox"

[Setup]
AppId=StreamVox-VoicePreview
AppName={#AppName}
AppVersion={#AppVersion}
VersionInfoVersion={#FileVersion}
AppPublisher=VoxTexto
AppPublisherURL=https://github.com/wasatnight/streamvox
DefaultDirName={localappdata}\Programs\StreamVox-VoicePreview
DefaultGroupName=StreamVox
DisableProgramGroupPage=yes
ArchitecturesAllowed=x64os
ArchitecturesInstallIn64BitMode=x64os
PrivilegesRequired=lowest
MinVersion=10.0.19041
CloseApplications=yes
CloseApplicationsFilter=StreamVoxPreview.exe
RestartApplications=no
SetupIconFile=..\src-tauri\icons\icon.ico
UninstallDisplayName={#AppName}
UninstallDisplayIcon={app}\StreamVoxPreview.exe
OutputDir={#OutputPath}
OutputBaseFilename=StreamVox-VoicePreview-{#AppVersion}-Windows-x64-Setup
Compression=lzma2
SolidCompression=yes
WizardStyle=modern

[Languages]
Name: "spanish"; MessagesFile: "compiler:Languages\Spanish.isl"
Name: "english"; MessagesFile: "compiler:Default.isl"

[Files]
Source: "{#StagePath}\app\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\StreamVox\StreamVox"; Filename: "{app}\StreamVoxPreview.exe"

[InstallDelete]
Type: files; Name: "{autoprograms}\StreamVox Beta de prueba.lnk"

[Run]


[CustomMessages]
spanish.StreamVoxWebViewMissing=Falta Microsoft Edge WebView2 Runtime. Instálalo desde Microsoft y vuelve a ejecutar este instalador.
english.StreamVoxWebViewMissing=Microsoft Edge WebView2 Runtime is missing. Install it from Microsoft and run this installer again.
spanish.StreamVoxWebViewOpen=¿Abrir la página oficial de Microsoft?
english.StreamVoxWebViewOpen=Open the official Microsoft page?


[Code]

const
  StreamVoxWebViewPage = 'https://developer.microsoft.com/en-us/microsoft-edge/webview2/consumer';

procedure OpenStreamVoxWebViewPage();
var
  BrowserError: Integer;
begin
  if not ShellExec('open', StreamVoxWebViewPage, '', '', SW_SHOWNORMAL, ewNoWait, BrowserError) then
    Log('Could not open the official WebView2 page: ' + IntToStr(BrowserError));
end;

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

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  ScriptPath, ScriptText, PowerShellPath: String;
  ResultCode: Integer;
begin
  Result := '';
  if NeedsWebView() then
  begin
    Result := CustomMessage('StreamVoxWebViewMissing') + #13#10 + StreamVoxWebViewPage;
    Log(Result);
    if not WizardSilent() then
      if MsgBox(Result + #13#10#13#10 + CustomMessage('StreamVoxWebViewOpen'),
        mbConfirmation, MB_YESNO) = IDYES then
        OpenStreamVoxWebViewPage();
    Exit;
  end;

  if not NeedsVCRuntime() then
    Exit;

  ScriptPath := ExpandConstant('{tmp}\install-vcredist.ps1');

  ScriptText :=
    '$ErrorActionPreference = ''Stop''' + #13#10 +
    '$ProgressPreference = ''SilentlyContinue''' + #13#10 +
    '$file = Join-Path $PSScriptRoot ''VC_redist.x64.exe''' + #13#10 +
    'try {' + #13#10 +
    '  Invoke-WebRequest -Uri ''https://aka.ms/vc14/vc_redist.x64.exe'' -OutFile $file -UseBasicParsing' + #13#10 +
    '  $sig = Get-AuthenticodeSignature -LiteralPath $file' + #13#10 +
    '  if ($sig.Status -ne ''Valid'' -or $sig.SignerCertificate.Subject -notmatch ''CN=Microsoft Corporation(?:,|$)'') { exit 10 }' + #13#10 +
    '  $p = Start-Process -FilePath $file -ArgumentList ''/install /passive /norestart'' -Verb RunAs -Wait -PassThru' + #13#10 +
    '  exit $p.ExitCode' + #13#10 +
    '} catch { exit 11 }' + #13#10 +
    'finally { Remove-Item -LiteralPath $file -Force -ErrorAction SilentlyContinue }';

  if not SaveStringToFile(ScriptPath, ScriptText, False) then
  begin
    Result := 'Could not prepare Microsoft Visual C++ installation.';
    Exit;
  end;

  PowerShellPath := ExpandConstant(
    '{sys}\WindowsPowerShell\v1.0\powershell.exe');

  if not Exec(PowerShellPath,
    '-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "' +
    ScriptPath + '"',
    '', SW_HIDE, ewWaitUntilTerminated, ResultCode) then
  begin
    Result := 'Could not start Microsoft Visual C++ installation.';
    Exit;
  end;

  if (ResultCode = 3010) or (ResultCode = 1641) then
  begin
    NeedsRestart := True;
    Result := 'Microsoft Visual C++ requires a restart. Restart Windows and run StreamVox Setup again.';
  end
  else if ResultCode <> 0 then
    Result := 'Microsoft Visual C++ installation failed. Code: ' +
      IntToStr(ResultCode)
  else if NeedsVCRuntime() then
    Result := 'Microsoft Visual C++ runtime could not be verified.';
end;
