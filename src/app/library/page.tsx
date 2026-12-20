import type { Metadata } from "next";
import { LibraryPage } from "@/features/library/client/library-page";

export const metadata: Metadata = { title: "Library" };

export default function Page() {
  return <LibraryPage />;
}
