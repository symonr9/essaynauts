import { redirect } from "next/navigation";

/** The import moved, because this address reads like the one of a Note. Older links keep what they opened. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const query = new URLSearchParams(await searchParams).toString();
  redirect(`/import/notes${query && `?${query}`}`);
}
