"use client";

import { useState } from "react";
import { api, ApiError, messageOf } from "@/ui/api";
import { Button, Dialog, Message } from "@/ui/controls";
import { useEntered } from "@/ui/entered";
import { Loaded } from "@/ui/loaded";
import { draftsUnder } from "@/ui/use-draft";
import { useResource } from "@/ui/use-resource";
import type { Book } from "../shared/library";
import { shownDate } from "../shared/dates";
import { wordsFor } from "../shared/media";
import type { MergePreview } from "../shared/merge";
import { bookLabel, BookPicker, type PickedBook } from "./book-picker";

interface MergeEntryProps {
  book: Book;
  open: boolean;
  onClose: () => void;
  onMerged: (book: Book, text: string) => void;
  /** Reads this entry again after it changed elsewhere. */
  onReload: () => Promise<void>;
}

/** The start of a title, which two copies most often share. */
const mainTitle = (title: string) => title.split(/[:(]/)[0]!.trim() || title;

/** Choose the other copy of this work, see what moves, and make them one. */
export function MergeEntry({ book, open, onClose, onMerged, onReload }: MergeEntryProps) {
  const [from, setFrom] = useState<PickedBook | null>(null);
  return (
    <>
      <BookPicker
        title={`Which other ${wordsFor(book.medium).noun} is the same?`}
        open={open}
        single
        picked={[]}
        among={{ medium: book.medium, except: book.id, first: mainTitle(book.title) }}
        onClose={onClose}
        onPick={([picked]) => setFrom(picked!)}
      />
      <Dialog title="Merge these two?" open={from !== null} onClose={() => setFrom(null)}>
        {from && (
          <Question
            book={book}
            from={from}
            onClose={() => setFrom(null)}
            onReload={onReload}
            onMerged={(next) => onMerged(next, `Merged. Everything from ${bookLabel(from)} is here now.`)}
          />
        )}
      </Dialog>
    </>
  );
}

const counted = (total: number, one: string, many = `${one}s`) =>
  total > 0 ? `${total} ${total === 1 ? one : many}` : null;
const and = (parts: (string | null)[]) => {
  const said = parts.filter((part) => part !== null);
  return said.length < 2 ? (said[0] ?? "") : `${said.slice(0, -1).join(", ")} and ${said.at(-1)}`;
};

interface QuestionProps {
  book: Book;
  from: PickedBook;
  onClose: () => void;
  onMerged: (book: Book) => void;
  onReload: () => Promise<void>;
}

/** The question arrives after the dialog opened. It starts at the choice that changes nothing. */
const startHere = (button: HTMLDivElement | null) => button?.querySelector("button")?.focus();

function Question({ book, from, onClose, onMerged, onReload }: QuestionProps) {
  const preview = useResource<MergePreview>(`/books/${book.id}/merge/${from.id}`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; isStale: boolean } | null>(null);
  useEntered({ dirty: false, busy });
  const merge = async ({ from: { revision: fromRevision }, editionIds }: MergePreview) => {
    const known = [from.id, ...editionIds];
    if (draftsUnder("").some((key) => known.some((id) => key.includes(id)))) {
      const text = `You typed something about ${from.title} that isn’t saved. Save or clear it first.`;
      return setError({ text, isStale: false });
    }
    setBusy(true);
    setError(null);
    try {
      const merged = await api<Book>("POST", `/books/${book.id}/merge`, {
        from: from.id,
        baseRevision: book.revision,
        fromRevision,
      });
      onClose();
      onMerged(merged);
    } catch (reason) {
      const isStale = reason instanceof ApiError && reason.code === "stale_revision";
      setError({ text: messageOf(reason), isStale });
      setBusy(false);
    }
  };
  return (
    <Loaded resource={preview} what="what would move">
      {(found) => {
        const moves = and([
          counted(found.notes, "note"),
          counted(found.essays, "essay"),
          counted(found.tags, "tag"),
          counted(found.editions, book.medium === "book" ? "edition" : "version"),
        ]);
        const lost = and([
          counted(found.artifacts, "artifact"),
          counted(found.events, "celestial event"),
          counted(found.flora, "Flora you haven’t seen yet", "Flora you haven’t seen yet"),
        ]);
        const unused = and([
          found.startedOn && `its start date (${shownDate(found.startedOn)})`,
          found.finishedOn && `its finish date (${shownDate(found.finishedOn)})`,
          found.description ? "its description" : null,
        ]);
        return (
          <>
            <p>
              Keep <strong>{bookLabel(book)}</strong> and bring <strong>{bookLabel(found.from)}</strong> into
              it. {moves ? `That moves ${moves}.` : "There are no notes, essays or tags to move."}
            </p>
            <p>
              We’ll keep this entry’s details and fill any gaps from the other one. Both of your reflections
              are kept.
            </p>
            {found.world && (
              <p>
                This entry keeps its own world.{" "}
                {found.residents > 0
                  ? `The other world will be removed, and its ${found.residents === 1 ? "resident will move" : `${found.residents} residents will move`} here.`
                  : "The other world will be removed."}
              </p>
            )}
            {lost && <p>These will be removed, because this entry already has them: {lost}.</p>}
            {found.parts > 0 && (
              <p>
                {found.parts === 1 ? "One note names" : `${found.parts} notes name`} a different episode for
                each entry. Only one episode stays on {found.parts === 1 ? "it" : "each"}.
              </p>
            )}
            {found.between && <p>The celestial event between these two worlds will be removed.</p>}
            {unused && <p>These will be removed, because they may not match this entry: {unused}.</p>}
            {book.hidden && <p>This entry is hidden, so everything you merge into it will be hidden too.</p>}
            <p>You can’t undo this.</p>
            {error && (
              <Message tone="bad">
                <p>{error.text}</p>
                {error.isStale && (
                  <div>
                    <Button
                      onClick={() => {
                        setError(null);
                        void onReload();
                        void preview.reload();
                      }}
                    >
                      Check again
                    </Button>
                  </div>
                )}
              </Message>
            )}
            <div className="row" ref={startHere}>
              <Button busy={busy} onClick={onClose}>
                Cancel
              </Button>
              <Button kind="danger" busy={busy} onClick={() => void merge(found)}>
                Merge
              </Button>
            </div>
          </>
        );
      }}
    </Loaded>
  );
}
