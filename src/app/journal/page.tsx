import type { Metadata } from "next";
import { JournalPageView } from "@/features/worlds/client/journal-page";

export const metadata: Metadata = { title: "Field Journal" };

export default function Page() {
  return <JournalPageView />;
}
