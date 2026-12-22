# 0045. Edit the same essay in Tiptap and Markdown

**Status** Accepted for Phase 1. The conversion design and durable schema need fixture review before adoption.

## Decision

Give writers a visual Tiptap editor and an editable Markdown source view. Both edit one offline draft. Keep a minimal persistent toolbar, formatting near a selection and Markdown shortcuts. The toolbar works the same in both views, and its last buttons switch between **Visual**, **Markdown** and an in-place **Preview**. Focus mode hides navigation and decorative surfaces and gives the essay the full window. The sidebar starts hidden there and can be opened. Restore the previous layout and selection on exit. Keep save failures and a keyboard exit available in focus mode.

Support headings, emphasis, links, nested lists, block quotations, code, tables, images and footnotes. Use portable Markdown syntax where available. Proposed baseline is [CommonMark](https://spec.commonmark.org/) with [GFM](https://github.github.com/gfm/) tables, tasks and strikethrough, plus [footnotes](https://docs.github.com/en/get-started/writing-on-github/getting-started-with-writing-and-formatting-on-github/basic-writing-and-formatting-syntax#footnotes). Footnotes are an explicit extension. Publish a tested feature matrix before promising compatibility. Keep raw HTML inert.

Select all or part of a saved Quote. Provide Insert, keyboard and drag-and-drop paths to the same operation. Clicking a linked quotation opens the original passage. Preserve exact wording, edition, source revision and selected range separately from commentary. A writer can highlight a new selection and link it after verification. If the text changes, keep the writer's edit and flag the broken match. Never silently attribute revised prose to the source.

Accept formatted paste from Word and websites. Preserve supported structure, strip executable and tracking content and provide plain-text paste and undo. External text confers no verified attribution. Avoid keystroke surveillance or inferring authorship from paste alone. Count supported pasted text like typed text. Do not penalize paste, set a separate quota or require a ratio of typed to pasted words. Use [local images and relative export paths](../test-suites/07-files-and-privacy.md). A remote image stays a placeholder until explicitly attached.

## Conversion experiment

A working version runs on synthetic essays. See the [stored format and counting rules](../phase-1/stage-1b.md#stored-format). It awaits maintainer review.

Try a versioned document envelope with a single active representation per revision. In source mode autosave the exact text, including unfinished syntax. Keep the last good parse available for recovery. On switching, verify the latest revision, document structure, references and selection. A delayed parse must never replace later edits. Do not maintain two independently editable copies.

**Revised on 2026-12-21.** The first version asked before a switch that would change some syntax. The maintainer wants to switch at any time without a question. The switch now happens at once, and nothing is lost by it:

- Syntax without a visual form stays in the essay as visible raw text wherever it can.
- Going back without a change to the text returns the exact Markdown the writer typed. This lasts while the essay stays open on the page. A new title does not end it.
- When a switch leaves something out, a notice says what, after the switch. It stays quiet when Markdown is only written in an equivalent form, such as another bullet sign. Choosing **Markdown** before typing brings the exact text back.

Two things still hold a switch. Text that has not saved yet waits for its save, and an essay nested too deeply for the visual editor stays in Markdown. Both say why.

Try this portable reference in a synthetic essay.

```markdown
> I left the gate open.[^gate]

[^gate]: A. Vale, *The Orchard Gate*, p. 17.
```

Keep private reference identities in local metadata. Match them explicitly after a source edit. A copied footnote label alone cannot claim a verified link. Never export private IDs or local machine paths. Test deleted, duplicated and renamed footnotes. Keep [autosave](0015-revision-storage.md) independent of art, indexing and full Markdown export on each keystroke.

## Alternatives and review

Tiptap fits a custom toolbar, citation nodes and selection actions. Lexical would require more custom Markdown conversion. Milkdown is a fallback if Markdown fidelity dominates. The [Tiptap Markdown extension](https://tiptap.dev/docs/editor/markdown) documents limits on table cell content. Evaluate a separate conversion layer before dropping any required construct. Keep paid services and network calls out of the core workflow.

Run [ED-03, ED-06 and ED-08](../test-suites/01-private-writing.md), [SIDE-01](../test-suites/03-writing-sidebar.md) and [FILE-01 through FILE-03](../test-suites/07-files-and-privacy.md) offline with a long essay. Revisit the adapter if a supported round trip loses text, attribution or attachments. A framework choice alone proves none of these behaviors.
