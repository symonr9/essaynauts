# 0040. Recover removed writing from Trash

**Status** Accepted for Phase 1 Trash, restoration and confirmed permanent deletion. Rules for dependent records below are proposed where existing decisions leave them open.

## Context

A mistaken removal should be reversible offline. A Note may support several essays. An essay may have earned a creature and a cited passage may still be needed to verify a claim. Immediate cascading deletion risks losing unrelated writing.

## Decision

Offer Archive alongside Delete. Archive hides an essay from the active list. Opening the archive and unarchiving must preserve status, links and discoveries. Delete moves it to Trash. Neither action destroys writing.

Move deleted Essays and Notes to a private Trash. Explain affected links before an essay goes. Exclude trashed items from ordinary lists, search, suggestions and new exports. Recheck visibility when following links or completing delayed work. Keep independent writing intact. Restore the original identity and eligible relationships. Restoring an essay cannot earn another Fauna. Trash is separate from [revision history](0015-revision-storage.md).

A Note goes to Trash at once, and **Undo** takes its place in the list. The maintainer chose this over a question first, because the move destroys nothing and the question came up every time. The Note's own page says what stays with it and offers **Restore**. Moving an essay still asks first, since its question also explains what happens to its Fauna. UI-08 and LIB-31 cover this.

Require an explicit irreversible confirmation for permanent deletion or emptying Trash. Show what will be removed and what will remain. At permanent deletion require a separate choice to keep or remove each [earned Fauna](0033-flora-and-fauna.md), including during bulk removal. A kept creature remains in the Field Journal without an essay. A removed creature must also leave interactions and derived views. Propose keeping only discovery date and a generic origin description, with no title, excerpts or recoverable essay identifiers. Remove the deleted essay reference from a retained specimen. A move to Trash must not irreversibly sever that relationship. Honor [reflection removal](0032-notes-and-essays.md) including retained versions and derived data. Never claim to erase exported copies.

Keep Trash until explicitly emptied or an individual item is permanently deleted.

## Proposed relationship rules
Mark missing references as unavailable without exposing trashed text. Before extending removal to books, subjects and cited Quotes, decide whether to unlink or trash each kind, how to resolve a missing parent on restore and how Goodreads refresh treats removed books. Do not silently cascade, restore by reimport or substitute another source. Confirm scope before implementing each unresolved case.

## Consequences and verification

Trash consumes space. Revisit retention when measured growth warrants it. Bound listing and cleanup work. A failed operation must be retryable without losing independent records. Emptying removes 100 records a request and leaves alone what reached Trash after the question. Check [TRASH-01, TRASH-02 and TRASH-04](../test-suites/07-files-and-privacy.md), [BW-08](../test-suites/05-book-worlds.md) and [WIKI-04](../test-suites/04-reading-prompts.md).
