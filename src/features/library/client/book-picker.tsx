"use client";

import { useState } from "react";
import { Button, Dialog } from "@/ui/controls";
import { useEntered } from "@/ui/entered";
import { Paged } from "@/ui/paged";
import { SearchBox } from "@/ui/search-box";
import type { BookPage } from "../shared/library";
import { type Medium, wordsFor } from "../shared/media";
import { BookCover } from "./cover";

export interface PickedBook {
  id: string;
  title: string;
  author: string;
  medium: Medium;
}

export const bookLabel = ({ title, author }: { title: string; author: string }) =>
  author ? `${title}, ${author}` : title;

interface BookPickerProps {
  title: string;
  open: boolean;
  picked: PickedBook[];
  /** Pick one book and close, for example a Quote's source. */
  single?: boolean;
  /** Offer only other works of one kind, starting from a search. */
  among?: { medium: Medium; except: string; first: string };
  onClose: () => void;
  onPick: (books: PickedBook[]) => void;
}

/** Find books in the library and choose some of them. Several choices apply together with Done. */
export function BookPicker({ title, open, onClose, ...props }: BookPickerProps) {
  return (
    <Dialog title={title} open={open} onClose={onClose}>
      <Picker {...props} onClose={onClose} />
    </Dialog>
  );
}

/** Names anything but a book, because a novel and its movie often share a title. */
function PickLabel(book: PickedBook) {
  return (
    <span>
      {bookLabel(book)}
      {book.medium !== "book" && <span className="small quiet"> · {wordsFor(book.medium).label}</span>}
    </span>
  );
}

function Picker(props: Omit<BookPickerProps, "title" | "open">) {
  const { single, among, onClose, onPick } = props;
  const [picked, setPicked] = useState(props.picked);
  const [search, setSearch] = useState(among?.first ?? "");
  const [query, setQuery] = useState(search);
  const ids = (books: PickedBook[]) => books.map(({ id }) => id).join();
  useEntered({ dirty: ids(picked) !== ids(props.picked) });
  const isPicked = (id: string) => picked.some((book) => book.id === id);
  return (
    <>
      <form
        className="row row-end"
        onSubmit={(event) => {
          event.preventDefault();
          setQuery(search);
        }}
      >
        <SearchBox label="Search your library" value={search} onChange={setSearch} first wide />
      </form>
      <Paged<BookPage>
        path={`/books?${new URLSearchParams({ sort: "title", q: query, medium: among?.medium ?? "", except: among?.except ?? "" })}`}
        what="works"
      >
        {({ books }) =>
          books.length ? (
            <ul className="stack-tight pick-list">
              {books.map(({ id, title: name, author, cover, coverCrop, medium }) => {
                const book = { id, title: name, author, medium };
                const label = <PickLabel {...book} />;
                return (
                  <li key={id}>
                    {single ? (
                      <Button
                        className="button-wide"
                        aria-pressed={isPicked(id)}
                        onClick={() => {
                          onPick([book]);
                          onClose();
                        }}
                      >
                        <BookCover id={id} cover={cover} crop={coverCrop} size="tiny" medium={medium} />
                        {label}
                      </Button>
                    ) : (
                      <label className="choice">
                        <input
                          type="checkbox"
                          checked={isPicked(id)}
                          onChange={(event) =>
                            setPicked(
                              event.target.checked
                                ? [...picked, book]
                                : picked.filter((other) => other.id !== id),
                            )
                          }
                        />
                        <BookCover id={id} cover={cover} crop={coverCrop} size="tiny" medium={medium} />
                        {label}
                      </label>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="quiet">
              {query
                ? among
                  ? "Nothing else in your library matches that. Try fewer words."
                  : "Nothing in your library matches that."
                : "Add something to your library first."}
            </p>
          )
        }
      </Paged>
      {!single && (
        <div>
          <Button
            kind="primary"
            onClick={() => {
              onPick(picked);
              onClose();
            }}
          >
            Done
          </Button>
        </div>
      )}
    </>
  );
}
