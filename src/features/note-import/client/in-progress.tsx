import { useState } from "react";
import { Button, Confirm } from "@/ui/controls";
import type { SavedReview, SavedSources } from "../shared/sources";

const count = (total: number) => `${total} ${total === 1 ? "Note" : "Notes"}`;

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
      <h2 id="in-progress">Review in progress</h2>
      <ul className="stack-tight" role="list" aria-labelledby="in-progress">
        {sources.length > 0 && (
          <li className="panel stack-tight">
            <p>
              <strong>
                {sources.length} {sources.length === 1 ? "source" : "sources"}
              </strong>
              <span className="small quiet"> · {progress.filter(Boolean).join(", ")}</span>
            </p>
            <div>
              <Button aria-label="Continue with your sources" onClick={onSources}>
                Continue
              </Button>
            </div>
          </li>
        )}
        {reviews.map((review) => {
          const { id, title, notes, added } = review;
          return (
            <li key={id} className="panel stack-tight">
              <p>
                <strong>{title}</strong>
                <span className="small quiet">
                  {" · "}
                  {added > 0 && `${added} added, `}
                  {added > 0 ? `${notes} left` : count(notes)}
                </span>
              </p>
              <div className="row">
                <Button aria-label={`Continue ${title}`} busy={opening !== null} onClick={() => onOpen(id)}>
                  Continue
                </Button>
                <Button
                  kind="quiet"
                  icon="trash"
                  iconOnly={`Delete ${title}`}
                  onClick={() => setDeleting(review)}
                />
              </div>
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
          {deleting?.title}: {count(deleting?.notes ?? 0)} not added yet. They are deleted. Notes you added
          stay in your library.
        </p>
      </Confirm>
    </section>
  );
}
