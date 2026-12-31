"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { api } from "@/ui/api";
import type { Related } from "../shared/planets";
import { planetPath } from "./art";

/** Go on to the planet that a work inspired, or to the work when it has none. */
export function WorkPlanet({ bookId }: { bookId: string }) {
  const router = useRouter();
  useEffect(() => {
    const id = encodeURIComponent(bookId);
    api<Related>("GET", `/books/${id}/related`)
      .then(({ planets }) => router.replace(planets[0] ? planetPath(planets[0].id) : `/library/${id}`))
      .catch(() => router.replace(`/library/${id}`));
  }, [router, bookId]);
  return (
    <p className="quiet" role="status">
      Looking for its planet…
    </p>
  );
}
