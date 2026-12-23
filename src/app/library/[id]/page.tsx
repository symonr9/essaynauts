import type { Metadata } from "next";
import { BookPageView } from "@/features/library/client/book-page";

export const metadata: Metadata = { title: "Library entry" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <BookPageView key={id} id={id} />;
}
