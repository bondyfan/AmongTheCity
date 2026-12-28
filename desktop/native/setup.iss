[Setup]
AppId=AmongTheCity.Native
AppName=Among The City
AppVersion=0.3.{#Build}
AppPublisher=Among The City
AppPublisherURL=https://amongthecity.pages.dev/
DefaultDirName={localappdata}\Programs\Among The City
DefaultGroupName=Among The City
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
AppMutex=AmongTheCityNativePlayer
UninstallDisplayIcon={app}\AmongTheCity.exe
SetupIconFile=city.ico
WizardStyle=modern
WizardImageFile=setup-art.bmp
DisableWelcomePage=no
ArchiveExtraction=full
OutputDir=.
OutputBaseFilename=AmongTheCity-Native
Compression=lzma2/fast
SolidCompression=yes
CloseApplications=no

[Languages]
Name: "cz"; MessagesFile: "compiler:Languages\Czech.isl"

[Tasks]
Name: "desktopicon"; Description: "Vytvořit zástupce na ploše"

[Files]
Source: "{src}\City.zip"; DestDir: "{app}"; ExternalSize: {#Expanded}; Hash: "{#Digest}"; Flags: external extractarchive ignoreversion recursesubdirs createallsubdirs; Check: LocalData
Source: "https://github.com/bondyfan/AmongTheCity/releases/download/{#Tag}/City.zip"; DestName: "City.zip"; DestDir: "{app}"; ExternalSize: {#Expanded}; Hash: "{#Digest}"; Flags: external download extractarchive ignoreversion recursesubdirs createallsubdirs; Check: not LocalData

[Icons]
Name: "{autoprograms}\Among The City"; Filename: "{app}\AmongTheCity.exe"; WorkingDir: "{app}"
Name: "{autodesktop}\Among The City"; Filename: "{app}\AmongTheCity.exe"; WorkingDir: "{app}"; Tasks: desktopicon

[Run]
Filename: "{app}\AmongTheCity.exe"; Description: "Spustit Among The City"; Flags: nowait postinstall skipifsilent

[Code]
var
  HasData: Boolean;
function LocalData: Boolean;
begin
  Result := HasData;
end;

procedure InitializeWizard;
var
  DataFile: String;
begin
  DataFile := ExpandConstant('{src}\City.zip');
  HasData := False;
  if FileExists(DataFile) then
    HasData := CompareText(GetSHA256OfFile(DataFile), '{#Digest}') = 0;
  WizardForm.WelcomeLabel2.Caption := 'Vítej v Pardubicích.' + #13#10 + #13#10 +
    'Průvodce připraví hru pro Windows s nativním WebGPU. Instalace stáhne herní data ({#Megabytes} MB). Další spuštění už nevyžaduje rozbalování.' +
    '' + #13#10 + #13#10 + 'Postup a nastavení zůstanou při aktualizaci zachované.';
end;
