# Accessibility

Essaynauts targets [WCAG 2.2 Level AA](https://www.w3.org/TR/WCAG22/). This is a design and testing target. A conformance assessment requires a working application.

## Review a workflow

Start with the [private writing cases](test-suites/01-private-writing.md). Open a draft, format a paragraph, cite a source, check save status, and export. Repeat with a failed save.

- **Keyboard.** Reach each control in a predictable order. Keep focus visible and unobscured. Close the citation picker with Escape and return focus to the editor without losing the selection.
- **Screen readers.** Verify control names, heading structure, and the reading order. Announce a save failure without moving focus. Avoid announcing every keystroke or autosave.
- **Contrast.** Check both themes. Aim for at least 4.5:1 for normal text and 3:1 for large text and essential control boundaries. Pair color with text or another visible cue.
- **Zoom and reflow.** Check text at 200% and layout at 320 CSS pixels wide. Keep writing and export controls usable when the sidebar collapses. Put a table meant only for screen readers inside a `visually-hidden` box. A table ignores the size that hides it and can widen the page.
- **Motion and navigation.** Respect reduced motion preferences. Offer the same books and actions through a keyboard-accessible grid or cards when the [Book Worlds map](test-suites/05-book-worlds.md) is available. Keep titles readable when art is missing.

## Record results

Record the build, test case, browser, operating system, assistive technology, theme, steps, and observed result. Document failures and untested combinations. Combine automated checks with keyboard and screen reader testing in a browser.
