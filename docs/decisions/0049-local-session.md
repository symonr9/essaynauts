# 0049. Give each local tab a session from the launcher

**Status** Proposed. In use since stage 1A, awaiting maintainer review. Implements the request boundary in [0037](0037-local-nextjs-sqlite.md) and [0039](0039-development-profiles.md).

## Context

Any web page or program on the computer can reach a loopback port. Cookies ignore ports, so two local servers can also receive each other's cookies. The reader should never type a password to open a private notebook.

## Decision

The launcher creates a random key at each start and gives it only to the server it starts. The key never reaches the browser.

1. The launcher signs a ticket that works once within a minute and opens it in the default browser.
2. The server trades the ticket for two random values. One is an HttpOnly, SameSite=Strict cookie whose name carries the profile's identity. The other is a key kept in the page's local storage. Data requests need both. The ticket leaves the address at once.
3. Every data route passes through one table that checks the exact host, the origin, the session and the input before its handler runs. The server supplies the owner. A request cannot name an owner or a file path.
4. Launcher commands are signed, expire and cannot be replayed. The server signs its reply, so the launcher never trusts another program on the same port. Commands that carry browser headers are refused.

Sessions live in memory. Restarting Essaynauts signs out every open tab. The page then asks the reader to open it from the tray and keeps unsaved text available.

## Why a cookie is not enough

Browsers send a cookie to every port on the same address. A program run by another account could serve a page on its own port, receive the cookie and replay it. Local storage is separate for each port, so that program never sees the key. The cookie alone can load a page frame with the theme. It cannot load writing.

## Limits

This protects the library from web pages, other users' processes and mistakes between profiles. It cannot protect against a program already running as the same Windows user, which can read the files directly. Use Windows sign-in and disk encryption for that.

## Threats and checks

| Threat | Control | Check |
| --- | --- | --- |
| Spoofing. A page or port pretends to be the reader or the server. | Single-use tickets, a cookie and a separate key, signed replies, exact host and origin | LOCAL-01, DESK-02 |
| Tampering. A request changes another record or profile. | Server-chosen owner, strict input, expected revisions | LOCAL-02, LOCAL-03 |
| Repudiation. A destructive action leaves no trace. | Trash, restore, removal, unlock and completion write an audit row with the action and result. Profile reset and cloning do not yet. | TRASH-02 |
| Disclosure. Logs or errors repeat writing or keys. | One log function with no field for text. Errors name the field and omit its value. | LOCAL-01 |
| Denial of service. A large body or a second server blocks saving. | Body limits, one lock per profile, a bounded wait on quit | LOCAL-01, DESK-02 |
| Elevation. A test control or planted module runs in the installed copy. | Fault controls work only in the test profile. The released launcher has no test settings. The server loads modules only from its own folder. | LOCAL-03, DESK-01 |

## Alternatives

A fixed port with no session would expose the library to other pages. A long-lived token in the address would stay in browser history. Operating system pipes are unavailable to a normal browser tab.

Revisit if the interface moves to a dedicated window or a hosted edition adds accounts.
