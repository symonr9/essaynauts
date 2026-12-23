import { redirect } from "next/navigation";

/** A world is part of its book. Older links still lead there. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/library/${encodeURIComponent(id)}?tab=world`);
}
