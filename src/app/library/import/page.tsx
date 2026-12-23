import type { Metadata } from "next";
import { ImportPage } from "@/features/imports/client/import-page";

export const metadata: Metadata = { title: "Import from Goodreads" };

export default function Page() {
  return <ImportPage />;
}
