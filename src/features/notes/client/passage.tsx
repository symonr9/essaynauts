"use client";

import { type RefObject, useEffect } from "react";

const refuse = (event: Event) => event.preventDefault();

interface PassageProps {
  id: string;
  text: string;
  boxRef: RefObject<HTMLTextAreaElement | null>;
  onSelect?: () => void;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
}

/** The exact words of a Quote in a box where any part can be selected by mouse, touch or keyboard. */
export function Passage({ text, boxRef, onSelect, ...control }: PassageProps) {
  useEffect(() => {
    const box = boxRef.current;
    box?.addEventListener("beforeinput", refuse);
    return () => box?.removeEventListener("beforeinput", refuse);
  }, [boxRef]);
  return (
    <textarea
      {...control}
      ref={boxRef}
      className="serif note-text"
      dir="auto"
      // Safari cannot select with the keyboard in a box marked read-only, so edits are refused instead.
      aria-readonly
      inputMode="none"
      value={text}
      onChange={() => {}}
      // A key released here can report an empty selection, which is not a choice.
      onSelect={({ currentTarget: box }) => box.selectionStart !== box.selectionEnd && onSelect?.()}
    />
  );
}
