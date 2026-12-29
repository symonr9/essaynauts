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

Inno Setup comes from the pinned `innosetup` npm package, a community copy of version 6.4.1. The build checks the maintainer's signature on the compiler. The setup loader files inside it are unsigned, so the build compares them with fixed checksums. On 2026-12-28 every program and library in the package matched the [official 6.4.1 download](https://github.com/jrsoftware/issrc/releases/tag/is-6_4_1), whose SHA-256 is `f41760e1f1ae15d2089bb6ab162e21720b92ae7506ed70667b39200063d68e34`. Repeat that comparison before changing the version.

## Releases

The [Release workflow](../../.github/workflows/release.yml) runs by hand from `main`. It stops if the version already has a tag or the same files have no passing `verify`. One job builds the installer, installs it and removes it. A second job, the only one that can write to the repository, publishes it with its SHA-256 and the notes in `docs/releases/`.

## Alternatives

| Option | Reason against it now |
| --- | --- |
| MSI | Tried on 2026-12-28 and dropped. The maintainer judged it unnecessary complexity beside a working setup program. |
| Electron or Tauri | Adds another rendering engine or toolchain. [0057](0057-desktop-window.md) uses the engine in Windows. |
| Go or Rust launcher | Small and fast, but needs a separate compiler and tray library. |
| Node.js launcher with a script | No tray icon without another native package. |

## Consequences and open work

The installer is unsigned, so Windows will warn readers. The project plans to apply for free signing under a proposed [code signing policy](../code-signing.md). A signed release can still show the warning until enough people have downloaded it. The compiler supports an older C# version. macOS and Linux need their own launchers.

## Verification

`npm run package:test` installs a separate test application and runs DESK-01, DESK-02 and LOCAL-03. It leaves the installed copy alone. The run covers a busy port, a second start, a forced stop, an upgrade while running, an interrupted upgrade, a return to the earlier version and removal. The [reader journey](../phase-1/examples.md), worlds and recovery checks also run on the installed files. A clean Windows computer and keyboard use of the real tray still [need a person](../phase-1/stage-1a.md#results-so-far).
