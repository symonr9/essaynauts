import type { Metadata } from "next";
import { PlanetPageView } from "@/features/worlds/client/planet-page";

export const metadata: Metadata = { title: "Planet" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PlanetPageView key={id} id={id} />;
}
