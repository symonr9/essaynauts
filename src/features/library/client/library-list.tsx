"use client";

import Link from "next/link";
import { Globe, Portrait } from "@/features/worlds/client/art";
import { useArrivingArt } from "@/features/worlds/client/settling";
import { climateLabel, describePlanet } from "@/features/worlds/shared/planet";
import type { World, WorldBook, WorldView } from "@/features/worlds/shared/worlds";
import { Stars } from "@/ui/rating";
import { statusLabel } from "../shared/library";
import { kindName, wordsFor } from "../shared/media";
import { BookMenu } from "./book-menu";
import { BookCover } from "./cover";

/** One row of residents fits on a card. The world's own page shows them all. */
const MAX_RESIDENTS = 6;
const count = (total: number, one: string) => `${total} ${one}${total === 1 ? "" : "s"}`;

/** The planet of a book, or an empty orbit until the reader has revealed it. */
function Planet({ world, large }: { world: World | null; large?: boolean }) {
  return (
    <Globe
      recipe={world?.recipe ?? null}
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
  reload: () => Promise<void>;
}

/** Each book beside its world. The same books in the same order, whichever way they are shown. */
export function LibraryList({ books, view, reload }: LibraryListProps) {
  useArrivingArt(
    books
      .filter(({ world }) => !world)
      .map(({ id }) => id)
      .join(),
    reload,
  );
  const isMap = view === "map";
  const isCard = view === "grid" || view === "cards";
  return (
    <ul
      className={`library-list ${isMap ? "sky world-map" : `world-${view}`}`}
      data-theme={isMap ? "night" : undefined}
      aria-label="Your library"
    >
      {books.map((book) => {
        const { id, medium, form, title, author, status, rating, cover, world } = book;
        const words = wordsFor(medium);
        const system = world && systemText(world);
        const residents = world?.residents ?? 0;
        return (
          <li key={id} className={isCard ? "card" : undefined}>
            <Link className="world-link" href={`/library/${id}`}>
              <span className={isMap ? "book-art" : "sky book-art"}>
                {(!isMap || cover) && (
                  <BookCover
                    id={id}
                    cover={cover}
                    medium={medium}
                    size={view === "cards" ? "result" : isCard ? "small" : "tiny"}
                  />
                )}
                <span className={isMap && system ? "orbit" : undefined}>
                  <Planet world={world} large={view !== "list"} />
                </span>
              </span>
              <h2 className="serif">{title}</h2>
            </Link>
            {!isMap && <BookMenu id={id} title={title} />}
            {!isMap && (
              <p className="small quiet">
                {[medium !== "book" && kindName(medium, form), author || `${words.creator} not recorded`]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            )}
            {isMap ? (
              <Stars rating={rating} />
            ) : (
              <p className="row small">
                <span className="badge">{statusLabel(status, medium)}</span>
                <Stars rating={rating} />
              </p>
            )}
            {view !== "grid" && system && <p className="small quiet">{system}</p>}
            {view === "list" && (
              <p className="small">{residents ? count(residents, "resident") : "No residents yet"}</p>
            )}
            {view === "cards" && world && <Details world={world} isBook={medium === "book"} />}
          </li>
        );
      })}
    </ul>
  );
}

interface DetailsProps {
  world: World;
  /** Moons count the pages of a book, so nothing else mentions them. */
  isBook: boolean;
}

function Details({ world: { recipe, stage, moons, residents, previews }, isBook }: DetailsProps) {
  return (
    <>
      {recipe && (
        <p className="small">
          {climateLabel(recipe.climate)}. {describePlanet(recipe, stage).landscape}
        </p>
      )}
      <p className="small quiet">
        {[
          isBook && (moons ? count(moons, "moon") : "No moons"),
          residents ? count(residents, "resident") : "No residents yet",
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      {previews.length > 0 && (
        <p className="sky resident-row">
          {previews.slice(0, MAX_RESIDENTS).map((specimen) => (
            <Portrait key={specimen.id} specimen={specimen} label={specimen.name} size="tiny" />
          ))}
          {residents > Math.min(previews.length, MAX_RESIDENTS) && (
            <span className="small">+{residents - Math.min(previews.length, MAX_RESIDENTS)} more</span>
          )}
        </p>
      )}
    </>
  );
}
