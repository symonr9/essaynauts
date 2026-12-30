import type { Metadata } from "next";
import { PlanetsPage } from "@/features/worlds/client/planets-page";

export const metadata: Metadata = { title: "Planets" };

export default function Page() {
  return <PlanetsPage />;
}
