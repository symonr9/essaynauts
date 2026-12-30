# 0082. Leave out subjects

**Status** Accepted. On 2026-12-29 the maintainer asked to remove subjects, because they felt redundant and no library in use had one. Revises [0032](0032-notes-and-essays.md), [0053](0053-linked-writing.md), [0054](0054-writing-sidebar.md), [0063](0063-fewer-pages.md) and [0076](0076-item-windows.md).

## Context

A reader who cared about trust could tag a Quote `trust` and also link it to a subject called Trust. The two knew nothing about each other. Help described a subject as a way to group writing by topic, which is what a tag does.

Subjects were what remained of the [personal wiki](0028-personal-wiki.md) after its editable pages were dropped. Links, reflections and challenges already worked from a Note or an essay. Only the main essay and the page that gathered the links were unique to a subject.

## Decision

1. **Tags group and links connect.** A tag gathers works, Notes and essays on one topic. A link joins two Notes, two essays, or one of each.
2. **Subjects are gone everywhere.** This covers the tab, the page, the API, the sidebar scope, the export and the tables.
3. **The upgrade keeps all writing.** Subjects, their names, their choice of main essay and their links are removed. Every other link stays. A reflection that started from a subject stays with its words and evidence, and no longer names where it started.
4. **The export format is version 2.** `relationships.json` has no `subjects`, and a link joins only Notes and essays.

## Alternatives

| Option | Why not |
| --- | --- |
| Give each tag a page with a main essay and reflections | One system instead of two, but a new feature that nobody has asked for yet. |
| Keep subjects for open questions, and start one from a tag | Readers would still have to learn two ways to group writing. |

## Trade-offs

No page shows everything on one topic across Notes, essays and works. Each list filters by tag, and Search looks at tags too. An essay can stand in for a subject by linking to the Notes it draws on.

The upgrade cannot be undone inside the app. It first keeps [a checked copy](0048-sqlite-driver.md) of the library, and a backup with subjects can still be restored without them.

Two proposed discoveries in [0062](0062-more-discoveries.md) were earned through subjects. They need another action or should be dropped.

## Verification

- `library-storage.test.ts` upgrades a library that has subjects and checks every record that must stay.
- `backup.test.ts` restores backups made before the change.
- WIKI-02 to WIKI-04 in `connections.test.ts` and `connections.spec.ts` cover links, reflections and the export.

Revisit if readers want one page for a topic. Start from tags.
