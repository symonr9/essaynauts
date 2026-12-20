# 0050. Build the Windows launcher with the tools already in Windows

**Status** Proposed. In use since stage 1A, awaiting maintainer review. Settles the launcher language left open by [0038](0038-browser-launcher.md).

## Context

The launcher starts the server, opens the browser, shows the tray menu and coordinates quitting. It should start quickly, add little to the download and build without a large toolchain.

## Decision

Write the launcher in C# and compile it with the .NET Framework compiler included in Windows 10 and 11. Package it with the signed Node.js runtime, the production server, migrations and license notices using Inno Setup. Install for the current user without administrator rights.

- Allow one launcher per installation and library. A second start asks the first to open a tab.
- Prefer one port and choose another when it is taken. Open a page only after the server proves its identity.
- Tie the server to the launcher, so ending the launcher cannot leave a hidden server.
- Before replacing files, setup asks the running copy to quit. It stops if writing is unsaved.
- Install each version in its own folder and replace the launcher last. An interrupted upgrade leaves the earlier version able to start. Remove it once the new one is in place. If the new version cannot upgrade the library, it leaves the library unchanged and asks the reader to install the version they used before.
- Uninstalling keeps the library.
- **Check for updates** explains how to install a newer version. It makes no network request.

## Build tool source

Inno Setup comes from the pinned `innosetup` npm package, a community copy of version 6.4.1. The build checks the maintainer's signature on the compiler. The setup loader files inside it are unsigned, so the build compares them with fixed checksums. Before a public release, build with the official Inno Setup download and compare the results.

## Alternatives

| Option | Reason against it now |
| --- | --- |
| Electron or Tauri | Adds another rendering engine or toolchain. [0038](0038-browser-launcher.md) uses the reader's browser. |
| Go or Rust launcher | Small and fast, but needs a separate compiler and tray library. |
| Node.js launcher with a script | No tray icon without another native package. |

## Consequences and open work

The installer is unsigned, so Windows will warn readers until the project has a signing certificate. The compiler supports an older C# version. macOS and Linux need their own launchers.

## Verification

`npm run package:test` installs a separate test application and runs DESK-01, DESK-02 and LOCAL-03. It leaves the installed copy alone. The run covers a busy port, a second start, a forced stop, an upgrade while running, an interrupted upgrade, a return to the earlier version and removal. The [reader journey](../phase-1/examples.md), worlds and recovery checks also run on the installed files. A clean Windows computer and keyboard use of the real tray still [need a person](../phase-1/stage-1a.md#results-so-far).
