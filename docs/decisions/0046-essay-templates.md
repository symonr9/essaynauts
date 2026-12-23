# 0046. Start essays from reusable outlines

**Status** In progress on `feat/phase-2`. The maintainer approved the three starter outlines, saving headings only and the counting rule on 2026-12-21. The stored records are this record's choice and need approval before readers rely on them.

## Decision

Let writers preview a structure and create a new independent essay. Keep blank drafts and prompts available. An outline supplies a starting structure. A prompt supplies a question or exercise. The Phase 1 tutorial remains a disposable example. The interface says "outline" because that is what the reader gets.

1. **Three starters.** Close reading, Comparison and Personal reflection each give five headings with a hint for each. **Type or outline** on the Essays page shows them before the essay is made.
2. **An independent copy.** The new Draft has its own timestamps, sidebar state and discovery identity. It works in [both editing modes](0045-tiptap.md). Nothing links it to the outline.
3. **Hints stay beside the text.** They are kept with the essay like the prompt it began from. They never enter its text, word count or files.
4. **Headings count as words.** A prefilled heading is part of the essay as soon as the essay exists, and the reader can change it. The largest starter adds 22 words, so nobody reaches the 100-word lowest minimum without writing.
5. **Save your own.** **Save as outline** lists the essay's headings and the reader chooses which to keep. Only the words and level of each heading are saved. A heading inside a quotation or list is not offered, because it may hold someone else's words. Quotes, citations, images, links, books, discoveries and history are never copied.
6. **Deleting an outline leaves essays alone.** A reader can keep 100 outlines of up to 40 headings. Outlines are deleted and saved again. They are not edited in place.

## Trade-offs

Copying an existing essay is simpler but risks carrying private evidence and old progress into unrelated writing. Live links to an outline could rewrite finished work. Leaving headings out of the count would need the app to remember which words the reader did not type, and that breaks as soon as one is edited.

A heading is the reader's own text and can still name something private, so the list is shown before anything is saved.

## Verification

OUTL-01 and OUTL-02 run in `tests/unit/outlines.test.ts` and `tests/browser/outlines.spec.ts`. They begin two essays from one outline, edit one, delete the outline and reopen the other. They also check that hints stay out of Markdown and that quotations, citations and images are left behind.

## Revisit

Revisit if writers want hints of their own, shared updates or a way to reorder a saved outline.
