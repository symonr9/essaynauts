/** Whether words the reader types now would go into a field or an essay. */
export const isTyping = (): boolean =>
  document.activeElement?.matches(
    "textarea, [contenteditable='true'], input:not([type='radio'], [type='checkbox'], [type='button'], [type='range'])",
  ) ?? false;
