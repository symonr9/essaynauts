# 0057. Open Essaynauts in its own window on Windows

**Status** Accepted for Windows. The maintainer chose a WebView2 window, packaging for Windows only and a close button that quits. Replaces the choice of the default browser in [0038](0038-browser-launcher.md). The rest of that record still applies.

## Context

People who install a Windows program expect it to open as one. A browser tab is easy to lose among others and leaves the reader to discover the tray icon. The installer should stay small, work offline and add little to maintain.

## Decision

Show the local application in a window drawn by [WebView2](https://learn.microsoft.com/en-us/microsoft-edge/webview2/), the web engine that Windows 11 includes and updates. Keep the local server, the launcher and the tray. macOS and Linux readers run the source in their browser.

- **Closing the last window quits.** Quit waits for saves first. If writing is unsaved, the window stays open and the reader chooses.
- **A second start returns to the open window.** It does not change the page.
- **Settings and New essay never discard writing.** The page follows its own link. If it has no such link, another window opens.
- **After the server stops unexpectedly, a new window signs in.** The earlier window stays open with its unsaved text. It can save again if the server returns to the same port. Otherwise copy or export the text.
- **Quit and Windows sign-out wait for unsaved writing.** The reader can return to it, try again or close without it.
- **Websites open in the default browser.**
- **Without WebView2, pages open in the default browser** as before. Closing the tab then leaves the tray running.

## Threats and checks

This changes the boundary in [0049](0049-local-session.md). The window has its own engine profile in the `window` folder beside the library, apart from the reader's browser. Each start uses an empty profile.

| Threat | Control | Check |
| --- | --- | --- |
| Spoofing. Another program takes the port after the server ends or moves. | A window loads pages and sends requests only while its own verified server runs at its address. A window that was not ready before a restart on another port closes. | DESK-02, another program on the old port. The late window is untested. |
| Tampering. A page or another account swaps the engine or drives the launcher. | The SDK libraries load from the reader's own installation. Variables that redirect the engine are removed. Host objects and web messages are off, and the launcher has no message handler. | DESK-02, with an engine folder variable set. Turning host objects and messages off is untested, because the launcher offers neither. DESK-02 only shows that no host object is offered. |
| Repudiation. A window fails with no record. | The log keeps a code when a window, page or engine fails, sign-out is held, or a page at the window's own address is blocked. It never holds text or addresses. Blocked websites and frames leave no code. | DESK-02, the log |
| Disclosure. The engine contacts outside services. | Every address except 127.0.0.1 fails to resolve. Five engine features that look up the reader's Microsoft account are off. Crash reports stay on the device. | DESK-01 samples the TCP connections of the launcher, server and engine. Without the switches it caught the account lookup from the engine's main process. DESK-02 checks that the engine started with every switch. UDP and crash reports are untested. |
| Denial of service. The engine fails or is missing. | Fall back to the default browser. Offer a new window after a crash. | DESK-02 |
| Elevation. A link starts a program, or a website runs inside the window. | Only web addresses leave the window, and they go to the default browser. Sign-in addresses never leave. Frames from other addresses, other link kinds, developer tools and permission requests are off. | DESK-02 covers websites, frames, a sign-in address, a program link and location. Developer tools are untested. |

Before quitting or signing out, and again once the server has stopped, the launcher asks each page whether it holds unsaved writing. A restarted server cannot know about windows opened before it. A page that does not answer within three seconds counts as holding writing. DESK-02 signs out with writing unsaved, during the restart question, with an older window and with everything saved. Writing typed while the server stops, and closing one of two windows with a draft, are untested. A close or a second start during a held sign-out may be ignored, or may open Essaynauts again after it later quits. That can be confusing, but keeps writing. A cancelled sign-out is followed by a close from another program in DESK-02, which still asks about unsaved writing. The log codes for a failed window, a failed page and a closed page are untested.

The engine runs as the reader's Windows user, so a program running as that user can still change its settings, replace the SDK libraries or read the library. The last engine profile, which holds cached pages, the page key and any crash dump, stays on disk until the next start. A crash dump can contain open writing. Uninstalling keeps it with the library. [0049](0049-local-session.md#limits) describes that limit.

## Alternatives

| Option | Reason against it now |
| --- | --- |
| Electron | One engine on every system, but a much larger download and engine updates to ship. Reconsider it before packaging for macOS or Linux. |
| Tauri | Needs Rust and a separate Node.js runtime, and uses a different engine on each system. |
| A browser in app mode | Depends on which browser is installed and gives no control over closing. |
| Keep the browser tab | No extra code, but it does not behave like an installed program. |

## Consequences

The test installer grew from 33.6 to 33.8 MB. The build downloads a pinned SDK from NuGet once, then checks its SHA-256 and Microsoft's signatures. Update the pin by hand.

Windows updates the engine, so a change there can affect an installed copy. The account switches are undocumented, and a future engine may need others. Run the installed checks against each engine update. The window does not remember its size, or whether the essay's book list was folded, and text can look soft after moving it between screens with different scaling.

Revisit this choice if the project needs installers for other systems or if an engine update breaks writing.

## Verification

`npm run package:test` drives real windows on the installed files. It covers a second start, website and program links, closing and signing out with unsaved writing, a stopped server, another program on the old port, an engine crash, closing every window and a missing library. It samples the engine's connections throughout. The earlier steps in that run use the default browser path.

A person still needs to check a screen reader, an input method editor, two screens with different scaling and a computer without WebView2.
