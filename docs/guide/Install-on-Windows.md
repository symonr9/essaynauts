# Install on Windows

You need 64-bit Windows 10 or 11. You don't need an account or administrator rights.

1. Open the [releases page](https://github.com/symonr9/essaynauts/releases) and download the `.exe` file from the newest release.
2. Open the file. If Windows says it protected your PC, choose **More info**, then **Run anyway**. This appears because the installer is not signed yet.
3. Follow the steps, then open Essaynauts from the Start menu.

## Check the download

Each release also has a `.json` file with the installer's SHA-256 checksum. To compare it, open PowerShell in your download folder and run this with the name of your file:

```powershell
Get-FileHash .\Essaynauts-Setup-0.1.0.exe
```

## Update

Download the newer installer and run it. It asks Essaynauts to quit first and stops if some writing is not saved. Your library stays.

Essaynauts does not look for updates by itself.

## Remove

Open Windows Settings, choose **Apps**, find Essaynauts and uninstall it. Your library stays in `%LOCALAPPDATA%\Essaynauts`. Delete that folder yourself only if you no longer want your writing.
