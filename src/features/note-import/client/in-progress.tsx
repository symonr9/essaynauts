import Link from "next/link";
import { useEffect, useState } from "react";
import { IconLink } from "@/ui/icon-link";
import { useResource } from "@/ui/use-resource";
import { Button, Confirm } from "@/ui/controls";
import type { SavedReview, SavedSource, SavedSources } from "../shared/sources";

const count = (total: number) => `${total} ${total === 1 ? "note" : "notes"}`;

const progressOf = (sources: SavedSource[], isRunning: boolean) => {
  const total = (state: string) => sources.filter((one) => one.state === state).length;
  const unsorted = total("waiting") + total("failed");
  return [
    total("added") && `${total("added")} added`,
    total("sorted") && `${total("sorted")} to review`,
    unsorted && (isRunning ? `sorting ${unsorted}` : `${unsorted} not sorted`),
  ]
    .filter(Boolean)
    .join(", ");
};
const stateOf = ({ state, notes, added }: SavedReview) =>
  state === "failed"
    ? "Not sorted"
    : state === "sorting"
      ? "Sorting…"
      : state === "paused"
        ? "Paused"
        : added > 0
          ? `${added} added, ${notes} left`
          : count(notes);

interface InProgressProps {
  saved: SavedSources;
  isRunning: boolean;
  /** The one that is being opened. */
  opening: string | null;
  onOpen: (id: string) => void;
  onSources: () => void;
  onDelete: (id: string) => void;
}

/** The reviews that wait for the reader, beside the box for new notes. */
export function InProgress(props: InProgressProps) {
  const { saved, isRunning, opening, onOpen, onSources, onDelete } = props;
  const { sources, reviews } = saved;
  const [deleting, setDeleting] = useState<SavedReview | null>(null);
  if (!sources.length && !reviews.length) return null;
  return (
    <section className="stack-tight import-waiting-reviews" aria-labelledby="in-progress">
      <h2 id="in-progress">Continue your import</h2>
      <ul className="panel import-list" role="list" aria-labelledby="in-progress">
        {sources.length > 0 && (
          <li className="row line-end import-source">
            <p>
              <strong>
                {sources.length} {sources.length === 1 ? "source" : "sources"}
              </strong>
              <span className="small quiet"> · {progressOf(sources, isRunning)}</span>
            </p>
            <Button
              icon="next"
              iconOnly="Continue with your sources"
              data-tip="Continue"
              onClick={onSources}
            />
          </li>
        )}
        {reviews.map((review) => {
          const { id, title } = review;
          return (
            <li key={id} className="row line-end import-source">
              <p>
                <strong>{title}</strong>
                <span className="small quiet">
                  {" · "}
                  {stateOf(review)}
                </span>
              </p>
              <Button
                icon="next"
                iconOnly={`Continue ${title}`}
                data-tip="Continue"
                busy={opening !== null}
                onClick={() => onOpen(id)}
              />
              <Button icon="trash" iconOnly={`Delete ${title}`} onClick={() => setDeleting(review)} />
            </li>
          );
        })}
      </ul>
      <Confirm
        title="Delete this review?"
        open={deleting !== null}
        action="Delete"
        onClose={() => setDeleting(null)}
        onConfirm={() => onDelete(deleting!.id)}
      >
        <p>
          {deleting?.title}:{" "}
          {deleting?.state === "sorted"
            ? `${count(deleting.notes)} not added yet and will be deleted.`
            : "the text you pasted will be deleted."}{" "}
          Notes you’ve already added won’t change.
        </p>
      </Confirm>
    </section>
  );
}

const HOME = "/import/notes";
const LOOK_MS = 5000;

/** The same on Home, as links. Nothing shows when nothing waits. */
export function ImportsWaiting() {
  const { data, reload } = useResource<SavedSources>("/note-import/sources", { still: true });
  const isBusy =
    data !== undefined && (data.run.isRunning || data.reviews.some(({ state }) => state === "sorting"));
  useEffect(() => {
    if (!isBusy) return;
    const timer = setInterval(() => void reload(), LOOK_MS);
    return () => clearInterval(timer);
  }, [isBusy, reload]);
  if (!data) return null;
  const { sources, reviews, run, draft } = data;
  const isOpen = sources.some(({ state }) => state !== "added");
  const rows = [
    ...(draft
      ? [{ href: HOME, name: "Unsorted notes", state: draft === "sources" ? "Sources to check" : "Draft" }]
      : []),
    ...(isOpen
      ? [
          {
            href: `${HOME}?view=sources`,
            name: `${sources.length} ${sources.length === 1 ? "source" : "sources"}`,
            state: progressOf(sources, run.isRunning),
          },
        ]
      : []),
    ...reviews.map((review) => ({
      href: `${HOME}?review=${review.id}`,
      name: review.title,
      state: stateOf(review),
    })),
  ];
  if (!rows.length) return null;
  const more = rows.length - MOST_ON_HOME;
  return (
    <section className="panel stack-tight home-card home-imports" aria-labelledby="home-imports">
      <div className="card-head">
        <h2 id="home-imports">Continue your import</h2>
        {more > 0 && <IconLink icon="next" label={`See all ${rows.length} imports`} href={HOME} />}
      </div>
      <ul role="list">
        {rows.slice(0, MOST_ON_HOME).map(({ href, name, state }) => (
          <li key={href}>
            <Link href={href}>
              <span>{name}</span>
              <span className="small quiet">{state}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
const MOST_ON_HOME = 3;
