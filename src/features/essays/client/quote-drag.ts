import type { DragEvent } from "react";
import type { QuoteItem } from "@/features/notes/shared/notes";

/** The Quote being dragged from the sidebar. It stays in this page, so nothing else can offer one. */
let carried: QuoteItem | null = null;

/** Carry the selected words when the reader drags a selection, and the whole Quote otherwise. */
export function startQuoteDrag(event: DragEvent<HTMLElement>, quote: QuoteItem, words: Text | null): void {
  const selection = getSelection();
  const range = selection?.rangeCount && !selection.isCollapsed ? selection.getRangeAt(0) : null;
  const isHandle = event.target instanceof Element && event.target.closest(".drag-handle") !== null;
  const isPart = words && range && !isHandle && range.intersectsNode(words);
  const start = isPart && range.startContainer === words ? range.startOffset : 0;
  const end = isPart && range.endContainer === words ? range.endOffset : quote.text.length;
  carried = partOf(quote, start, end);
  event.dataTransfer.effectAllowed = "copy";
  event.dataTransfer.setData("text/plain", carried.text);
}

export const endQuoteDrag = () => {
  carried = null;
};

const lines = (text: string) => text.replace(/\r\n?/g, "\n");
export const isQuoteDrag = (data: DataTransfer | null) => carried !== null && !data?.types.includes("Files");

/**
 * The Quote this drop carries. An earlier drag may have ended without saying so, for example when its card left the
 * page, so the dropped words must be the Quote's own.
 */
export function droppedQuote(data: DataTransfer | null): QuoteItem | null {
  const quote = carried;
  carried = null;
  return quote && data && lines(data.getData("text/plain")) === lines(quote.text) ? quote : null;
}

/** The same Quote narrowed to some of its words. */
export const partOf = (quote: QuoteItem, start: number, end: number): QuoteItem => ({
  ...quote,
  start: quote.start + start,
  end: quote.start + end,
  text: quote.text.slice(start, end),
});
