import type { Metadata } from "next";
import { NoteImportPage } from "@/features/note-import/client/import-page";

export const metadata: Metadata = { title: "Import notes" };

export default function Page() {
  return <NoteImportPage />;
}
