import { useState } from "react";
import { Button, Confirm } from "@/ui/controls";
import type { SavedReview, SavedSources } from "../shared/sources";

const count = (total: number) => `${total} ${total === 1 ? "note" : "notes"}`;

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
  const total = (state: string) => sources.filter((one) => one.state === state).length;
  const unsorted = total("waiting") + total("failed");
  const progress = [
    total("added") && `${total("added")} added`,
    total("sorted") && `${total("sorted")} to review`,
    unsorted && (isRunning ? `sorting ${unsorted}` : `${unsorted} not sorted`),
  ];
  return (
    <section className="stack-tight import-waiting-reviews" aria-labelledby="in-progress">
      <h2 id="in-progress">Continue your import</h2>
      <ul className="stack-tight" role="list" aria-labelledby="in-progress">
        {sources.length > 0 && (
          <li className="panel row line-end">
            <p>
              <strong>
                {sources.length} {sources.length === 1 ? "source" : "sources"}
              </strong>
              <span className="small quiet"> · {progress.filter(Boolean).join(", ")}</span>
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
          const { id, title, notes, added } = review;
          return (
            <li key={id} className="panel row line-end">
              <p>
                <strong>{title}</strong>
                <span className="small quiet">
                  {" · "}
                  {review.state === "failed"
                    ? "Not sorted"
                    : review.state !== "sorted"
                      ? "Sorting…"
                      : added > 0
                        ? `${added} added, ${notes} left`
                        : count(notes)}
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
