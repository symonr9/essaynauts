# 0061. Download an essay for Word or for print

**Status** In progress on `feat/phase-2`. The maintainer approved a Word file and a web page that prints to PDF on 2026-12-21.

## Context

Markdown keeps an essay readable anywhere, but a teacher or an editor usually asks for Word or PDF. A reader should not need another program to turn an essay into one of them.

## Decision

1. **Three downloads.** The essay's options offer Markdown, a Word document and a web page to print. Each holds the text on screen, saved or not. Each is a copy, and Essaynauts cannot read it back in.
2. **PDF through the browser.** The web page has print styles. The reader opens it and saves it as a PDF. Essaynauts ships no PDF engine.
3. **Word's own parts.** Headings, lists, tables, links and footnotes become Word's own, so they can be edited there. Word cannot share one footnote between two references, so a repeated reference gets a copy.
4. **No new dependency.** Both writers read the same document model as the editor. The Word file uses the ZIP writer the Markdown export already had.
5. **Lose nothing silently.** A picture that is missing, remote or in a format Word may not show is named in its place. An unused footnote follows the text. Markup the editor does not support is printed as typed.

## Threats and checks

An essay can hold pasted text from anywhere, and these files open in other programs.

| Threat | Control | Check |
| --- | --- | --- |
| Pasted markup or a script address runs when the web page opens | Everything is escaped, only web and mail addresses become links, and the page's own policy blocks scripts and requests | ED-03 in `export-files.test.ts` |
| The web page runs as a page of Essaynauts | It is always sent as a download | The same test |
| Opening a file tells a website that it was read | Remote pictures are never included or requested | The same test |
| A stray character makes Word refuse the file | Characters XML cannot hold are removed | The same test |
| Large pictures use all memory | The same 200 MB limit as the ZIP | Not tested for these formats |

## Alternatives

A PDF library needs its own fonts and text layout, and every writing system it misses would print as boxes. A Word library would add a dependency for one file format.

## Verification

ED-03 runs in `tests/unit/export-files.test.ts` and `tests/browser/outlines.spec.ts`. On 2026-12-21 desktop Word on Windows opened the test document without a repair message and showed its two footnotes, three numbered or bulleted lists, table and picture. LibreOffice, Google Docs, Word on other systems, a right-to-left essay in Word and printing from the installed application were not checked.

## Revisit

Revisit if readers need page numbers, a citation style or a PDF without the extra step.
