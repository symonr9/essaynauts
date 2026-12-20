import type { Metadata } from "next";
import { DiscoveriesPage } from "@/features/library/client/discoveries-page";

export const metadata: Metadata = { title: "Discoveries" };

export default function Page() {
  return <DiscoveriesPage />;
}
