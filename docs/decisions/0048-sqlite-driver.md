# 0048. Use better-sqlite3 for the local library

**Status** Proposed. In use since stage 1A, awaiting maintainer review. Settles the driver left open by [0037](0037-local-nextjs-sqlite.md).

## Context

The server needs one SQLite driver that works with Drizzle, the pinned Node.js release, private snapshots and the packaged Windows build. A reader installs it offline, so nothing may compile or download at install time.

## Decision

Use `better-sqlite3`. Open every library in write-ahead mode with `synchronous = FULL` so a confirmed save has reached the disk. Run one server process per library and hold an exclusive lock on the profile. The operating system releases that lock when the process ends, so a crash leaves nothing to clean up.

Before a schema change, copy the library into its `recovery` folder, check the copy and then apply every pending migration in one transaction. Keep the latest copy for each version. Refuse a library written by a newer version.

Never treat an emptied or missing file as a new library. SQLite would create a fresh one and discard its log. Each library also carries a profile number in its header, so a damaged `profile.json` can be rebuilt without opening the wrong profile.

## Alternatives

| Option | Result |
| --- | --- |
| `better-sqlite3` | Ships a prebuilt binary for each platform. Drizzle supports it directly. |
| `node:sqlite` | No extra binary. The pinned Drizzle release has no adapter for it, so we would maintain one. |

Both drivers committed 300 separate rows at about 2 ms each on the development computer, rolled back a failed write, reported a full disk and produced a readable copy. Speed did not decide this.

## Consequences

The package carries a native binary for one platform. Each new platform needs its own build and check. Queries are synchronous, so keep each transaction small and split long work into batches. Revisit when Drizzle ships a stable `node:sqlite` adapter.

## Verification

[LOCAL-02](../test-suites/01-private-writing.md) runs in `tests/unit/library-storage.test.ts`, including an ended process, a failed migration and a full disk. The [installed check](../development.md#build-the-windows-installer) reads a saved row from the packaged build.
