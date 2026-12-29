import type { Metadata } from "next";
import { Suspense } from "react";
import { NewNotePage } from "@/features/notes/client/note-page";

export const metadata: Metadata = { title: "New note" };

export default function Page() {
  return (
    <Suspense>
      <NewNotePage />
    </Suspense>
  );
}
