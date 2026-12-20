import type { Metadata } from "next";
import { NotePageView } from "@/features/notes/client/note-page";

export const metadata: Metadata = { title: "Note" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <NotePageView key={id} id={id} />;
}
