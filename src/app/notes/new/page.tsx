import type { Metadata } from "next";
import { Suspense } from "react";
import { NewNotePage } from "@/features/notes/client/note-page";

export const metadata: Metadata = { title: "New Note" };

export default function Page() {
  return (
    <Suspense>
      <NewNotePage />
    </Suspense>
  );
}
