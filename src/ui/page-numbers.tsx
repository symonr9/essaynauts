"use client";

import { Button } from "./controls";

/** The first page, the last and those around the one shown. A gap of one page shows that page instead. */
export function pagesShown(page: number, pages: number): (number | null)[] {
  const near = Array.from({ length: pages }, (_, at) => at + 1).filter(
    (one) => one === 1 || one === pages || Math.abs(one - page) <= 1,
  );
  return near.flatMap((one, at) => {
    const before = near[at - 1] ?? 0;
    if (one - before === 2) return [one - 1, one];
    return one - before > 2 ? [null, one] : [one];
  });
}

interface PageNumbersProps {
  page: number;
  pages: number;
  /** What the pages hold, such as "discoveries". */
  what: string;
  onTurn: (page: number) => void;
}

/** Numbered pages, for a list whose length is known. */
export function PageNumbers({ page, pages, what, onTurn }: PageNumbersProps) {
  if (pages < 2) return null;
  return (
    <nav className="page-numbers" aria-label={`Pages of ${what}`}>
      <Button
        kind="quiet"
        icon="chevron-left"
        iconOnly="Previous page"
        aria-disabled={page === 1}
        onClick={() => onTurn(page - 1)}
      />
      {pagesShown(page, pages).map((one, at) =>
        one === null ? (
          <span key={`gap-${at}`} aria-hidden="true">
            …
          </span>
        ) : (
          <button
            key={one}
            type="button"
            className="page-number"
            aria-label={`Page ${one}`}
            aria-current={one === page ? "page" : undefined}
            onClick={() => one !== page && onTurn(one)}
          >
            {one}
          </button>
        ),
      )}
      <Button
        kind="quiet"
        icon="chevron-right"
        iconOnly="Next page"
        aria-disabled={page === pages}
        onClick={() => onTurn(page + 1)}
      />
    </nav>
  );
}
