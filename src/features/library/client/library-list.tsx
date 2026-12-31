"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import type { WorldView } from "@/features/worlds/shared/worlds";
import { Notice } from "@/ui/controls";
import { focusRow } from "@/ui/paged";
import { Stars } from "@/ui/rating";
import { focusBar, PickItem, Selectable, useListSelection } from "@/ui/selection";
import { shownDate } from "../shared/dates";
import { type BookSummary, statusLabel } from "../shared/library";
import { shapeOf } from "../shared/cover-crop";
import { kindName, wordsFor } from "../shared/media";
import { BookMenu } from "./book-menu";
import { BookCover } from "./cover";
import { type ReadingChange, ReadingDialog } from "./reading-dialog";
import { TagMany } from "./tag-many";

const count = (total: number, one: string) => `${total} ${one}${total === 1 ? "" : "s"}`;

interface LibraryListProps {
  books: BookSummary[];
  view: WorldView;
  /** Show when each was finished, for a list that sorts or filters by it. */
  isDated?: boolean;
  reload: () => Promise<void>;
  /** Tags or the years offered as filters may be new. */
  onChanged: () => void;
  empty: string;
}

/** The same books in the same order, whichever way they are shown. */
export function LibraryList({ books, view, isDated, reload, onChanged, empty }: LibraryListProps) {
  const isCard = view !== "list";
  const whole = useRef<HTMLDivElement>(null);
  const [change, setChange] = useState<ReadingChange | null>(null);
  const [tagging, setTagging] = useState<"add" | "remove" | null>(null);
  const [notice, setNotice] = useState("");
  const selection = useListSelection(
    books.map(({ id }) => id),
    () => setNotice(""),
  );
  const shown = books.length ? (
    <ul className={`library-list world-${view}`} aria-label="Your library">
      {books.map((book) => {
        const {
          id,
          medium,
          form,
          title,
          author,
          status,
          rating,
          cover,
          coverCrop,
          finishedOn,
          series,
          seriesPlace,
        } = book;
        const words = wordsFor(medium);
        const system = series && `${series}${seriesPlace === null ? "" : `, number ${seriesPlace}`}`;
        // A wide cover stands across the top of its card, and the words take the full width below.
        const isBanner = isCard && cover !== null && shapeOf(coverCrop, medium) === "wide";
        const state = (
          <div className="work-status small">
            <span className="badge">{statusLabel(status, medium)}</span>
            <Stars rating={rating} />
            {isDated && finishedOn && <span>{`${words.status.finished} ${shownDate(finishedOn)}`}</span>}
          </div>
        );
        return (
          <li key={id} className="card work" data-banner={isBanner || undefined}>
            <span className="book-art">
              <BookCover
                id={id}
                cover={cover}
                crop={coverCrop}
                medium={medium}
                size={isCard ? "small" : "tiny"}
              />
            </span>
            <div className="work-words">
              <h2 className="serif">
                <Link className="card-link" href={`/library/${id}`}>
                  {title}
                </Link>
              </h2>
              <p className="small quiet">
                {[medium !== "book" && kindName(medium, form), author || `${words.creator} not recorded`]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              {view !== "grid" && system && <p className="small quiet">{system}</p>}
              {isBanner && view === "cards" && state}
            </div>
            {!(isBanner && view === "cards") && state}
            {selection.isSelecting ? (
              <PickItem id={id} name={title} selection={selection} />
            ) : (
              <BookMenu
                id={id}
                title={title}
                more={[
                  {
                    label: "Status and rating",
                    icon: "star",
                    divided: true,
                    onSelect: () => {
                      setNotice("");
                      setChange({ id, title });
                    },
                  },
                ]}
              />
            )}
          </li>
        );
      })}
    </ul>
  ) : (
    <p className="empty quiet">{empty}</p>
  );
  return (
    <div ref={whole} tabIndex={-1} className="stack focus-target">
      <Notice>{!selection.isSelecting && notice}</Notice>
      <Selectable
        selection={selection}
        what="works"
        items={[
          { label: "Add a tag", icon: "plus", onSelect: () => setTagging("add") },
          { label: "Remove a tag", icon: "close", onSelect: () => setTagging("remove") },
        ]}
        result={<span role="status">{notice}</span>}
      >
        {shown}
      </Selectable>
      <TagMany
        kind="books"
        ids={selection.chosen}
        count={(total) => count(total, "work")}
        way={tagging}
        onClose={() => setTagging(null)}
        onDone={(text) => {
          setNotice(text);
          onChanged();
          // What left a filtered list is not selected any more, and the button for it goes too.
          void reload().then(() => focusBar(whole.current));
        }}
      />
      <ReadingDialog
        change={change}
        onClose={() => setChange(null)}
        onSaved={(text) => {
          setNotice(text);
          onChanged();
        }}
        onListed={() =>
          focusRow(
            whole.current,
            books.findIndex(({ id }) => id === change?.id),
          )
        }
        reload={reload}
      />
    </div>
  );
}
