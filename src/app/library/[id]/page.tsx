import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BookPageView } from "@/features/library/client/book-page";

export const metadata: Metadata = { title: "Library entry" };

interface Props {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string | string[] }>;
}

export default async function Page({ params, searchParams }: Props) {
  const [{ id }, { tab }] = await Promise.all([params, searchParams]);
  // Works had a tab for their world once. Older links lead to the planet that the work inspired.
  if (tab === "world") redirect(`/worlds/${encodeURIComponent(id)}`);
  return <BookPageView key={id} id={id} />;
}
