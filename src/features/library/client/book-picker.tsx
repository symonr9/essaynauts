"use client";

import { useState } from "react";
import { Button, Dialog, Field } from "@/ui/controls";
import { Paged } from "@/ui/paged";
import type { BookPage } from "../shared/library";
import { BookCover } from "./cover";

export interface PickedBook {
  id: string;
  title: string;
  author: string;
}

export const bookLabel = ({ title, author }: { title: string; author: string }) =>
  author ? `${title}, ${author}` : title;

interface BookPickerProps {
  title: string;
  open: boolean;
  picked: PickedBook[];
  /** Pick one book and close, for example a Quote's source. */
  single?: boolean;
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

function Picker(props: Omit<BookPickerProps, "title" | "open">) {
  const { single, onClose, onPick } = props;
  const [picked, setPicked] = useState(props.picked);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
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
        <Field label="Find a book">
          {(control) => (
            <input
              {...control}
              type="search"
              autoComplete="off"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          )}
        </Field>
        <Button type="submit" icon="search">
          Search
        </Button>
      </form>
      <Paged<BookPage> path={`/books?sort=title&q=${encodeURIComponent(query)}`} what="books">
        {({ books }) =>
          books.length ? (
            <ul className="stack-tight">
              {books.map(({ id, title: name, author, cover }) => {
                const book = { id, title: name, author };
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
                        <BookCover id={id} cover={cover} size="tiny" />
                        {bookLabel(book)}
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
                        <BookCover id={id} cover={cover} size="tiny" />
                        {bookLabel(book)}
                      </label>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="quiet">{query ? "No book matches that." : "Add a book to your library first."}</p>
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
