import type { Metadata } from "next";
import { EssaysPage } from "@/features/essays/client/essays-page";

export const metadata: Metadata = { title: "Essays" };

export default function Page() {
  return <EssaysPage />;
}
