# 0050. Build the Windows launcher with the tools already in Windows

**Status** Proposed. In use since stage 1A, awaiting maintainer review. Settles the launcher language left open by [0038](0038-browser-launcher.md). On 2026-12-28 the maintainer chose an MSI, which replaces the Inno Setup program used until then.

## Context

The launcher starts the server, opens the browser, shows the tray menu and coordinates quitting. It should start quickly, add little to the download and build without a large toolchain.

## Decision

Write the launcher in C# and compile it with the .NET Framework compiler included in Windows 10 and 11. Package it with the signed Node.js runtime, the production server, migrations and license notices in one MSI built with the WiX Toolset. Install for the current user without administrator rights.

- Allow one launcher per installation and library. A second start asks the first to open a tab.
- Prefer one port and choose another when it is taken. Open a page only after the server proves its identity.
- Tie the server to the launcher, so ending the launcher cannot leave a hidden server.
- Before replacing files, setup asks the running copy to quit. It stops if writing is unsaved. Windows never closes Essaynauts to free a file.
- Install each version in its own folder and replace the launcher last. Remove the earlier version once the new one is in place. If a step fails, Windows Installer puts the earlier version back. If the new version cannot upgrade the library, it leaves the library unchanged and asks the reader to install the version they used before.
- An earlier version can be installed over a newer one.
- Uninstalling keeps the library.
- The MSI refuses to install over a build made with Inno Setup, because removing that one later would delete the new files. It asks the reader to remove the old build first.
- **Check for updates** explains how to install a newer version. It makes no network request.

## Build tool source

WiX 3.14.1 comes from its [official release](https://github.com/wixtoolset/wix3/releases/tag/wix3141rtm). The build downloads it once and checks a pinned SHA-256. It needs only the .NET Framework already in Windows. This version no longer receives updates. Later ones need the .NET SDK, and from version 6 the project asks commercial users for a fee.

## Releases

The [Release workflow](../../.github/workflows/release.yml) runs by hand from `main`. It stops if the version already has a tag or the same files have no passing `verify`. One job builds the MSI, installs it and removes it. A second job, the only one that can write to the repository, publishes it with its SHA-256 and the notes in `docs/releases/`.

## Alternatives

| Option | Reason against it now |
| --- | --- |
| Electron or Tauri | Adds another rendering engine or toolchain. [0057](0057-desktop-window.md) uses the engine in Windows. |
| Keep Inno Setup, alone or beside the MSI | It worked, but the build relied on a community copy of the tool. Two installers would share one folder and double the checks. |
| MSIX package | Windows refuses an unsigned one. |
| Go or Rust launcher | Small and fast, but needs a separate compiler and tray library. |
| Node.js launcher with a script | No tray icon without another native package. |

## Consequences and open work

The installer is unsigned, so Windows will warn readers until the project has a signing certificate. It adds a Start menu shortcut and no longer offers a desktop one. The compiler supports an older C# version. macOS and Linux need their own launchers.

## Verification

`npm run package:test` installs a separate test application and runs DESK-01, DESK-02 and LOCAL-03. It leaves the installed copy alone. The run covers a busy port, a second start, a forced stop, an upgrade while running, an upgrade that fails at its last step, a return to the earlier version and removal. The [reader journey](../phase-1/examples.md), worlds and recovery checks also run on the installed files. Nobody has cut the power during an upgrade. A clean Windows computer and keyboard use of the real tray still [need a person](../phase-1/stage-1a.md#results-so-far).
