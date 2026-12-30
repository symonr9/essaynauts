"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { Globe, Portrait } from "@/features/worlds/client/art";
import { useArrivingArt } from "@/features/worlds/client/settling";
import { describePlanet, weatherOf } from "@/features/worlds/shared/planet";
import type { World, WorldBook, WorldView } from "@/features/worlds/shared/worlds";
import { Notice } from "@/ui/controls";
import { focusRow } from "@/ui/paged";
import { Stars } from "@/ui/rating";
import { focusBar, PickItem, Selectable, useListSelection } from "@/ui/selection";
import { shownDate } from "../shared/dates";
import { statusLabel } from "../shared/library";
import { shapeOf } from "../shared/cover-crop";
import { kindName, wordsFor } from "../shared/media";
import { BookMenu } from "./book-menu";
import { BookCover } from "./cover";
import { type ReadingChange, ReadingDialog } from "./reading-dialog";
import { TagMany } from "./tag-many";

/** One row of residents fits on a card. The world's own page shows them all. */
const MAX_RESIDENTS = 5;
const count = (total: number, one: string) => `${total} ${one}${total === 1 ? "" : "s"}`;

/** The planet of a book, or an empty orbit until the reader has revealed it. */
function Planet({ world, large }: { world: World | null; large?: boolean }) {
  return (
    <Globe
      recipe={world?.recipe ?? null}
      isForming={world?.isForming}
      stage={world?.stage ?? 0}
      moons={world?.moons}
      influence={world?.influence}
      size={large ? "small" : "tiny"}
    />
  );
}

const systemText = ({ series, seriesPlace, works }: World) =>
  [
    series && `${series}${seriesPlace === null ? "" : `, number ${seriesPlace}`}`,
    works > 0 && count(works, "work"),
  ]
    .filter(Boolean)
    .join(" · ");

interface LibraryListProps {
  books: WorldBook[];
  view: WorldView;
  /** Show when each was finished, for a list that sorts or filters by it. */
  isDated?: boolean;
  reload: () => Promise<void>;
  /** Tags or the years offered as filters may be new. */
  onChanged: () => void;
  empty: string;
}

/** Each book beside its world. The same books in the same order, whichever way they are shown. */
export function LibraryList({ books, view, isDated, reload, onChanged, empty }: LibraryListProps) {
  useArrivingArt(
    books
      .filter(({ world }) => !world)
      .map(({ id }) => id)
      .join(),
    reload,
  );
  const isMap = view === "map";
  const isCard = view === "grid" || view === "cards";
  const whole = useRef<HTMLDivElement>(null);
  const [change, setChange] = useState<ReadingChange | null>(null);
  const [tagging, setTagging] = useState<"add" | "remove" | null>(null);
  const [notice, setNotice] = useState("");
  const selection = useListSelection(
    books.map(({ id }) => id),
    () => setNotice(""),
  );
  const shown = books.length ? (
    <ul className={`library-list ${isMap ? "sky world-map" : `world-${view}`}`} aria-label="Your library">
      {books.map((book) => {
        const { id, medium, form, title, author, status, rating, cover, coverCrop, world, finishedOn } = book;
        const words = wordsFor(medium);
        const system = world && systemText(world);
        const residents = world?.residents ?? 0;
        const art = (
          <span className={isMap ? "book-art" : "sky book-art"}>
            {(!isMap || cover) && (
              <BookCover
                id={id}
                cover={cover}
                crop={coverCrop}
                medium={medium}
                size={isCard ? "small" : "tiny"}
              />
            )}
            {view !== "cards" && (
              <span className={isMap && system ? "orbit" : undefined}>
                <Planet world={world} large={view !== "list"} />
              </span>
            )}
          </span>
        );
        // A wide cover stands across the top of its card, and the words take the full width below.
        const isBanner = isCard && cover !== null && shapeOf(coverCrop, medium) === "wide";
        const state = (
          <div className="work-status small">
            <span className="badge">{statusLabel(status, medium)}</span>
            <Stars rating={rating} />
            {isDated && finishedOn && <span>{`${words.status.finished} ${shownDate(finishedOn)}`}</span>}
          </div>
        );
        if (isMap) {
          return (
            <li key={id}>
              <Link className="world-link" href={`/library/${id}`}>
                {art}
                <h2 className="serif">{title}</h2>
              </Link>
              <Stars rating={rating} />
              {system && <p className="small quiet">{system}</p>}
            </li>
          );
        }
        return (
          <li key={id} className="card work" data-banner={isBanner || undefined}>
            {art}
            <div className="work-words">
              <h2 className="serif">
                <Link className="world-link card-link" href={`/library/${id}`}>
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
            {view === "list" && (
              <p className="small quiet work-residents">
                {residents ? count(residents, "resident") : "No residents yet"}
              </p>
            )}
            {view === "cards" && <Surface world={world} isBook={medium === "book"} />}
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
      {isMap ? (
        shown
      ) : (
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
      )}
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

interface SurfaceProps {
  world: World | null;
  /** Moons count the pages of a book, so nothing else mentions them. */
  isBook: boolean;
}

/** The world along the foot of a card: its planet, the look of it and who lives there. */
function Surface({ world, isBook }: SurfaceProps) {
  const { recipe, isForming, stage = 0, moons = 0, residents = 0, previews = [] } = world ?? {};
  const shown = previews.slice(0, MAX_RESIDENTS);
  return (
    <div className="work-world small">
      <Planet world={world} large />
      <div className="work-surface">
        {isForming && <p className="quiet">Its planet is forming.</p>}
        {recipe && !isForming && (
          <p>
            {weatherOf(recipe)}. {describePlanet(recipe, stage).landscape}
          </p>
        )}
        <p className="quiet resident-row">
          {[
            isBook && moons > 0 && count(moons, "moon"),
            residents ? count(residents, "resident") : "No residents yet",
          ]
            .filter(Boolean)
            .join(" · ")}
          {shown.length > 0 && (
            <span className="resident-pictures">
              {shown.map((specimen) => (
                <Portrait key={specimen.id} specimen={specimen} label={specimen.name} size="tiny" />
              ))}
            </span>
          )}
        </p>
      </div>
    </div>
  );
}
