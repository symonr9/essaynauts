# 0060. Back up the library to one file and restore it safely

**Status** Proposed, in progress on `feat/phase-2`. The maintainer approved whole-library replacement, optional daily backups that keep the last seven, and unencrypted files on 2026-12-21. The file format is this record's choice and needs approval before readers rely on it.

## Context

Everything a reader writes sits in one folder on one computer. Copies in the recovery folder fail with the same disk. A reader needs a copy they can keep elsewhere, a way to move to another computer, and a restore that cannot leave them with less than they had.

## Decision

1. **One file.** A backup is a SQLite file that ends in `.essaynauts`. It holds a consistent copy of the library, including Trash, with every picture and its checksum in a table beside it. Its own mark in the file header stops it from being opened as a library.
2. **Check it when it is made.** The copy must pass the integrity check and hold every picture that could be read. Missing pictures are counted and reported. No picture is deleted while a backup runs.
3. **Restore replaces the whole library.** Nothing is merged. The reader first sees when the backup was made and what each library holds.
4. **Trust nothing in the file.** Essaynauts creates its own empty tables and copies the rows into them, so the file's triggers, views and extra tables are left behind. A table must be an ordinary one with ordinary columns, and its values must have the kinds Essaynauts writes. A table or index that brings a rule of its own is refused, because checking the file would run it. A picture must be listed, match its checksum, have a name Essaynauts could have made and read as a picture. It is then written again without anything added to it.
5. **Keep the library being replaced.** It is saved as a backup in the recovery folder before anything changes. If another program holds one of its pictures, the restore stops. A damaged picture cannot go in a backup, so its file is kept as it is in `damaged-pictures` in the recovery folder. Settings can bring it back. The newest three are kept.
6. **Commit, then move.** The new library is built beside the old one on the same disk. A small marker commits the restore. If the application stops after that, the next start finishes it. If it stops earlier, nothing changed.
7. **Close other pages' access.** Each restored library gets a new number. A page opened before the restore is refused until it reloads, so old text never lands in the new library. Restore first waits for open essays to save, and stops if some text cannot be saved.
8. **Daily backups are optional.** The reader enters a folder. Essaynauts saves one backup each day it is open and keeps the last seven that this library made there. If pictures go missing, it also keeps the last backup that held them all, however old it is, even after daily backups are turned off and on again in the same folder. The folder is stored outside the database, so a backup never carries it to another computer. Home and Settings show a failure until a backup works, and also when the last one is more than two days old.

## Alternatives

| Option | Why not now |
| --- | --- |
| ZIP with a database and pictures | Readers could open it with other tools, but it needs a careful reader for untrusted archives and a second consistency check. |
| Restore the file as it is | Faster, but the file's own triggers and views would run inside Essaynauts. |
| Merge a backup into the current library | Two edits of the same essay or Quote need a choice each. Consider it with sync. |
| Encrypt backups | A forgotten password loses the backup. Revisit with a recovery plan. |
| Choose the folder with a Windows dialog | Needs a new path between the page and the launcher. A typed path works now. |

## Consequences

Anyone with the file can read it, and the screen says so. A restore needs free space for the uploaded file, the new library and a copy of the old one. Backups are full copies, so seven days take about seven times the library. A backup from a newer version is refused until Essaynauts is updated. An older one is upgraded.

After a restore, the audit history is the one the file held, followed by a record of the restore. Someone who edits a file can edit its history. This is accepted, because the file belongs to the reader.

A library that no longer opens cannot be replaced from Settings. Move its data folder aside, open Essaynauts and restore into the empty library.

## Threat model

New flows: a chosen file into the server, the library out to a file, and scheduled writes to a chosen folder. STRIDE was applied to each. Scores use DREAD out of 50.

| ID | Threat | Score | Control | Check |
| --- | --- | --- | --- | --- |
| BR-T1 | Tampering. Triggers or views in a file run inside the library | 27 | Rows are copied into new tables. Virtual tables and computed columns are refused. Untrusted schema functions are off | BACKUP-02 |
| BR-T2 | Elevation. A picture name writes outside the library | 28 | Strict name pattern and a new file only. IDs that could change an address are refused | BACKUP-02 |
| BR-T3 | Tampering. A program is stored as a picture | 20 | Checksum, picture parsing and rewriting | BACKUP-02 |
| BR-T4 | Tampering. A stop halfway leaves a mixed library | 31 | Marker and repeatable steps | BACKUP-03 |
| BR-T5 | Tampering. An old page saves into the new library | 30 | Library number on every request that can change writing | BACKUP-01 |
| BR-T6 | Denial. A bad restore loses the current library | 32 | The old library is copied and checked before the marker | BACKUP-01, BACKUP-03 |
| BR-T7 | Denial. A large file fills the disk or memory | 20 | Written to disk as it arrives, 8 GiB limit, free space check, and records limited to about twice the file | BACKUP-02 for computed columns. The size limit is not tested |
| BR-T8 | Disclosure. A backup folder on a network address sends the Windows sign-in | 24 | Typed network addresses are refused. Accepted: drives with a letter, and a local link that someone already pointed at a network folder | BACKUP-04 |
| BR-T9 | Tampering. A restored file chooses where backups go | 22 | The folder lives outside the database | BACKUP-04 |
| BR-T10 | Tampering. Clean-up deletes someone else's file | 24 | Only exact names with this library's own prefix | BACKUP-04 |
| BR-T11 | Disclosure. A copied file is read by someone else | 25 | Accepted. The reader is told | None |
| BR-T12 | Spoofing. Another site or program starts a backup or restore | 18 | The same [session checks](0049-local-session.md) as every request | LOCAL-01 |
| BR-T13 | Repudiation. A replacement leaves no trace | 14 | Audit rows for backups, daily changes and restores, including one that finishes at the next start, without paths | BACKUP-01, BACKUP-03 |
| BR-T14 | Elevation. A restored Link address opens another program | 20 | Only web addresses become links, whatever the library holds | BACKUP-02 |
| BR-T15 | Denial. A false picture size stops every later backup | 21 | Sizes are measured again from the picture | BACKUP-02 |
| BR-T16 | Denial. A slow rule in a table or index runs during the check | 18 | Only rules Essaynauts wrote may be in the file | BACKUP-02 |

## Verification

`tests/unit/backup.test.ts` and `tests/browser/backup.spec.ts` cover BACKUP-01 to BACKUP-05. One run on the maintainer's Windows computer on 2026-12-21 used 50,000 Notes in a 77 MB library with 240 MB of synthetic pictures. The backup took 3.6 s and the check before a restore took 2.9 s. The longest time the server could not answer was 0.7 s. With 1 GB of pictures the backup took 25 s and the longest wait was 1.5 s. The restore check then ran out of disk space. It said so and the current library stayed open.

Not checked: a library of several gigabytes, removable drives, synced folders, a scanner that holds files, power loss and the installed package.

## Revisit

Revisit if saves wait too long during a backup, if libraries grow past what a full daily copy can handle, if readers ask for encryption, or when sync needs merging.
