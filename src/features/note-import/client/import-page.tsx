"use client";

import { useState } from "react";
import { iconFor } from "@/app/shell/destinations";
import { PageHeader } from "@/features/help/client/page-header";
import { Loaded } from "@/ui/loaded";
import { useResource } from "@/ui/use-resource";
import type { Review } from "../shared/review";
import { Choose } from "./choose";
import { Result } from "./result";
import { ReviewPage } from "./review-page";

interface Current {
  current: Review | null;
  last: Review | null;
}

export function NoteImportPage() {
  const open = useResource<Current>("/note-imports/current");
  return (
    <Loaded resource={open} what="your import">
      {(data) => <Import key={data.current?.id} initial={data} onContinue={() => void open.reload()} />}
    </Loaded>
  );
}

function Import({ initial, onContinue }: { initial: Current; onContinue: () => void }) {
  const [review, setReview] = useState(initial.current);
  const [last, setLast] = useState(initial.last);
  if (review?.state === "preview" || review?.state === "applying") {
    return <ReviewPage key={review.id} review={review} onChange={setReview} />;
  }
  const isEnded = review?.state === "applied" || review?.state === "undone";
  return (
    <>
      <PageHeader title="Import notes" icon={iconFor("/notes")} help="notes" back="/notes" />
      {isEnded ? (
        <Result
          review={review}
          onChange={setReview}
          onAgain={() => {
            setLast(review);
            setReview(null);
          }}
        />
      ) : (
        <Choose
          last={last?.state === "applied" ? last : null}
          onLast={() => setReview(last)}
          onRead={setReview}
          onContinue={onContinue}
        />
      )}
    </>
  );
}
